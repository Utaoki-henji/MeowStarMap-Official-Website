#!/usr/bin/env node
/**
 * R67 全站常驻顶部任务栏回归测试（零 npm 依赖 · 直接驱动本机 Chromium/Chrome CDP）
 *
 * 覆盖三类场景：
 *   A. 正常路径：所有主要路由在 1440/768/390 视口下 #lp-nav 可见、52px 高、顶部 0、
 *      结构/文本/控件几何与主页基线一致、无横向溢出、无第二套可见顶栏。
 *   B. 交互与切换：点击导航、hash 跳转、浏览器前进/后退期间逐帧采样，任务栏不消失、
 *      不重复渲染、不闪烁、不跳动；主题/外观/语言/配色/进入/关于交互可用。
 *   C. 边界/直达/兼容：直接访问子页首帧即显示；移动端抽屉与语言浮动按钮；深色主题。
 *
 * 用法：
 *   node tests/persistent_nav_check.mjs [--target site|single]
 *   CHROME=/path/to/chrome node tests/persistent_nav_check.mjs
 */

import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const argv = process.argv.slice(2);
const target = argv.includes("--target") ? argv[argv.indexOf("--target") + 1] : "site";

function findChrome() {
  const cands = [];
  if (process.env.CHROME) cands.push(process.env.CHROME);
  const pw = join(homedir(), "AppData", "Local", "ms-playwright");
  if (existsSync(pw)) {
    for (const d of readdirSync(pw).filter((x) => x.startsWith("chromium-")).sort().reverse()) {
      cands.push(join(pw, d, "chrome-win64", "chrome.exe"));
      cands.push(join(pw, d, "chrome-win", "chrome.exe"));
      cands.push(join(pw, d, "chrome-linux", "chrome"));
      cands.push(join(pw, d, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"));
    }
  }
  cands.push(
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/opt/google/chrome/chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  );
  return cands.find((p) => existsSync(p)) || "";
}

const CHROME = findChrome();
const PAGE_PATH = target === "single"
  ? resolve(ROOT, "Meow Star Map 官网.html")
  : resolve(ROOT, "site", "index.html");
const BASE_URL = pathToFileURL(PAGE_PATH).href;

if (!CHROME) {
  console.error("FAIL 找不到 Chromium/Chrome（用 CHROME= 指定路径）");
  process.exit(1);
}
if (!existsSync(PAGE_PATH)) {
  console.error("FAIL 找不到页面：" + PAGE_PATH);
  process.exit(1);
}

/* ── 最小 CDP 客户端 ── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9600 + Math.floor(Math.random() * 300);
const profile = join(tmpdir(), `msm-nav-test-${process.pid}`);
let chrome, ws, seq = 0;
const pending = new Map();

function send(method, params = {}) {
  return new Promise((res, rej) => {
    const i = ++seq;
    pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
}

async function evaluate(expression) {
  const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  if (r.result?.exceptionDetails) {
    throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text || "evaluate failed");
  }
  return r.result?.result?.value;
}

async function launch() {
  chrome = spawn(
    CHROME,
    [
      "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
      "--disable-extensions", "--allow-file-access-from-files",
      "--window-size=1440,900", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  chrome.stderr.on("data", () => {});
  for (let i = 0; i < 100; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(120); }
  }
  const tgt = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m);
    }
  });
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `
window.__pageErrors = [];
window.addEventListener('error', function(e){ window.__pageErrors.push(String(e.message || e.error || 'error')); });
window.addEventListener('unhandledrejection', function(e){ window.__pageErrors.push('rejection:' + String(e.reason)); });
`,
  });
}

async function viewport(width, height = 900) {
  await send("Emulation.setDeviceMetricsOverride", {
    width, height, deviceScaleFactor: 1, mobile: width < 700,
  });
}

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : "  → " + detail}`);
}

const EXPECTED_VIEW = (hash) => {
  if (hash === "#/identity") return "identity";
  if (hash === "#/dev" || hash.startsWith("#/dev/")) return "dev";
  return "landing";
};

async function waitRoute(hash, timeout = 9000) {
  const t0 = Date.now();
  const view = EXPECTED_VIEW(hash);
  while (Date.now() - t0 < timeout) {
    const st = await evaluate(`(() => {
      const app = document.getElementById('app');
      return {
        ready: document.readyState,
        h: location.hash || '#/',
        view: document.body ? document.body.dataset.view : '',
        appReady: !!app && !app.querySelector('.skel') && !/加载中/.test(app.textContent || '') && app.children.length > 0
      };
    })()`);
    if (st.ready === "complete" && st.h === hash && st.view === view && st.appReady) {
      await sleep(180);
      return;
    }
    await sleep(80);
  }
  const diag = await evaluate(`JSON.stringify({h:location.hash,view:document.body&&document.body.dataset.view,text:(document.getElementById('app')||{}).textContent&&document.getElementById('app').textContent.slice(0,120)})`);
  throw new Error(`waitRoute 超时 ${hash} ${diag}`);
}

async function goto(hash) {
  await send("Page.navigate", { url: BASE_URL + hash });
  await waitRoute(hash);
}

const CAPTURE_JS = `(() => {
  const nav = document.querySelector('#lp-nav');
  if (!nav) return { missing: true };
  const cs = getComputedStyle(nav);
  const nr = nav.getBoundingClientRect();
  const vis = (el) => {
    const c = getComputedStyle(el), b = el.getBoundingClientRect();
    return c.display !== 'none' && c.visibility !== 'hidden' && parseFloat(c.opacity) > 0 && b.width > 0 && b.height > 0;
  };
  const rect = (el) => {
    const b = el.getBoundingClientRect();
    return [Math.round(b.left * 10) / 10, Math.round(b.top * 10) / 10, Math.round(b.width * 10) / 10, Math.round(b.height * 10) / 10];
  };
  const sel = '#lp-nav .lp-brand,#lp-nav .lp-routes,#lp-nav .lp-actions,#lp-nav .lp-gh,#lp-nav .lp-themebtn,#lp-nav .lp-thdots,#lp-nav .look-btn,#lp-nav .lang-btn';
  const ctrls = [...document.querySelectorAll(sel)].filter(vis).map((el) => ({
    k: el.className && el.className.baseVal !== undefined ? el.className.baseVal : String(el.className || el.tagName),
    r: rect(el)
  }));
  const sig = [...nav.querySelectorAll('*')].map((el) => {
    const cls = String(el.getAttribute('class') || '').split(/\\s+/).filter((c) => c && c !== 'is-active').join('.');
    return el.tagName + '#' + (el.id || '') + '.' + cls;
  }).join('|');
  const links = [...nav.querySelectorAll('.lp-nav-link')].map((el) => ({ t: el.textContent.trim(), r: rect(el), active: el.classList.contains('is-active') }));
  const topEls = [...document.querySelectorAll('header, nav')].filter((el) => el.id !== 'lp-nav' && vis(el) && el.getBoundingClientRect().top < 60).map((el) => el.id || el.tagName);
  const hit = document.elementFromPoint(Math.round(nr.left + nr.width / 2), Math.round(nr.top + 26));
  return {
    count: document.querySelectorAll('#lp-nav').length,
    display: cs.display, position: cs.position, visibility: cs.visibility, opacity: cs.opacity,
    top: Math.round(nr.top), height: Math.round(nr.height), left: Math.round(nr.left), width: Math.round(nr.width),
    paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight, zIndex: cs.zIndex,
    text: nav.textContent.replace(/\\s+/g, ' ').trim(),
    sig, ctrls, links,
    topEls,
    navHit: !!(hit && hit.closest && hit.closest('#lp-nav')),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    pageErrors: (window.__pageErrors || []).slice()
  };
})()`;

async function capture() {
  return evaluate(CAPTURE_JS);
}

function rectClose(a, b, tol = 1.0) {
  return a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
}

function compareWithBase(base, cur, label) {
  const errs = [];
  if (!cur || cur.missing) return [label + " 缺少 #lp-nav"];
  if (cur.count !== 1) errs.push(`#lp-nav 数量 ${cur.count}`);
  if (cur.display !== "flex") errs.push(`display=${cur.display}`);
  if (cur.position !== "fixed") errs.push(`position=${cur.position}`);
  if (cur.visibility !== "visible" || cur.opacity !== "1") errs.push(`visibility=${cur.visibility}/opacity=${cur.opacity}`);
  if (cur.top !== 0) errs.push(`top=${cur.top}`);
  if (cur.height !== 52) errs.push(`height=${cur.height}`);
  if (cur.left !== base.left || cur.width !== base.width) errs.push(`左/宽 ${cur.left}/${cur.width} ≠ 主页 ${base.left}/${base.width}`);
  if (cur.paddingLeft !== base.paddingLeft || cur.paddingRight !== base.paddingRight) {
    errs.push(`padding ${cur.paddingLeft}/${cur.paddingRight} ≠ 主页 ${base.paddingLeft}/${base.paddingRight}`);
  }
  if (cur.text !== base.text) errs.push("任务栏文本内容与主页不一致");
  if (cur.sig !== base.sig) {
    const a = base.sig.split("|"), b = cur.sig.split("|");
    let diff = "";
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (a[i] !== b[i]) { diff = `（#${i} 主页=${a[i]} 当前=${b[i]}）`; break; }
    }
    errs.push("任务栏 DOM 结构与主页不一致" + diff);
  }
  if (cur.overflowX > 1) errs.push(`横向溢出 ${cur.overflowX}px`);
  if (cur.topEls && cur.topEls.length) errs.push(`出现其它顶部栏 ${JSON.stringify(cur.topEls)}`);
  if (!cur.navHit) errs.push("任务栏中心点被其它元素遮挡");
  if (base.ctrls.length !== cur.ctrls.length) {
    errs.push(`可见控件数 ${cur.ctrls.length} ≠ 主页 ${base.ctrls.length}`);
  } else {
    for (let i = 0; i < base.ctrls.length; i++) {
      if (base.ctrls[i].k !== cur.ctrls[i].k || !rectClose(base.ctrls[i].r, cur.ctrls[i].r, 1.2)) {
        errs.push(`控件几何漂移 ${base.ctrls[i].k} 期望 ${JSON.stringify(base.ctrls[i].r)} 实测 ${JSON.stringify(cur.ctrls[i].r)}`);
        break;
      }
    }
  }
  if (base.links.length !== cur.links.length) errs.push("导航链接数量不一致");
  else {
    for (let i = 0; i < base.links.length; i++) {
      if (!rectClose(base.links[i].r, cur.links[i].r, 1.2)) {
        errs.push(`链接位置漂移 ${base.links[i].t} 期望 ${JSON.stringify(base.links[i].r)} 实测 ${JSON.stringify(cur.links[i].r)}`);
        break;
      }
    }
  }
  if (cur.pageErrors && cur.pageErrors.length) errs.push("页面报错 " + cur.pageErrors.join("; "));
  return errs;
}

/* ── A. 多视口路由一致性 ── */
const ROUTES = [
  ["#/features", "features"],
  ["#/resonance", "resonance"],
  ["#/privacy", "privacy"],
  ["#/download", "download"],
  ["#/download/start", "download"],
  ["#/faq", null],
  ["#/identity", null],
  ["#/dev", null],
  ["#/dev/d-start", null],
  ["#/dev/d-start/doc001", null],
];

async function testRouteConsistency() {
  for (const w of [1440, 768, 390]) {
    await viewport(w, 900);
    await goto("#/");
    const base = await capture();
    const baseErrs = compareWithBase(base, base, "主页基线");
    record(`A/${w}px 主页基线任务栏`, baseErrs.length === 0, baseErrs.join("; "));

    for (const [route, expectActive] of ROUTES) {
      await goto(route);
      const cur = await capture();
      const errs = compareWithBase(base, cur, route);
      if (/^#\/(features|resonance|privacy|download)/.test(route)) {
        const active = cur.links.filter((l) => l.active).map((l) => l.t);
        if (expectActive && active.length !== 1) errs.push(`active 状态数量 ${active.length}`);
      }
      record(`A/${w}px ${route} 与主页一致`, errs.length === 0, errs.join("; "));
    }
  }
}

/* ── B. 切换轨迹（点击 / hash / 前进后退） ── */
async function testSwitchTrace() {
  await viewport(1440, 900);
  await goto("#/");
  await evaluate(`(() => {
    window.__origNav = document.querySelector('#lp-nav');
    window.__trace = [];
    window.__traceStop = false;
    (function loop(){
      if (window.__traceStop) return;
      const nav = document.querySelector('#lp-nav');
      const arr = document.querySelectorAll('#lp-nav');
      const cs = nav ? getComputedStyle(nav) : null;
      const r = nav ? nav.getBoundingClientRect() : null;
      window.__trace.push({
        count: arr.length,
        same: nav === window.__origNav,
        disp: cs ? cs.display : '',
        vis: cs ? cs.visibility : '',
        op: cs ? cs.opacity : '',
        h: r ? Math.round(r.height) : 0,
        top: r ? Math.round(r.top) : 0,
        left: r ? Math.round(r.left) : 0,
        w: r ? Math.round(r.width) : 0,
        view: document.body ? document.body.dataset.view : ''
      });
      requestAnimationFrame(loop);
    })();
    return true;
  })()`);

  const steps = [
    async () => { await evaluate("document.querySelector('#lp-nav .lp-nav-link[data-route=\"features\"]').click(); true"); await sleep(520); },
    async () => { await evaluate("document.querySelector('#lp-nav .lp-actions a[href=\"#/identity\"]').click(); true"); await sleep(520); },
    async () => { await evaluate("document.querySelector('#lp-nav .lp-nav-link[data-route=\"download\"]').click(); true"); await sleep(520); },
    async () => { await evaluate("document.querySelector('#lp-nav .lp-actions a[href=\"#/identity\"]').click(); true"); await sleep(450); },
    async () => { await evaluate("location.hash='#/dev'; true"); await sleep(900); },
    async () => { await evaluate("document.querySelector('#lp-nav .lp-nav-link[data-route=\"privacy\"]').click(); true"); await sleep(520); },
    async () => { await evaluate("history.back(); true"); await sleep(650); },
    async () => { await evaluate("history.back(); true"); await sleep(650); },
    async () => { await evaluate("history.forward(); true"); await sleep(650); },
    async () => { await evaluate("location.hash='#/'; true"); await sleep(650); },
  ];
  for (const fn of steps) await fn();

  const trace = await evaluate("window.__traceStop=true; window.__trace");
  const bad = trace.filter((f) => f.count !== 1 || !f.same || f.disp !== "flex" || f.vis !== "visible" || f.op !== "1" || f.h !== 52 || f.top !== 0);
  record(`B/切换轨迹逐帧共 ${trace.length} 帧任务栏始终可见且同一节点`, bad.length === 0,
    bad.length ? `异常 ${bad.length} 帧，例：${JSON.stringify(bad[0])}` : "");
  const geomKeys = new Set(trace.map((f) => `${f.left}/${f.w}/${f.h}/${f.top}`));
  record("B/切换轨迹中任务栏几何尺寸无跳动", geomKeys.size === 1 && trace.length > 30,
    `几何集合=${JSON.stringify([...geomKeys])} 帧数=${trace.length}`);
  const seenViews = new Set(trace.map((f) => f.view));
  record("B/切换轨迹覆盖 landing/identity/dev", ["landing", "identity", "dev"].every((v) => seenViews.has(v)),
    `经历视图=${[...seenViews].join(",")}`);
}

/* ── C. 直接访问子页：首帧即显示 ── */
async function testDirectAccess() {
  await viewport(1440, 900);
  const added = await send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      window.__navBoot = [];
      (function poll(){
        const n = document.querySelector('#lp-nav');
        if (n) {
          const c = getComputedStyle(n), r = n.getBoundingClientRect();
          window.__navBoot.push({
            t: Math.round(performance.now()),
            disp: c.display, vis: c.visibility,
            h: Math.round(r.height), top: Math.round(r.top),
            count: document.querySelectorAll('#lp-nav').length
          });
        }
        if (performance.now() < 2200) requestAnimationFrame(poll);
      })();
    })();`,
  });
  const direct = ["#/identity", "#/dev", "#/features", "#/download/start", "#/faq"];
  for (const hash of direct) {
    await send("Page.navigate", { url: BASE_URL + "?navdirect=" + encodeURIComponent(hash) + hash });
    await waitRoute(hash);
    const boot = await evaluate("window.__navBoot || []");
    const bad = boot.filter((f) => f.count !== 1 || f.disp !== "flex" || f.vis !== "visible" || f.h !== 52 || f.top !== 0);
    record(`C/直达 ${hash} 首帧即显示任务栏（52px/flex）`,
      boot.length > 0 && bad.length === 0,
      !boot.length ? "未采集到首帧样本" : `异常样本 ${JSON.stringify(bad[0] || {})}`);
    const cur = await capture();
    const errs = [];
    if (cur.display !== "flex" || cur.height !== 52 || cur.top !== 0 || cur.count !== 1) errs.push(`最终态异常 ${cur.display}/${cur.height}/${cur.top}`);
    if (cur.pageErrors && cur.pageErrors.length) errs.push("报错 " + cur.pageErrors.join(";"));
    record(`C/直达 ${hash} 稳定后可交互`, errs.length === 0, errs.join("; "));
  }
  await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: added.result.identifier });
}

/* ── C2. R71：/faq 路由渲染、目录锚点、页脚入口与移动端不溢出 ── */
async function testFaqRoute() {
  await viewport(1440, 900);
  await goto("#/faq");
  const info = JSON.parse(await evaluate(`(() => {
    const items = document.querySelectorAll('.pg-faq-item');
    const toc = document.querySelectorAll('.pg-faq-toc a');
    const src = document.querySelectorAll('.pg-faq-src a');
    const title = document.title;
    const foot = !!document.querySelector('.lp-foot a[href="#/faq"]');
    const first = toc[0];
    if (first) first.click();
    return JSON.stringify({
      view: document.body.dataset.view,
      items: items.length,
      toc: toc.length,
      src: src.length,
      title,
      foot,
      href: location.hash,
      anchor: !!document.getElementById('faq-g-basics'),
      errors: (window.__pageErrors || []).slice()
    });
  })()`));
  record("C2/#/faq 渲染 41 条问答、8 组目录与依据链接且页脚可达",
    info.view === "landing" && info.items === 41 && info.toc === 8 && info.src >= 41 && info.foot && /常见问题/.test(info.title) && info.errors.length === 0,
    JSON.stringify(info));
  await sleep(350);
  const anchorState = JSON.parse(await evaluate(`JSON.stringify({ hash: location.hash, item: !!document.getElementById('faq-g-basics'), script: !!document.querySelector('script#faq-data'), errors: (window.__pageErrors || []).slice() })`));
  record("C2/目录点击跳转 #/faq@faq-g-basics（不与脚本 #faq-data 冲突）且无报错",
    anchorState.hash === "#/faq@faq-g-basics" && anchorState.item && anchorState.script && anchorState.errors.length === 0,
    JSON.stringify(anchorState));

  await viewport(390, 844);
  await goto("#/faq");
  const mobile = JSON.parse(await evaluate(`(() => {
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth;
    return JSON.stringify({ overflow, items: document.querySelectorAll('.pg-faq-item').length, errors: (window.__pageErrors || []).slice() });
  })()`));
  record("C2/390px #/faq 无横向溢出且问答完整",
    mobile.overflow <= 1 && mobile.items === 41 && mobile.errors.length === 0,
    JSON.stringify(mobile));
}

/* ── D. 交互与移动端兼容 ── */
const isVis = `(el) => { if (!el) return false; const c = getComputedStyle(el), b = el.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && b.width > 0 && b.height > 0; }`;

async function testInteractionsDesktop() {
  await viewport(1440, 900);
  await goto("#/dev");
  const counts = JSON.parse(await evaluate(`(() => {
    const vis = ${isVis};
    const visible = (sel) => [...document.querySelectorAll(sel)].filter(vis).length;
    return JSON.stringify({
      theme: visible('.lp-themebtn, #themebtn'),
      look: visible('.look-btn'),
      lang: visible('.lang-btn'),
      dots: visible('#lp-nav .lp-thdot')
    });
  })()`));
  record("D/桌面 dev 页可见控件唯一（主题/外观/语言各1）",
    counts.theme === 1 && counts.look === 1 && counts.lang === 1 && counts.dots === 4,
    JSON.stringify(counts));

  // 主题切换
  const themeRes = JSON.parse(await evaluate(`(() => {
    const btn = document.querySelector('#lp-nav .lp-themebtn');
    const before = document.documentElement.getAttribute('data-theme') || 'light';
    let after = before;
    for (let i = 0; i < 3 && after === before; i++) {
      btn.click();
      after = document.documentElement.getAttribute('data-theme') || 'light';
    }
    return JSON.stringify({ before, after });
  })()`));
  record("D/dev 页任务栏主题按钮可切换主题", themeRes.before !== themeRes.after, JSON.stringify(themeRes));

  // 视觉风格菜单
  const lookOpen = await evaluate(`(() => { document.querySelector('#lp-nav .look-btn').click(); return !document.getElementById('look-menu').hidden; })()`);
  const lookClosed = await evaluate(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return document.getElementById('look-menu').hidden; })()`);
  record("D/dev 页任务栏视觉风格菜单可开可关", lookOpen === true && lookClosed === true, `open=${lookOpen} closed=${lookClosed}`);

  // 语言菜单
  const langOpen = await evaluate(`(() => { document.querySelector('#lp-nav .lang-btn').click(); return !document.getElementById('lang-menu').hidden; })()`);
  const langClosed = await evaluate(`(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return document.getElementById('lang-menu').hidden; })()`);
  record("D/dev 页任务栏语言菜单可开可关", langOpen === true && langClosed === true, `open=${langOpen} closed=${langClosed}`);

  // 配色色点
  const pal = await evaluate(`(() => {
    const dot = document.querySelector('#lp-nav .lp-thdot[data-lp-theme="energy"]');
    dot.click();
    return dot.getAttribute('aria-pressed') === 'true';
  })()`);
  record("D/dev 页任务栏配色色点可交互", pal === true, `pressed=${pal}`);
  await evaluate("try{localStorage.removeItem('nikki_lp_theme');}catch(e){}; true");

  // 导航链接 → 功能页
  await evaluate("document.querySelector('#lp-nav .lp-nav-link[data-route=\"features\"]').click(); true");
  await sleep(550);
  const afterNav = JSON.parse(await evaluate(`JSON.stringify({h:location.hash, view:document.body.dataset.view, disp:getComputedStyle(document.querySelector('#lp-nav')).display})`));
  record("D/dev 页点击任务栏「功能」进入二级页且任务栏保持",
    afterNav.h === "#/features" && afterNav.view === "landing" && afterNav.disp === "flex", JSON.stringify(afterNav));

  // 进入身份页 + 关于跳转回主页并滚动
  await evaluate("document.querySelector('#lp-nav .lp-actions a[href=\"#/identity\"]').click(); true");
  await sleep(450);
  const identity = JSON.parse(await evaluate(`JSON.stringify({h:location.hash, view:document.body.dataset.view, nav:getComputedStyle(document.querySelector('#lp-nav')).display})`));
  record("D/点击「进入」到达身份页且任务栏保持", identity.h === "#/identity" && identity.view === "identity" && identity.nav === "flex", JSON.stringify(identity));
  await evaluate("document.querySelector('#lp-about-link').click(); true");
  await sleep(1100);
  const about = JSON.parse(await evaluate(`JSON.stringify({h:location.hash, view:document.body.dataset.view, hasAbout:!!document.querySelector('.about-sec'), y:Math.round(scrollY), nav:getComputedStyle(document.querySelector('#lp-nav')).display})`));
  record("D/子页点击「关于」回到主页并滚动到关于板块",
    about.h === "#/" && about.view === "landing" && about.hasAbout && about.y > 0 && about.nav === "flex", JSON.stringify(about));
}

async function testMobile() {
  await viewport(390, 844);
  await goto("#/dev");
  const devMobile = JSON.parse(await evaluate(`(() => {
    const vis = ${isVis};
    const nav = document.querySelector('#lp-nav');
    const c = getComputedStyle(nav), r = nav.getBoundingClientRect();
    const burger = document.getElementById('burger');
    const langFab = document.querySelector('.lang-fab');
    return JSON.stringify({
      nav: { d: c.display, h: Math.round(r.height), top: Math.round(r.top) },
      burgerVis: vis(burger),
      burgerPos: burger ? getComputedStyle(burger).position : '',
      langBtnVis: vis(document.querySelector('#lp-nav .lang-btn')),
      langFabVis: vis(langFab),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    });
  })()`));
  record("D/390px dev 页任务栏可见 52px/无溢出",
    devMobile.nav.d === "flex" && devMobile.nav.h === 52 && devMobile.nav.top === 0 && devMobile.overflow <= 1,
    JSON.stringify(devMobile));
  record("D/390px dev 页移动端抽屉入口与语言浮动钮可用",
    devMobile.burgerVis && devMobile.burgerPos === "fixed" && !devMobile.langBtnVis && devMobile.langFabVis,
    JSON.stringify(devMobile));

  const drawer = JSON.parse(await evaluate(`(async () => {
    document.getElementById('burger').click();
    const sb = document.getElementById('sidebar');
    for (let i = 0; i < 60 && sb.getBoundingClientRect().left < -1; i++) await new Promise((r) => setTimeout(r, 50));
    const opened = document.body.classList.contains('sb-open');
    const rect = sb.getBoundingClientRect();
    return JSON.stringify({ opened, sidebarOn: rect.left >= -1 });
  })()`));
  record("D/390px dev 页汉堡钮可打开侧栏抽屉", drawer.opened && drawer.sidebarOn, JSON.stringify(drawer));
  const closed = await evaluate(`(async () => {
    document.getElementById('mask').click();
    for (let i = 0; i < 60 && document.body.classList.contains('sb-open'); i++) await new Promise((r) => setTimeout(r, 50));
    return !document.body.classList.contains('sb-open');
  })()`);
  record("D/390px dev 页遮罩可关闭侧栏抽屉", closed === true, `closed=${closed}`);

  // 主页移动端同样只有单一任务栏，按钮一致
  await goto("#/");
  const homeMobile = JSON.parse(await evaluate(`(() => {
    const vis = ${isVis};
    const nav = document.querySelector('#lp-nav');
    const c = getComputedStyle(nav), r = nav.getBoundingClientRect();
    const fontFab = document.querySelector('.lang-fab');
    return JSON.stringify({
      nav: { d: c.display, h: Math.round(r.height), top: Math.round(r.top) },
      burgerVis: vis(document.getElementById('burger')),
      langFabVis: vis(fontFab),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    });
  })()`));
  record("D/390px 主页与 dev 移动端任务栏规则一致",
    homeMobile.nav.d === "flex" && homeMobile.nav.h === 52 && !homeMobile.burgerVis && homeMobile.langFabVis && homeMobile.overflow <= 1,
    JSON.stringify(homeMobile));
}

/* ── 主流程 ── */
async function main() {
  console.log(`R67 常驻任务栏回归 · 目标 ${target} · Chrome ${CHROME}`);
  await launch();
  try {
    await testRouteConsistency();
    await testSwitchTrace();
    await testDirectAccess();
    await testFaqRoute();
    await testInteractionsDesktop();
    await testMobile();
  } catch (e) {
    record("测试运行未抛异常", false, e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : String(e));
  } finally {
    try { ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项：PASS ${results.length - failed.length} / FAIL ${failed.length}`);
  if (failed.length) {
    console.log("失败项：");
    for (const f of failed.slice(0, 25)) console.log("  -", f.name, "→", f.detail);
    process.exitCode = 1;
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
