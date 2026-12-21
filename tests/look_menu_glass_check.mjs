#!/usr/bin/env node
/**
 * R69 视觉风格弹窗 iOS 毛玻璃专项回归（零 npm 依赖 · 直接驱动本机 Chromium/Chrome/Edge CDP）
 *
 * 覆盖三类场景：
 *   A. 正常路径：亮色 / 深色 / landing energy / deep / dev 下的模糊、半透明、圆角、阴影、
 *      顶缘高光、定位几何与浮层层级。
 *   B. 交互与状态切换：开合路径、R64 锚点缩放与残影、外观切换、主题 / 语言 / 路由切换、窄屏与 RTL。
 *   C. 边界与降级：减少透明度、减少动态、无 backdrop-filter 静态回退、打印隐藏与运行时错误。
 *
 * 用法：
 *   node tests/look_menu_glass_check.mjs [--target site|single]
 *   CHROME=/path/to/chrome node tests/look_menu_glass_check.mjs --target site
 */

import { spawn } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const USAGE = "用法：node tests/look_menu_glass_check.mjs [--target site|single]";

function parseTarget(argv) {
  let target = "site";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help" || a === "-h") {
      console.log(USAGE);
      process.exit(0);
    }
    if (a === "--target") {
      const v = argv[i + 1];
      if (!v || v.startsWith("--")) {
        console.error("FAIL 参数 --target 缺少取值\n" + USAGE);
        process.exit(2);
      }
      target = v;
      i++;
      continue;
    }
    console.error(`FAIL 未识别参数：${a}\n${USAGE}`);
    process.exit(2);
  }
  if (!["site", "single"].includes(target)) {
    console.error(`FAIL 非法 --target：${target}（仅支持 site 或 single）\n${USAGE}`);
    process.exit(2);
  }
  return target;
}

const target = parseTarget(process.argv.slice(2));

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
  return cands.find((p) => p && existsSync(p)) || "";
}

const CHROME = findChrome();
const PAGE_PATH = target === "single"
  ? resolve(ROOT, "Meow Star Map 官网.html")
  : resolve(ROOT, "site", "index.html");
const BASE_URL = pathToFileURL(PAGE_PATH).href;

if (!CHROME) {
  console.error("FAIL 找不到 Chromium/Chrome/Edge（可用 CHROME= 指定路径）");
  process.exit(1);
}
if (!existsSync(PAGE_PATH)) {
  console.error("FAIL 找不到页面：" + PAGE_PATH);
  process.exit(1);
}

/* ── 最小 CDP 客户端 ── */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9900 + Math.floor(Math.random() * 300);
const profile = join(tmpdir(), `msm-look-glass-${process.pid}`);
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

async function evaluateJson(body) {
  const out = await evaluate(`(async () => JSON.stringify(await (async () => {${body}})()))()`);
  return JSON.parse(out);
}

async function launch() {
  chrome = spawn(
    CHROME,
    [
      "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
      "--disable-extensions", "--allow-file-access-from-files", "--force-color-profile=srgb",
      "--window-size=1440,900", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  chrome.stderr.on("data", () => {});
  let up = false;
  for (let i = 0; i < 120; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/json/version`); up = true; break; } catch { await sleep(120); }
  }
  if (!up) throw new Error("CDP 启动超时（120×120ms）");
  const tgt = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.addEventListener("open", res, { once: true });
    ws.addEventListener("error", () => rej(new Error("WebSocket 连接失败")), { once: true });
  });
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
  await sleep(70);
}

async function setMedia({ media = "", reducedMotion = "no-preference", reducedTransparency = "no-preference" } = {}) {
  await send("Emulation.setEmulatedMedia", {
    media,
    features: [
      { name: "prefers-reduced-motion", value: reducedMotion },
      { name: "prefers-reduced-transparency", value: reducedTransparency },
    ],
  });
  await sleep(50);
}

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || detail == null ? "" : "  → " + detail}`);
}
const compact = (v) => {
  try { return typeof v === "string" ? v : JSON.stringify(v); } catch { return String(v); }
};

const EXPECTED_VIEW = (hash) => {
  if (hash === "#/identity") return "identity";
  if (hash === "#/dev" || hash.startsWith("#/dev/")) return "dev";
  return "landing";
};

async function waitRoute(hash, timeout = 12000) {
  const t0 = Date.now();
  const view = EXPECTED_VIEW(hash);
  while (Date.now() - t0 < timeout) {
    const st = await evaluate(`(() => {
      const app = document.getElementById('app');
      return {
        ready: document.readyState,
        h: location.hash || '#/',
        view: document.body ? document.body.dataset.view : '',
        boot: !!(document.documentElement && document.documentElement.hasAttribute('data-i18n-boot')),
        appReady: !!app && !app.querySelector('.skel') && app.children.length > 0
      };
    })()`);
    if (st.ready === "complete" && st.h === hash && st.view === view && st.appReady && !st.boot) {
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

async function resetPrefs() {
  await goto("#/");
  await evaluate(`(() => {
    try {
      localStorage.setItem('nikki_theme', 'light');
      localStorage.setItem('nikki_look', 'color');
      localStorage.setItem('nikki_lp_theme', 'slim');
      localStorage.removeItem('nikki_flow');
      localStorage.setItem('nikki_lang', 'zh');
    } catch (e) {}
    document.documentElement.setAttribute('data-theme', 'light');
    document.documentElement.setAttribute('data-look', 'color');
    return true;
  })()`);
  await sleep(80);
}

async function waitLookSettled(timeout = 2000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await evaluateJson(`
      const m = document.getElementById('look-menu');
      return {
        exists: !!m,
        hidden: !m || m.hidden,
        running: m && m.getAnimations ? m.getAnimations().filter((a) => a.playState === 'running').length : 0
      };
    `);
    if (s.exists && !s.hidden && s.running === 0) {
      await sleep(25);
      return true;
    }
    await sleep(70);
  }
  return false;
}

async function openLook(initial = 80) {
  await evaluate(`(() => { const b = document.querySelector('#lp-nav .look-btn'); if (b) b.click(); return true; })()`);
  await sleep(Math.min(initial, 120));
  await waitLookSettled();
  return evaluateJson(`
    const b = document.querySelector('#lp-nav .look-btn');
    const m = document.getElementById('look-menu');
    return { ok: !!m && !m.hidden, hidden: !m || m.hidden, expanded: b ? b.getAttribute('aria-expanded') : null };
  `);
}

async function closeLook(wait = 380) {
  await evaluate(`(() => {
    const m = document.getElementById('look-menu');
    if (m && !m.hidden) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return true;
  })()`);
  await sleep(wait);
}

const COLLECT_STYLE = `
  const m = document.getElementById('look-menu');
  if (!m) return { missing: true };
  const cs = getComputedStyle(m);
  const ac = getComputedStyle(m, '::after');
  const nav = document.querySelector('#lp-nav');
  const navCs = nav ? getComputedStyle(nav) : null;
  const r = m.getBoundingClientRect();
  const nr = nav ? nav.getBoundingClientRect() : null;
  const wx = document.getElementById('about-wx');
  const parse = (s) => {
    const mm = /rgba?\\(([^)]+)\\)/.exec(s || '');
    if (!mm) return null;
    const p = mm[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0] || 0, g: p[1] || 0, b: p[2] || 0, a: p.length > 3 ? p[3] : 1 };
  };
  const opt = m.querySelector('.look-opt');
  const optDesc = m.querySelector('.look-opt i');
  const bf = cs.backdropFilter || cs.webkitBackdropFilter || '';
  return {
    hidden: m.hidden,
    display: cs.display,
    position: cs.position,
    z: parseFloat(cs.zIndex) || 0,
    navZ: navCs ? (parseFloat(navCs.zIndex) || 0) : 0,
    wxZ: wx ? (parseFloat(getComputedStyle(wx).zIndex) || 0) : 0,
    radius: [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((x) => parseFloat(x) || 0),
    overflow: cs.overflow,
    overflowX: cs.overflowX,
    overflowY: cs.overflowY,
    bg: parse(cs.backgroundColor),
    bgRaw: cs.backgroundColor,
    border: parse(cs.borderTopColor),
    shadow: cs.boxShadow,
    backdrop: bf,
    hasBlur: /blur\\(20px\\)/.test(bf),
    hasSaturate: /saturate\\((?:1\\.8|180%)\\)/.test(bf),
    hasRefract: /url\\((?:["']?#lg-refract["']?)\\)/.test(bf),
    text: parse(opt ? getComputedStyle(opt).color : cs.color),
    descText: parse(optDesc ? getComputedStyle(optDesc).color : cs.color),
    afterDisplay: ac.display,
    afterHeight: parseFloat(ac.height) || 0,
    afterPointer: ac.pointerEvents,
    afterOpacity: parseFloat(ac.opacity),
    afterBg: ac.backgroundImage,
    rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
    navBottom: nr ? nr.bottom : 0,
    vw: window.innerWidth,
    vh: window.innerHeight,
    inlineTransform: m.style.transform,
    inlineOpacity: m.style.opacity,
    animCount: m.getAnimations ? m.getAnimations().length : 0,
    rootTheme: document.documentElement.getAttribute('data-theme'),
    rootLook: document.documentElement.getAttribute('data-look'),
    rootDir: document.documentElement.getAttribute('dir') || '',
    lpClass: (document.querySelector('.lp-root') || {}).className || '',
    scrollOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    supportsRefract: (() => { try { return CSS.supports('backdrop-filter', 'url(#lg-refract) blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'url(#lg-refract) blur(1px)'); } catch (e) { return false; } })()
  };
`;

async function collectStyle() {
  return evaluateJson(COLLECT_STYLE);
}

const isGlass = (st) =>
  !st.hidden && st.display !== "none" && st.bg && st.bg.a >= 0.5 && st.bg.a <= 0.8 &&
  st.hasBlur && st.hasSaturate && (!st.supportsRefract || st.hasRefract);

async function testNormal() {
  await viewport(1440, 900);
  await setMedia();
  await resetPrefs();

  // A1 默认亮色 landing
  let opened = await openLook();
  let st = await collectStyle();
  record("A1 默认亮色 landing 可打开玻璃弹窗", opened.ok && isGlass(st) && st.position === "fixed", compact({ opened, st }));
  record("A1 圆角 22px / 内容裁切 / 层级 88>导航80",
    st.radius.every((v) => v === 22) && st.overflow === "hidden" && st.z === 88 && st.navZ === 80 && st.z > st.navZ && st.z < st.wxZ,
    compact({ radius: st.radius, overflow: st.overflow, z: st.z, navZ: st.navZ, wxZ: st.wxZ }));
  record("A1 内高光 + 外阴影 + 顶缘柔光带",
    st.shadow !== "none" && /inset/.test(st.shadow) && st.afterDisplay === "block" &&
    Math.abs(st.afterHeight - 1.5) < 0.2 && st.afterPointer === "none" && /gradient/.test(st.afterBg),
    compact({ shadow: st.shadow, after: [st.afterDisplay, st.afterHeight, st.afterPointer, st.afterBg] }));
  record("A1 定位在任务栏下方 8px、宽 304、视口内不溢出",
    Math.abs((st.rect.top - st.navBottom) - 8) <= 1.1 && Math.abs(st.rect.width - 304) <= 1.1 &&
    st.rect.left >= -0.5 && st.rect.right <= st.vw + 0.5,
    compact({ top: st.rect.top, navBottom: st.navBottom, rect: st.rect, vw: st.vw }));

  // A2 亮色 landing energy / deep
  await closeLook();
  for (const theme of ["energy", "deep"]) {
    const selected = await evaluateJson(`
      const dot = document.querySelector('#lp-nav .lp-thdot[data-lp-theme="${theme}"]');
      if (dot) dot.click();
      await new Promise((r) => setTimeout(r, 80));
      return { pressed: dot ? dot.getAttribute('aria-pressed') : null, cls: (document.querySelector('.lp-root') || {}).className || '' };
    `);
    await openLook();
    st = await collectStyle();
    const lightText = st.text && (st.text.r + st.text.g + st.text.b) / 3 >= 180;
    record(`A2 亮色 landing ${theme} 使用暗玻璃且不再 92% 不透明`,
      selected.pressed === "true" && selected.cls.includes(`lp-theme-${theme}`) &&
      isGlass(st) && st.bg.r < 60 && st.bg.g < 60 && st.bg.b < 70 && st.bg.a <= 0.7 &&
      /url\(/.test(st.backdrop) === st.supportsRefract && lightText,
      compact({ selected, bg: st.bg, backdrop: st.backdrop, text: st.text, supportsRefract: st.supportsRefract }));
    await closeLook();
  }
  await evaluate(`(() => { const d = document.querySelector('#lp-nav .lp-thdot[data-lp-theme="slim"]'); if (d) d.click(); return true; })()`);
  await sleep(80);

  // A3 深色主题（landing 与 dev）
  await evaluate(`(() => { document.documentElement.setAttribute('data-theme', 'dark'); try { localStorage.setItem('nikki_theme', 'dark'); } catch (e) {} return true; })()`);
  await openLook();
  st = await collectStyle();
  record("A3 深色 landing 使用深色半透明、低透明白描边与弱高光",
    isGlass(st) && st.bg.r < 40 && st.bg.g < 45 && st.bg.b < 55 && st.bg.a >= 0.5 && st.bg.a <= 0.75 &&
    st.border && st.border.r >= 200 && st.border.a > 0 && st.border.a <= 0.25 &&
    st.afterOpacity > 0 && st.afterOpacity <= 0.5 && /inset/.test(st.shadow) &&
    st.text && (st.text.r + st.text.g + st.text.b) / 3 >= 180,
    compact({ bg: st.bg, border: st.border, afterOpacity: st.afterOpacity, text: st.text }));
  await closeLook();

  await goto("#/dev");
  await sleep(500);
  await evaluate(`document.documentElement.setAttribute('data-theme', 'dark'); true`);
  await openLook();
  st = await collectStyle();
  record("A3 深色 dev 子页保持同一玻璃口径", isGlass(st) && st.bg.r < 40 && st.bg.a <= 0.75 && st.z === 88 && st.radius.every((v) => v === 22), compact(st));
  await closeLook();

  // A4 层级与关闭残影
  await evaluate(`document.documentElement.setAttribute('data-theme', 'light'); true`);
  opened = await openLook();
  const ghost = await evaluateJson(`
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    const g = document.querySelector('.ios-ghost');
    if (!g) return { exists: false };
    const cs = getComputedStyle(g);
    const parse = (s) => { const m = /rgba?\\(([^)]+)\\)/.exec(s || ''); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0] || 0, a: p.length > 3 ? p[3] : 1 }; };
    return {
      exists: true, z: parseFloat(cs.zIndex) || 0, radius: parseFloat(cs.borderTopLeftRadius) || 0,
      bg: parse(cs.backgroundColor), shadow: cs.boxShadow, backdrop: cs.backdropFilter || cs.webkitBackdropFilter || ''
    };
  `);
  record("A4 关闭残影继承新材质且层级 96 高于弹窗 88",
    opened.ok && ghost.exists && ghost.z === 96 && ghost.z > 88 && ghost.radius === 22 &&
    ghost.bg && ghost.bg.a >= 0.5 && ghost.bg.a <= 0.8 && /blur\(20px\)/.test(ghost.backdrop) && ghost.shadow !== "none",
    compact(ghost));
  // 残影移除依赖 WAAPI finish 事件；无头环境首帧偶有延迟，改为轮询至动画收尾（上限 3s），断言不变
  let ghostGone = false;
  for (let i = 0; i < 30; i++) {
    if (!(await evaluate(`!!document.querySelector('.ios-ghost')`))) { ghostGone = true; break; }
    await sleep(100);
  }
  record("A4 残影在关闭动画结束后移除", ghostGone, "ghost 仍存在（3s 轮询后）");
}

async function testInteraction() {
  await viewport(1440, 900);
  await setMedia();
  await goto("#/");
  await resetPrefs();

  // B1 开合路径
  const openClick = await evaluateJson(`
    const b = document.querySelector('#lp-nav .look-btn');
    b.click();
    await new Promise((r) => setTimeout(r, 400));
    const m = document.getElementById('look-menu');
    const firstOpen = !m.hidden && b.getAttribute('aria-expanded') === 'true';
    b.click();
    await new Promise((r) => setTimeout(r, 40));
    const closedByTrigger = m.hidden && b.getAttribute('aria-expanded') === 'false' && document.activeElement === b;
    await new Promise((r) => setTimeout(r, 360));
    b.click();
    await new Promise((r) => setTimeout(r, 200));
    document.getElementById('app').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    const closedByOutside = m.hidden && b.getAttribute('aria-expanded') === 'false';
    await new Promise((r) => setTimeout(r, 340));
    b.click();
    await new Promise((r) => setTimeout(r, 200));
    window.dispatchEvent(new Event('scroll'));
    const closedByScroll = m.hidden;
    await new Promise((r) => setTimeout(r, 340));
    b.click();
    await new Promise((r) => setTimeout(r, 200));
    window.dispatchEvent(new Event('resize'));
    const closedByResize = m.hidden;
    await new Promise((r) => setTimeout(r, 340));
    b.click();
    await new Promise((r) => setTimeout(r, 200));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((r) => setTimeout(r, 40));
    const closedByEsc = m.hidden && b.getAttribute('aria-expanded') === 'false' && document.activeElement === b;
    return { firstOpen, closedByTrigger, closedByOutside, closedByScroll, closedByResize, closedByEsc };
  `);
  record("B1 点击 / 二次点击 / 外部 / 滚动 / 缩放 / Escape 均可开合且同步 aria/焦点",
    Object.values(openClick).every(Boolean), compact(openClick));
  await sleep(380);

  // B2 R64 锚点缩放打开 + 最终无残留
  const spatial = await evaluateJson(`
    const b = document.querySelector('#lp-nav .look-btn');
    const m = document.getElementById('look-menu');
    b.click();
    await new Promise((r) => setTimeout(r, 50));
    return { early: { anim: m.getAnimations ? m.getAnimations().length : 0, hidden: m.hidden } };
  `);
  for (let i = 0; i < 30; i++) {
    await sleep(70);
    const running = await evaluate(`(() => { const m = document.getElementById('look-menu'); return m.getAnimations ? m.getAnimations().filter((a) => a.playState === 'running').length : 0; })()`);
    if (running === 0) break;
  }
  await sleep(30);
  const late = await evaluateJson(`
    const m = document.getElementById('look-menu');
    return { anim: m.getAnimations ? m.getAnimations().length : 0, hidden: m.hidden, transform: m.style.transform, opacity: m.style.opacity };
  `);
  spatial.late = late;
  record("B2 R64 打开动画运行并在 340ms 后清理 transform/opacity",
    spatial.early.hidden === false && spatial.early.anim > 0 && spatial.late.hidden === false &&
    spatial.late.anim === 0 && spatial.late.transform === "" && spatial.late.opacity === "",
    compact(spatial));

  // B3 外观切换 plain / color
  await evaluate(`(() => { const b = document.querySelector('#look-menu .look-opt[data-look="plain"]'); b.click(); return true; })()`);
  await sleep(30);
  const plainState = await evaluateJson(`
    const b = document.querySelector('#lp-nav .look-btn');
    const m = document.getElementById('look-menu');
    return {
      look: document.documentElement.getAttribute('data-look'),
      stored: localStorage.getItem('nikki_look'),
      hidden: m.hidden,
      expanded: b.getAttribute('aria-expanded'),
      pressed: !!document.querySelector('#look-menu .look-opt[data-look="plain"][aria-pressed="true"]')
    };
  `);
  await sleep(360);
  await openLook();
  const plainStyle = await collectStyle();
  record("B3 极简全白：状态与存储同步，弹窗为实底且无模糊/无高光",
    plainState.look === "plain" && plainState.stored === "plain" && plainState.hidden &&
    plainState.expanded === "false" && plainState.pressed && plainStyle.bg && plainStyle.bg.a === 1 &&
    (!plainStyle.backdrop || plainStyle.backdrop === "none") && plainStyle.afterDisplay === "none" &&
    plainStyle.radius.every((v) => v === 22) && plainStyle.z === 88,
    compact({ plainState, plainStyle }));

  await evaluate(`(() => { const b = document.querySelector('#look-menu .look-opt[data-look="color"]'); b.click(); return true; })()`);
  await sleep(400);
  await openLook();
  const colorStyle = await collectStyle();
  record("B3 切回彩色氛围恢复玻璃、顶缘高光与半透明材质",
    colorStyle.rootLook === "color" && isGlass(colorStyle) && colorStyle.afterDisplay === "block",
    compact(colorStyle));
  await closeLook();

  // B4 主题切换（UI 按钮）与语言重建、路由切换
  const theme = await evaluateJson(`
    const b = document.querySelector('#lp-nav .lp-themebtn');
    const before = document.documentElement.getAttribute('data-theme') || 'light';
    b.click();
    await new Promise((r) => setTimeout(r, 80));
    const after = document.documentElement.getAttribute('data-theme') || 'light';
    return { before, after };
  `);
  await openLook();
  const themeStyle = await collectStyle();
  record("B4 任务栏主题按钮切换后弹窗玻璃样式同步更新",
    theme.before !== theme.after && themeStyle.rootTheme === theme.after && isGlass(themeStyle),
    compact({ theme, themeStyle }));

  // 语言切换触发 #look-menu innerHTML 重建
  await evaluate(`try { window.__i18n.set('en', true); } catch (e) {} true`);
  let langOk = false;
  for (let i = 0; i < 40; i++) {
    langOk = await evaluate(`(() => { try { return window.__i18n && window.__i18n.lang() === 'en'; } catch (e) { return false; } })()`);
    if (langOk) break;
    await sleep(100);
  }
  await sleep(350);
  await openLook();
  const langStyle = await collectStyle();
  const langText = await evaluate(`(document.querySelector('#look-menu .look-menu-h') || {}).textContent || ''`);
  record("B4 语言切换重建菜单后仍保持玻璃样式",
    langOk && langText.length > 0 && isGlass(langStyle) && langStyle.afterDisplay === "block",
    compact({ langOk, langText, langStyle }));
  await closeLook();
  await evaluate(`try { window.__i18n.set('zh', true); } catch (e) {} true`);
  for (let i = 0; i < 30; i++) {
    if (await evaluate(`(() => { try { return window.__i18n.lang() === 'zh'; } catch (e) { return false; } })()`)) break;
    await sleep(100);
  }
  await sleep(350);

  await goto("#/features");
  await openLook();
  const routeStyle = await collectStyle();
  record("B4 路由切换到功能页后弹窗仍为玻璃材质", isGlass(routeStyle) && routeStyle.z === 88, compact(routeStyle));
  await closeLook();
}

async function testResponsive() {
  await setMedia();
  await viewport(390, 844);
  await goto("#/dev");
  const mobileBtn = await evaluateJson(`
    const b = document.querySelector('#lp-nav .look-btn');
    const r = b.getBoundingClientRect();
    b.click();
    await new Promise((r) => setTimeout(r, 420));
    const m = document.getElementById('look-menu');
    const mr = m.getBoundingClientRect();
    return {
      btnVisible: getComputedStyle(b).display !== 'none' && r.width > 0 && r.height > 0,
      btn: { w: r.width, h: r.height },
      open: !m.hidden,
      rect: { left: mr.left, right: mr.right, top: mr.top, width: mr.width, bottom: mr.bottom },
      vw: window.innerWidth, vh: window.innerHeight,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  `);
  record("B5 390px 窄屏按钮 44px 可点击，弹窗在视口内且横向无溢出",
    mobileBtn.btnVisible && mobileBtn.btn.w >= 44 && mobileBtn.btn.h >= 44 && mobileBtn.open &&
    mobileBtn.rect.left >= -0.5 && mobileBtn.rect.right <= mobileBtn.vw + 0.5 &&
    mobileBtn.rect.bottom <= mobileBtn.vh + 1 && mobileBtn.rect.width <= mobileBtn.vw - 24 + 1 && mobileBtn.overflow <= 1,
    compact(mobileBtn));

  // RTL
  await evaluate(`document.documentElement.setAttribute('dir', 'rtl'); true`);
  await sleep(80);
  await evaluate(`(() => { const m = document.getElementById('look-menu'); if (m && !m.hidden) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } return true; })()`);
  await sleep(360);
  await openLook(420);
  const rtl = await collectStyle();
  record("B5 RTL 镜像下弹窗仍在视口内、无横向溢出",
    rtl.rect.left >= -0.5 && rtl.rect.right <= rtl.vw + 0.5 && rtl.scrollOverflow <= 1 && isGlass(rtl),
    compact(rtl));
  await closeLook();
  await evaluate(`document.documentElement.removeAttribute('dir'); true`);

  // 320px 极窄
  await viewport(320, 720);
  await goto("#/");
  await openLook(420);
  const narrow = await collectStyle();
  record("B5 320px 极窄屏宽度收敛为视口宽减 24 且不越界",
    Math.abs(narrow.rect.width - 296) <= 1.1 && narrow.rect.left >= -0.5 && narrow.rect.right <= narrow.vw + 0.5 && narrow.scrollOverflow <= 1,
    compact({ width: narrow.rect.width, rect: narrow.rect, vw: narrow.vw, overflow: narrow.scrollOverflow }));
  await closeLook();
  await viewport(1440, 900);
}

async function testFallback() {
  await viewport(1440, 900);
  await setMedia();
  await goto("#/");
  await resetPrefs();

  // C1 减少透明度
  await setMedia({ reducedTransparency: "reduce" });
  await openLook();
  let st = await collectStyle();
  record("C1 减少透明度时退回实底、无模糊、无顶缘高光",
    st.bg && st.bg.a === 1 && (!st.backdrop || st.backdrop === "none") && st.afterDisplay === "none" &&
    st.radius.every((v) => v === 22) && st.z === 88,
    compact(st));
  await closeLook();

  // C2 减少动态
  await setMedia({ reducedMotion: "reduce", reducedTransparency: "no-preference" });
  const rm = await evaluateJson(`
    const b = document.querySelector('#lp-nav .look-btn');
    const m = document.getElementById('look-menu');
    b.click();
    await new Promise((r) => setTimeout(r, 20));
    const open = { hidden: m.hidden, anim: m.getAnimations ? m.getAnimations().length : 0, transform: m.style.transform, opacity: m.style.opacity };
    const cs = getComputedStyle(m);
    const bg = cs.backgroundColor;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise((r) => setTimeout(r, 0));
    return { open, bg, ghost: !!document.querySelector('.ios-ghost') };
  `);
  record("C2 减少动态时瞬时开合、不生成残影且玻璃静态样式仍生效",
    rm.open.hidden === false && rm.open.anim === 0 && rm.open.transform === "" && rm.open.opacity === "" &&
    /rgba\(255, 255, 255, 0\.66\)/.test(rm.bg) && rm.ghost === false,
    compact(rm));
  await sleep(100);

  // C3 静态回退：玻璃声明全部位于 @supports 内，基础规则仍保留实底
  const cssCheck = await evaluateJson(`
    let baseBg = '';
    let glassRules = 0;
    let glassOutsideSupports = 0;
    const walk = (rules, inSupports) => {
      for (const r of rules) {
        if (r.type === 4 || r.type === 12 || r.type === 3) {
          walk(r.cssRules || [], inSupports || r.type === 12);
          continue;
        }
        if (!r.style || !r.selectorText) continue;
        const sel = r.selectorText;
        if (sel === '.look-menu' && r.style.background && r.style.background.includes('var(--card)')) baseBg = r.style.background;
        const bf = r.style.backdropFilter || r.style.webkitBackdropFilter || '';
        if (sel.includes('#look-menu') && bf && bf !== 'none') {
          glassRules++;
          if (!inSupports) glassOutsideSupports++;
        }
      }
    };
    for (const sheet of document.styleSheets) {
      try { walk(sheet.cssRules || [], false); } catch (e) {}
    }
    return { baseBg, glassRules, glassOutsideSupports };
  `);
  record("C3 玻璃声明全部由 @supports 门控，基础 .look-menu 保留 var(--card) 实底回退",
    cssCheck.baseBg.includes("var(--card)") && cssCheck.glassRules >= 1 && cssCheck.glassOutsideSupports === 0,
    compact(cssCheck));

  // C4 打印隐藏
  await setMedia();
  await openLook(100);
  await send("Emulation.setEmulatedMedia", { media: "print", features: [] });
  await sleep(60);
  const print = await evaluateJson(`
    const m = document.getElementById('look-menu');
    return {
      display: getComputedStyle(m).display,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  `);
  record("C4 打印媒体隐藏弹窗且页面无横向溢出", print.display === "none" && print.overflow <= 1, compact(print));
  await send("Emulation.setEmulatedMedia", { media: "", features: [] });
  await sleep(60);
  await evaluate(`(() => { const m = document.getElementById('look-menu'); if (m) m.hidden = true; return true; })()`);
}

async function main() {
  console.log(`R69 视觉风格弹窗毛玻璃回归 · 目标 ${target} · 浏览器 ${CHROME}`);
  await launch();
  try {
    await testNormal();
    await testInteraction();
    await testResponsive();
    await testFallback();
    const errs = await evaluate(`(window.__pageErrors || []).slice()`);
    record("C4 全流程无未捕获运行时错误", Array.isArray(errs) && errs.length === 0, compact(errs));
  } catch (e) {
    record("测试运行未抛异常", false, e && e.stack ? e.stack.split("\n").slice(0, 4).join(" | ") : String(e));
  } finally {
    try { ws.close(); } catch {}
    try { chrome.kill("SIGKILL"); } catch {}
    await sleep(120);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
  const failed = results.filter((r) => !r.ok);
  console.log(`\n合计 ${results.length} 项：PASS ${results.length - failed.length} / FAIL ${failed.length}`);
  if (failed.length) {
    console.log("失败项：");
    for (const f of failed.slice(0, 30)) console.log("  -", f.name, "→", String(f.detail).slice(0, 600));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error("FAIL 测试启动失败：" + (e && e.message ? e.message : e));
  process.exitCode = 1;
});