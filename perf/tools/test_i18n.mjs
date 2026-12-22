#!/usr/bin/env node
/**
 * 六语 i18n 全场景回归（零依赖 · 直接驱动本机 Chrome 的 CDP）
 *
 * 覆盖：
 *   1) 首帧语言：?lang= / localStorage / __i18nPin 三条判定链 ⇒ html[lang]/[data-lang]/[dir]
 *   2) 首帧不回退：首个可见帧的导航/顶栏已是目标语种，且无 {{插值}}、无键名残留
 *   3) 静态节点：导航五项、导航 aria、页脚、关于标题与语言包逐字一致
 *   4) 运行期切换：zh ⇒ 六语互切，逐次校验文本、语言包加载、切回已加载语种耗时
 *   5) 工作区侧：fr/es/ru/ar 回落英文 + notice.bi 通告；ar 下 #app 固定 dir=ltr
 *   6) TN() 复数键：en 下渲染为英文（不回落中文「篇」）
 *   7) 布局：360/768/1440 三档首页与二级页无横向溢出
 *
 * 用法：
 *   node perf/tools/test_i18n.mjs                 # 单文件版 + 多文件版
 *   node perf/tools/test_i18n.mjs --target site   # 只测多文件版
 *   node perf/tools/test_i18n.mjs --verbose
 *   CHROME=/path/to/chrome node perf/tools/test_i18n.mjs
 *
 * 前置：先跑 build_i18n.py --write 与 build_site.py，保证源文件与 site/ 产物同步。
 */

import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const CHROME = process.env.CHROME || "/opt/google/chrome/chrome";
const LANGS = ["zh", "en", "fr", "es", "ru", "ar"];
const NAV_KEYS = ["nav.features", "nav.resonance", "nav.market", "nav.privacy", "nav.download"];

const args = process.argv.slice(2);
const VERBOSE = args.includes("--verbose");
const targetArg = (args[args.indexOf("--target") + 1] || "both").trim();
const TARGETS = targetArg === "both" ? ["single", "site"] : [targetArg];

const packs = {};
for (const l of ["en", "fr", "es", "ru", "ar", "zh"]) {
  packs[l] = JSON.parse(readFileSync(resolve(ROOT, `locales/ui.${l}.json`), "utf8"));
}
const zhDefaults = packs.zh;

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  const tag = ok ? "PASS" : "FAIL";
  console.log(`${tag} ${name}${ok || !detail ? "" : "  → " + detail}`);
}

/* ── CDP 最小客户端 ── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9400 + Math.floor(Math.random() * 200);
const profile = join(tmpdir(), `msm-i18n-test-${process.pid}`);
let chrome, ws, seq = 0;
const pending = new Map();

async function launch() {
  if (!existsSync(CHROME)) throw new Error(`找不到 Chrome：${CHROME}（用 CHROME= 指定）`);
  chrome = spawn(
    CHROME,
    ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--window-size=1440,900",
      `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--allow-file-access-from-files", "about:blank"],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  chrome.stderr.on("data", () => {});
  let ready = false;
  for (let i = 0; i < 120; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/json/version`); ready = true; break; } catch { await sleep(120); }
  }
  if (!ready) {
    // 启动失败时子进程会拖住事件循环，先回收再报错
    try { chrome.kill("SIGKILL"); } catch {}
    throw new Error(`Chrome CDP 未就绪（端口 ${PORT}）`);
  }
  const tgt = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `
window.__frames=[];
(function loop(){
  try{
    var nav=document.querySelector('#lp-nav .lp-links');
    var tb=document.querySelector('#topbar');
    var tbVis=!!tb&&getComputedStyle(tb).display!=='none';
    var navVis=!!nav&&getComputedStyle(nav).display!=='none';
    window.__frames.push({
      t:Math.round(performance.now()),
      boot:document.documentElement.hasAttribute('data-i18n-boot'),
      lang:document.documentElement.getAttribute('lang')||'',
      nav:navVis?nav.textContent.replace(/\\s+/g,' ').trim():'',
      tb:tbVis?tb.textContent.replace(/\\s+/g,' ').trim():''
    });
  }catch(e){}
  if(window.__frames.length<40)requestAnimationFrame(loop);
})();`,
  });
}

function send(method, params = {}) {
  return new Promise((res) => {
    const i = ++seq;
    pending.set(i, res);
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}

async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    return { __err: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text };
  }
  return r.result?.result?.value;
}

async function viewport(width, height = 900) {
  await send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: width < 700,
  });
}

async function open(url, wait = 1400) {
  await send("Page.navigate", { url });
  await sleep(wait);
}

const CJK = /[\u3400-\u9fff]/;
const KEYLIKE = /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9]+){1,3}$/;

function textIssues(text) {
  const bad = [];
  if (text.includes("{{")) bad.push("插值未替换");
  const tokens = text.split(/[\s|｜·,，、:：/]+/).filter(Boolean);
  for (const t of tokens) if (KEYLIKE.test(t)) { bad.push("键名外露 " + t); break; }
  if (/\bundefined\b|\bNaN\b/.test(text)) bad.push("undefined/NaN");
  return bad;
}

const has = (lang) => (k) => packs[lang][k];

async function runTarget(target) {
  const url = target === "site"
    ? pathToFileURL(resolve(ROOT, "site/index.html")).href
    : pathToFileURL(resolve(ROOT, "Meow Star Map 官网.html")).href;
  if (!existsSync(fileURLToPath(url))) throw new Error("缺少页面：" + url);

  for (const lang of LANGS) {
    /* 1) 首帧语言 + 静态文本 */
    await viewport(1440);
    await open(`${url}?lang=${lang}`, target === "site" ? 1500 : 2600);
    const snap = await evaluate(`(() => {
      const q = (s) => document.querySelector(s);
      const nav = [...document.querySelectorAll('.lp-nav-link')].map(a => a.textContent.trim());
      const navAria = (q('#lp-nav') || {}).getAttribute ? q('#lp-nav').getAttribute('aria-label') : '';
      const foot = [...document.querySelectorAll('.lp-footnav h3, .lp-foot h4, .lp-footnav a')].slice(0, 6).map(a => a.textContent.trim());
      const about = [...document.querySelectorAll('#app h2, #app h3')].map(a => a.textContent.trim()).filter(t => t).slice(0, 6);
      const hero = (q('#app h1') || {}).textContent || '';
      const seen = window.__frames.filter(f => !f.boot);
      return JSON.stringify({
        lang: document.documentElement.getAttribute('lang'),
        dataLang: document.documentElement.getAttribute('data-lang'),
        dir: document.documentElement.getAttribute('dir'),
        title: document.title,
        nav, navAria, foot, about, hero,
        packs: (window.__i18n && window.__i18n.packs()) || [],
        err: window.__i18n && window.__i18n.error(),
        firstFrames: seen.slice(0, 3).map(f => ({ nav: f.nav, tb: f.tb, lang: f.lang, t: f.t })),
        anyBootFrame: window.__frames.some(f => f.boot),
        bodyText: (document.body.innerText || '').slice(0, 4000)
      });
    })()`);
    if (snap && snap.__err) { record(`${target}/${lang} 页面求值`, false, snap.__err); continue; }
    const s = JSON.parse(snap);
    const label = `${target}/${lang}`;

    record(`${label} html[lang]`, s.lang === (lang === "zh" ? "zh-CN" : lang), `实际 ${s.lang}`);
    record(`${label} html[data-lang]`, s.dataLang === lang, `实际 ${s.dataLang}`);
    record(`${label} dir`, lang === "ar" ? s.dir === "rtl" : !s.dir, `实际 ${s.dir}`);

    const expNav = NAV_KEYS.map((k) => packs[lang === "zh" ? "zh" : lang][k] ?? zhDefaults[k]);
    record(`${label} 导航文案`, JSON.stringify(s.nav) === JSON.stringify(expNav),
      `期望 ${JSON.stringify(expNav)} 实际 ${JSON.stringify(s.nav)}`);
    record(`${label} 导航 aria`, s.navAria === (packs[lang]["nav.aria"] || zhDefaults["nav.aria"]), `实际 ${s.navAria}`);

    const issues = textIssues(s.nav.join(" | ") + " | " + s.foot.join(" | ") + " | " + s.hero);
    record(`${label} 无插值/键名残留`, issues.length === 0, issues.join(", "));

    if (lang !== "zh") {
      const cjkFrames = s.firstFrames.filter((f) => CJK.test(f.nav) && f.nav);
      record(`${label} 首帧不回退`, cjkFrames.length === 0,
        JSON.stringify(cjkFrames[0] || {}));
      record(`${label} 语言包已就绪`, s.packs.includes(lang) && s.packs.includes("en"), `packs=${s.packs}`);
    } else {
      // 单文件版 initEngine 恒挂 en 兜底包（内联，无网络代价）；多文件版 zh 不应取任何包
      const zhOk = s.packs.length === 0 || (target === "single" && s.packs.join() === "en");
      record(`${label} 中文零语言包`, zhOk, `packs=${s.packs}`);
    }

    /* 2) 切换：逐个语种互切 */
    for (const to of LANGS) {
      if (to === lang) continue;
      const sw = await evaluate(`(() => {
        const t0 = performance.now();
        const ok = window.__i18n.set(${JSON.stringify(to)}, true);
        return JSON.stringify({ ok, ms: Math.round(performance.now() - t0) });
      })()`);
      const swr = JSON.parse(sw);
      if (to !== "zh" && !swr.ok) { record(`${label} 切换→${to} 受理`, false, JSON.stringify(swr)); continue; }
      await sleep(to === "zh" ? 120 : 450);
      const after = JSON.parse(await evaluate(`JSON.stringify({
        nav: [...document.querySelectorAll('.lp-nav-link')].map(a => a.textContent.trim()),
        dir: document.documentElement.getAttribute('dir'),
        lang: document.documentElement.getAttribute('lang'),
        hm: (localStorage.getItem('nikki_lang') || ''),
        packs: window.__i18n.packs(),
        err: window.__i18n.error()
      })`));
      const want = NAV_KEYS.map((k) => packs[to === "zh" ? "zh" : to][k] ?? zhDefaults[k]);
      const ok = JSON.stringify(after.nav) === JSON.stringify(want)
        && after.lang === (to === "zh" ? "zh-CN" : to)
        && (to === "ar" ? after.dir === "rtl" : !after.dir)
        && after.hm === to;
      record(`${label} 切换→${to}`, ok, `nav=${JSON.stringify(after.nav)} packs=${after.packs} err=${after.err}`);
    }

    /* 3) 工作区侧：非中英回落英文 + 通告；ar 下 #app dir=ltr */
    await open(`${url}?lang=${lang}`, 1200);
    await evaluate("location.hash='#/identity';null");
    await sleep(900);
    const ws1 = JSON.parse(await evaluate(`JSON.stringify({
      appDir: document.getElementById('app').getAttribute('dir'),
      notice: (document.querySelector('.i18n-bi') || {}).textContent || '',
      sub: (document.querySelector('#app .gate-sub') || {}).textContent || '',
      roles: document.querySelectorAll('#app .gate-role').length,
      logo: (document.querySelector('#topbar .logo .lt') || {}).textContent || ''
    })`));
    if (lang === "zh") {
      record(`${label} 工作区中文`, !ws1.notice && CJK.test(ws1.sub) && ws1.roles === 2, `sub=${ws1.sub}`);
      record(`${label} 工作区品牌中文`, ws1.logo === "喵星图", `logo=${ws1.logo}`);
    } else if (lang === "en") {
      record(`${label} 工作区英文`, !ws1.notice && /workspace|role/i.test(ws1.sub) && ws1.roles === 2, `sub=${ws1.sub}`);
      record(`${label} 工作区品牌英文`, ws1.logo === "Meow Star Map", `logo=${ws1.logo}`);
    } else {
      record(`${label} 工作区回落英文+通告`, !!ws1.notice && /Chinese and English/.test(ws1.notice), ws1.notice.slice(0, 60));
      record(`${label} 工作区品牌英文兜底`, ws1.logo === "Meow Star Map", `logo=${ws1.logo}`);
    }
    if (lang === "ar") record(`${label} ar 工作区 dir=ltr`, ws1.appDir === "ltr", `实际 ${ws1.appDir}`);

    /* 4) TN 复数键（en 下必须英文） */
    if (lang === "en") {
      await evaluate("location.hash='#/dev';null");
      await sleep(2600);
      const dev = JSON.parse(await evaluate(`JSON.stringify({
        body: (document.body.innerText || '').slice(0, 6000)
      })`));
      const bad = (dev.body.match(/[^\n]*篇[^\n]*/g) || []).slice(0, 3);
      record(`${label} 复数键英文`, bad.length === 0, bad.join(" / "));
    }

    /* 5) 布局：三档视口，首页 + 两个二级页无横向溢出 */
    for (const w of [360, 768, 1440]) {
      await viewport(w);
      for (const route of ["#/", "#/features", "#/download", "#/identity"]) {
        await open(`${url}?lang=${lang}`, 900);
        await evaluate(`location.hash='${route}';null`);
        await sleep(700);
        const lay = JSON.parse(await evaluate(`(() => {
          const de = document.documentElement;
          const over = [];
          const vw = de.clientWidth;
          for (const el of document.querySelectorAll('#app *')) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none' || cs.visibility === 'hidden') continue;
            const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
            if (!own) continue;
            const r = el.getBoundingClientRect();
            if (!r.width || !r.height) continue;
            if (r.right > vw + 1.5 || r.left < -1.5) {
              over.push(el.tagName.toLowerCase() + '.' + String(el.className || '').trim().split(/\\s+/)[0] + ':' + own.slice(0, 24));
            }
          }
          return JSON.stringify({ sw: de.scrollWidth, vw, over: over.slice(0, 5) });
        })()`));
        const ok = lay.sw <= lay.vw + 1 && lay.over.length === 0;
        record(`${label} 布局 ${w}px ${route}`, ok, `sw=${lay.sw} vw=${lay.vw} over=${JSON.stringify(lay.over)}`);
      }
    }
  }

  /* 6) 判定链优先级（?lang= > localStorage > navigator；__i18nPin 最高） */
  await viewport(1440);
  await open(`${url}?lang=zh`);
  await evaluate("localStorage.setItem('nikki_lang','ru');null");
  await open(`${url}`, 1600);
  const store = await evaluate("document.documentElement.getAttribute('lang')");
  record(`${target} localStorage 生效`, store === "ru", `实际 ${store}`);
  await open(`${url}?lang=fr`, 1600);
  const query = await evaluate("document.documentElement.getAttribute('lang')");
  record(`${target} ?lang= 优先于 localStorage`, query === "fr", `实际 ${query}`);
  const pin = await send("Page.addScriptToEvaluateOnNewDocument", {
    source: "window.__i18nPin='es';",
  });
  await open(`${url}?lang=fr`, 1800);
  const pinned = await evaluate("document.documentElement.getAttribute('lang')");
  record(`${target} __i18nPin 最高优先`, pinned === "es", `实际 ${pinned}`);
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: pin.result.identifier });
  await evaluate("localStorage.removeItem('nikki_lang');null");
}

async function main() {
  console.log(`六语 i18n 回归 · 目标 ${TARGETS.join(" + ")} · Chrome ${CHROME}`);
  await launch();
  try {
    for (const t of TARGETS) await runTarget(t);
  } finally {
    try { ws.close(); } catch {}
    chrome.kill("SIGKILL");
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项：PASS ${results.length - failed.length} / FAIL ${failed.length}`);
  if (failed.length) {
    console.log("失败项：");
    for (const f of failed) console.log("  -", f.name, "→", f.detail);
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
