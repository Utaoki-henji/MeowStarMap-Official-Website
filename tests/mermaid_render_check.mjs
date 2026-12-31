#!/usr/bin/env node
/**
 * R68 开发者工作台 Mermaid 流程图渲染回归测试（零 npm 依赖 · CDP 驱动本机 Chromium/Chrome）
 *
 * 覆盖三类场景：
 *   A. 正常路径：doc004/doc005/doc006 渲染成可视化 SVG，隐藏原始源码，节点/连线/箭头/文字完整，
 *      默认适应态不截断、不溢出、节点不重叠、标签不越界。
 *   B. 交互与响应式：缩放按钮与百分比、适应、拖动平移、Ctrl+滚轮缩放/普通滚轮放行、键盘操作、
 *      源码展开与还原、明暗主题重渲染、1440/768/390 容器自适应、路由往返清理。
 *   C. 边界、语法与失败回退：常见 flowchart 语法、长文本/长无空格 token 换行、复杂布局、
 *      非法/空/超长源码给出明确提示并逐字保留原始内容、故障隔离与幂等。
 *
 * 用法：
 *   node tests/mermaid_render_check.mjs [--target site|single]
 *   CHROME=/path/to/chrome node tests/mermaid_render_check.mjs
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
const PAGE_PATH =
  target === "single"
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PORT = 9300 + Math.floor(Math.random() * 300);
const profile = join(tmpdir(), `msm-mmd-test-${process.pid}`);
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
  const r = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.result?.exceptionDetails) {
    throw new Error(
      r.result.exceptionDetails.exception?.description ||
        r.result.exceptionDetails.text ||
        "evaluate failed",
    );
  }
  return r.result?.result?.value;
}

async function launch() {
  chrome = spawn(
    CHROME,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-gpu",
      "--hide-scrollbars",
      "--disable-extensions",
      "--allow-file-access-from-files",
      "--window-size=1440,900",
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: ["ignore", "pipe", "pipe"] },
  );
  chrome.stderr.on("data", () => {});
  for (let i = 0; i < 100; i++) {
    try {
      await fetch(`http://127.0.0.1:${PORT}/json/version`);
      break;
    } catch {
      await sleep(120);
    }
  }
  const tgt = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(tgt.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r, { once: true }));
  ws.addEventListener("message", (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) {
      const { res, rej } = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) rej(new Error(m.error.message));
      else res(m);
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
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 700,
  });
}

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : "  → " + String(detail).slice(0, 700)}`);
}

async function runCase(name, fn) {
  try {
    const out = await fn();
    if (out && out.ok === false) record(name, false, out.detail);
    else record(name, true, out && out.detail);
  } catch (e) {
    record(name, false, (e && e.message) || String(e));
  }
}

async function waitFor(expr, timeout = 7000, step = 90) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < timeout) {
    try {
      const v = await evaluate(`(${expr})`);
      last = v;
      if (v) return true;
    } catch (e) {
      last = e.message;
    }
    await sleep(step);
  }
  return false;
}

async function gotoDoc(hash, titlePart, timeout = 10000) {
  await send("Page.navigate", { url: BASE_URL + hash });
  const ok = await waitFor(
    `(() => {
      if (document.readyState !== 'complete') return false;
      if ((location.hash || '') !== ${JSON.stringify(hash)}) return false;
      const t = (document.querySelector('.page-title') || {}).textContent || '';
      return !!document.querySelector('.doc-article') && t.indexOf(${JSON.stringify(titlePart)}) >= 0;
    })()`,
    timeout,
  );
  if (!ok) throw new Error(`等待文档加载超时：${hash}`);
}

async function gotoHash(hash, titlePart, timeout = 9000) {
  await evaluate(`location.hash=${JSON.stringify(hash)}`);
  const ok = await waitFor(
    `(() => {
      if ((location.hash || '') !== ${JSON.stringify(hash)}) return false;
      const t = (document.querySelector('.page-title') || {}).textContent || '';
      return !!document.querySelector('.doc-article') && t.indexOf(${JSON.stringify(titlePart)}) >= 0;
    })()`,
    timeout,
  );
  if (!ok) throw new Error(`等待路由切换超时：${hash}`);
}

async function waitMmdSettled(timeout = 8000) {
  return waitFor(
    `(() => {
      const fs = [...document.querySelectorAll('.d-mermaid')];
      return fs.length > 0 && fs.every((f) => f.dataset.mmdState === 'ready' || f.dataset.mmdState === 'error');
    })()`,
    timeout,
  );
}

const GEOM_JS = `(() => {
  const fig = document.querySelector('.d-mermaid');
  if (!fig) return { missing: true };
  const vp = fig.querySelector('.mmd-viewport');
  const svg = fig.querySelector('svg.flowchart');
  const stage = fig.querySelector('.mmd-stage');
  const rect = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1) }; };
  let scale = null, tx = null, ty = null;
  if (stage) {
    const m = new DOMMatrixReadOnly(getComputedStyle(stage).transform || 'none');
    scale = +Math.hypot(m.a, m.b).toFixed(4);
    tx = +m.e.toFixed(2); ty = +m.f.toFixed(2);
  }
  const nodes = svg ? [...svg.querySelectorAll('g.node')].map((n) => ({ r: rect(n), txt: (n.textContent || '').trim(), id: n.id })) : [];
  const svgR = rect(svg);
  const vpR = rect(vp);
  const labelsInside = () => {
    let out = [];
    if (!svg) return out;
    for (const n of svg.querySelectorAll('g.node')) {
      const nr = n.getBoundingClientRect();
      const labs = [...n.querySelectorAll('.nodeLabel, .nodeLabel p')];
      for (const l of labs) {
        const lr = l.getBoundingClientRect();
        if (lr.width < 1 || lr.height < 1) continue;
        if (lr.left < nr.left - 2.5 || lr.right > nr.right + 2.5 || lr.top < nr.top - 2.5 || lr.bottom > nr.bottom + 2.5) {
          out.push({ txt: (n.textContent || '').slice(0, 24), node: [nr.left, nr.top, nr.right, nr.bottom].map((v) => Math.round(v)), label: [lr.left, lr.top, lr.right, lr.bottom].map((v) => Math.round(v)) });
        }
      }
    }
    return out;
  };
  const pairOverlap = () => {
    const bad = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i].r, b = nodes[j].r;
        const ox = Math.min(a.right, b.right) - Math.max(a.x, b.x);
        const oy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
        if (ox > 1.5 && oy > 1.5) bad.push([nodes[i].id, nodes[j].id, +ox.toFixed(1), +oy.toFixed(1)]);
      }
    }
    return bad;
  };
  const outOfSvg = () => {
    if (!svg) return ['no-svg'];
    const bad = [];
    for (const n of nodes) {
      if (n.r.x < svgR.x - 2 || n.r.right > svgR.right + 2 || n.r.y < svgR.y - 2 || n.r.bottom > svgR.bottom + 2) bad.push(n.id);
    }
    return bad;
  };
  return {
    state: fig.dataset.mmdState || '',
    cls: fig.className,
    hasSvg: !!svg,
    svgClass: svg ? svg.getAttribute('class') : '',
    rawHidden: (() => { const pre = fig.querySelector('pre.d-code'); if (!pre) return null; const cs = getComputedStyle(pre); return cs.display === 'none' || cs.visibility === 'hidden' || pre.hidden; })(),
    rawText: (fig.querySelector('pre.d-code code') || {}).textContent || '',
    vpR, svgR, scale, tx, ty,
    zoomText: ((fig.querySelector('.mmd-zoom') || {}).textContent || '').trim(),
    nodes,
    nodeTexts: nodes.map((n) => n.txt),
    edgePaths: svg ? svg.querySelectorAll('.edgePath, path.flowchart-link').length : 0,
    arrows: svg ? svg.querySelectorAll('marker, [marker-end], [marker-start]').length : 0,
    labelsInside: labelsInside(),
    overlaps: pairOverlap(),
    outOfSvg: outOfSvg(),
    pageOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    buttons: fig ? [...fig.querySelectorAll('button[data-mmd-act]')].map((b) => ({ act: b.dataset.mmdAct, h: +b.getBoundingClientRect().height.toFixed(1), visible: b.getBoundingClientRect().width > 0 && getComputedStyle(b).visibility !== 'hidden' && getComputedStyle(b).display !== 'none' })) : [],
    errors: !!fig.querySelector('.mmd-error'),
    rawVisible: (() => { const pre = fig.querySelector('pre.d-code'); if (!pre) return false; const r = pre.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(pre).display !== 'none' && getComputedStyle(pre).visibility !== 'hidden'; })(),
    cardR: rect(fig),
    pageErrors: (window.__pageErrors || []).slice()
  };
})()`;

async function geom() {
  return evaluate(GEOM_JS);
}

async function clickButton(act) {
  return evaluate(`(() => { const b = document.querySelector('.d-mermaid button[data-mmd-act="' + ${JSON.stringify(act)} + '"]'); if (!b) return false; b.click(); return true; })()`);
}

async function stageState() {
  // 按钮和键盘有短过渡。几何断言读停稳后的画面，超时仍报错。
  const settled = await evaluate(`(async () => {
    const animations = document.querySelector('.d-mermaid .mmd-stage')?.getAnimations() || [];
    if (!animations.length) return true;
    return Promise.race([
      Promise.all(animations.map(a => a.finished)).then(() => true),
      new Promise(resolve => setTimeout(() => resolve(false), 550))
    ]);
  })()`);
  if (!settled) throw new Error("流程图变换未在 550ms 内结束");
  return evaluate(`(() => {
    const fig = document.querySelector('.d-mermaid');
    if (!fig) return null;
    const stage = fig.querySelector('.mmd-stage');
    const vp = fig.querySelector('.mmd-viewport');
    if (!stage || !vp) return { missing: true };
    const m = new DOMMatrixReadOnly(getComputedStyle(stage).transform || 'none');
    const r = vp.getBoundingClientRect();
    return { scale: +Math.hypot(m.a, m.b).toFixed(4), tx: +m.e.toFixed(2), ty: +m.f.toFixed(2), zoom: (fig.querySelector('.mmd-zoom') || {}).textContent || '', vp: [r.x, r.y, r.width, r.height].map((v) => +v.toFixed(1)) };
  })()`);
}

const DOCS = [
  { hash: "#/dev/d-arch/doc004", title: "三进程与契约通道", nodes: 5, must: ["renderer React", "contract:call", "main handlers", "SQLite", "媒体文件 / 缩略图"] },
  { hash: "#/dev/d-arch/doc005", title: "插件内核与生命周期", nodes: 7, must: ["安装 / 更新", "manifest 校验", "registry.json", "插件可用", "回滚 / 停用并记录日志"] },
  { hash: "#/dev/d-arch/doc006", title: "数据层与媒体管线", nodes: 6, must: ["媒体目录", "增量扫描 worker", "SQLite 索引", "sharp 缩略图", "缩略图缓存", "media:// 请求"] },
];

/* ── A. 正常路径 ── */
async function testNormal() {
  for (let i = 0; i < DOCS.length; i++) {
    const d = DOCS[i];
    await runCase(`A/${d.hash} 原始文档已加载`, async () => {
      if (i === 0) await gotoDoc(d.hash, d.title);
      else await gotoHash(d.hash, d.title);
      const title = await evaluate(`((document.querySelector('.page-title')||{}).textContent||'').trim()`);
      return { ok: title.indexOf(d.title) >= 0, detail: `title=${title}` };
    });

    await runCase(`A/${d.hash} 渲染为可视化 SVG 且默认隐藏源码`, async () => {
      const settled = await waitMmdSettled(8000);
      if (!settled) return { ok: false, detail: "等待 data-mmd-state=ready 超时（未找到渲染状态）" };
      const g = await geom();
      const ok =
        g.state === "ready" &&
        g.hasSvg &&
        /\bflowchart\b/.test(g.svgClass || "") &&
        g.rawHidden === true &&
        g.rawText.indexOf("-->") >= 0 &&
        g.errors === false &&
        g.pageOverflowX <= 1;
      return { ok, detail: `state=${g.state} hasSvg=${g.hasSvg} cls=${g.cls} rawHidden=${g.rawHidden} overflowX=${g.pageOverflowX}` };
    });

    await runCase(`A/${d.hash} 节点/连线/箭头/文字完整`, async () => {
      const g = await geom();
      const missing = (d.must || []).filter((t) => !g.nodeTexts.some((x) => x.indexOf(t) >= 0));
      const btnActs = (g.buttons || []).map((b) => b.act).sort().join(",");
      const ok =
        g.nodes.length === d.nodes &&
        missing.length === 0 &&
        g.edgePaths >= d.nodes - 1 &&
        g.arrows >= 1 &&
        btnActs.indexOf("zoomin") >= 0 &&
        btnActs.indexOf("zoomout") >= 0 &&
        btnActs.indexOf("fit") >= 0 &&
        btnActs.indexOf("source") >= 0 &&
        /^\d+%$/.test(g.zoomText || "");
      return { ok, detail: `nodes=${g.nodes.length}/${d.nodes} missing=${JSON.stringify(missing)} edges=${g.edgePaths} arrows=${g.arrows} btns=${btnActs} zoom=${g.zoomText}` };
    });

    await runCase(`A/${d.hash} 默认适应：不截断/不溢出/节点不重叠/标签不越界`, async () => {
      const g = await geom();
      if (!g.hasSvg || !g.vpR || !g.svgR) return { ok: false, detail: "缺少 svg/viewport" };
      const fits =
        g.svgR.x >= g.vpR.x - 2 &&
        g.svgR.right <= g.vpR.right + 2 &&
        g.svgR.y >= g.vpR.y - 2 &&
        g.svgR.bottom <= g.vpR.bottom + 2 &&
        g.cardR.right <= 1441;
      return {
        ok: fits && g.overlaps.length === 0 && g.outOfSvg.length === 0 && g.labelsInside.length === 0 && g.pageOverflowX <= 1,
        detail: JSON.stringify({ fits, vp: g.vpR, svg: g.svgR, overlaps: g.overlaps.slice(0, 3), out: g.outOfSvg.slice(0, 4), labels: g.labelsInside.slice(0, 3), overflowX: g.pageOverflowX }),
      };
    });
  }
}

/* ── B. 交互、主题与响应式 ── */
async function testInteraction() {
  await viewport(1440, 900);
  await runCase("B/回到 doc004 并等待渲染", async () => {
    if (target === "single") await gotoHash("#/dev/d-arch/doc004", "三进程与契约通道");
    else await gotoHash("#/dev/d-arch/doc004", "三进程与契约通道");
    const ok = await waitMmdSettled(8000);
    return { ok, detail: ok ? "" : "渲染超时" };
  });

  await runCase("B/缩放立即响应，连续操作替换过渡，低动效即时生效", async () => {
    const changes = await evaluate(`(() => {
      const fig = document.querySelector('.d-mermaid');
      const stage = fig.querySelector('.mmd-stage');
      const read = () => [stage.style.transform, stage.getAnimations().length];
      const sample = [read()];
      for (const action of ['zoomin','zoomin','fit']) {
        fig.querySelector('[data-mmd-act="'+action+'"]').click();
        sample.push(read());
      }
      return sample;
    })()`);
    await send("Emulation.setEmulatedMedia", { features:[{name:"prefers-reduced-motion",value:"reduce"}] });
    let immediate;
    try {
      immediate = await evaluate(`(async()=>{
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        const fig = document.querySelector('.d-mermaid'), stage = fig.querySelector('.mmd-stage');
        if (stage.getAnimations().length) return false;
        fig.querySelector('[data-mmd-act="zoomin"]').click();
        fig.querySelector('[data-mmd-act="fit"]').click();
        return !stage.getAnimations().length;
      })()`);
    } finally {
      await send("Emulation.setEmulatedMedia", { features:[{name:"prefers-reduced-motion",value:"no-preference"}] });
    }
    const ok = immediate && changes[0][0] === changes[3][0] &&
      changes.slice(1).every(([transform,n],i)=>n===1 && transform!==changes[i][0]);
    return { ok, detail: JSON.stringify({changes,immediate}) };
  });

  await runCase("B/放大/缩小/适应按钮与百分比", async () => {
    const s0 = await stageState();
    if (!s0 || s0.missing) return { ok: false, detail: "缺少 stage/viewport" };
    await clickButton("zoomin");
    await sleep(80);
    const s1 = await stageState();
    const z1 = parseInt(s1.zoom, 10);
    const s0z = parseInt(s0.zoom, 10);
    let ok = s1.scale > s0.scale * 1.1 && z1 > s0z;

    // 连点直到上限，验证 clamp ≤ 400%
    for (let i = 0; i < 18; i++) await clickButton("zoomin");
    await sleep(80);
    const smax = await stageState();
    ok = ok && smax.scale <= 4.02 && parseInt(smax.zoom, 10) <= 402;

    await clickButton("fit");
    await sleep(80);
    const sf = await stageState();
    ok = ok && Math.abs(sf.scale - s0.scale) <= 0.03 && sf.zoom === s0.zoom;

    for (let i = 0; i < 24; i++) await clickButton("zoomout");
    await sleep(80);
    const smin = await stageState();
    ok = ok && smin.scale >= 0.18 && smin.scale <= s0.scale + 0.02;

    await clickButton("fit");
    await sleep(80);
    const sback = await stageState();
    ok = ok && Math.abs(sback.scale - s0.scale) <= 0.03;
    return { ok, detail: JSON.stringify({ s0, s1, smax, sf, smin, sback }) };
  });

  await runCase("B/拖动平移与边界约束", async () => {
    // 放大到内容超出视口，确保可平移
    for (let i = 0; i < 6; i++) await clickButton("zoomin");
    await sleep(100);
    const before = await stageState();
    const vp = before.vp;
    const cx = Math.round(vp[0] + vp[2] / 2);
    const cy = Math.round(vp[1] + vp[3] / 2);
    // 选择一个不被边界立刻卡死的拖动方向：向右下或左上
    const dirX = before.tx > -8 ? -1 : 1;
    const dirY = before.ty > -8 ? -1 : 1;
    const dx = 70 * dirX;
    const dy = 40 * dirY;
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx + Math.round(dx / 2), y: cy + Math.round(dy / 2), button: "left", buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx + dx, y: cy + dy, button: "left", buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx + dx, y: cy + dy, button: "left", buttons: 0, clickCount: 1 });
    await sleep(100);
    const after = await stageState();
    const moved = Math.abs(after.tx - before.tx) > 8 || Math.abs(after.ty - before.ty) > 8;
    // 继续向同方向大幅拖动，验证不会拖出边界（图仍覆盖视口，不出现大片空白）
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x: cx, y: cy, button: "left", buttons: 1, clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: cx + 3000 * dirX, y: cy + 3000 * dirY, button: "left", buttons: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: cx + 3000 * dirX, y: cy + 3000 * dirY, button: "left", buttons: 0, clickCount: 1 });
    await sleep(80);
    const edge = await evaluate(`(() => {
      const fig = document.querySelector('.d-mermaid');
      const vp = fig.querySelector('.mmd-viewport').getBoundingClientRect();
      const svg = fig.querySelector('svg.flowchart').getBoundingClientRect();
      return { svg: [svg.left, svg.right, svg.top, svg.bottom].map((v) => +v.toFixed(1)), vp: [vp.left, vp.right, vp.top, vp.bottom].map((v) => +v.toFixed(1)) };
    })()`);
    const noGap =
      edge.svg[0] <= edge.vp[0] + 1.5 && edge.svg[1] >= edge.vp[1] - 1.5
        ? true
        : edge.svg[0] <= edge.vp[0] + 1.5 || edge.svg[1] >= edge.vp[1] - 1.5;
    // 被放大后的图宽于视口：左右边界应至少有一个贴近视口边界，且不能完全拖离视口
    const stillVisible = edge.svg[1] > edge.vp[0] + 10 && edge.svg[0] < edge.vp[1] - 10 && edge.svg[3] > edge.vp[2] + 10 && edge.svg[2] < edge.vp[3] - 10;
    await clickButton("fit");
    await sleep(80);
    return { ok: moved && noGap && stillVisible, detail: JSON.stringify({ before, after, edge, moved, noGap, stillVisible }) };
  });

  await runCase("B/Ctrl+滚轮缩放与普通滚轮放行", async () => {
    const s0 = await stageState();
    const vp = s0.vp;
    const cx = Math.round(vp[0] + vp[2] / 2);
    const cy = Math.round(vp[1] + vp[3] / 2);
    await evaluate(`window.__wheelLog = []; document.addEventListener('wheel', function(e){ window.__wheelLog.push({ ctrl: e.ctrlKey, prevented: e.defaultPrevented }); }); true`);
    await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: cx, y: cy, deltaX: 0, deltaY: -120, modifiers: 2 });
    await sleep(120);
    const s1 = await stageState();
    await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: cx, y: cy, deltaX: 0, deltaY: 160, modifiers: 0 });
    await sleep(120);
    const s2 = await stageState();
    const log = await evaluate(`window.__wheelLog || []`);
    const ctrlLog = log.find((x) => x.ctrl);
    const plainLog = log.find((x) => !x.ctrl);
    const ok = s1.scale > s0.scale * 1.02 && ctrlLog && ctrlLog.prevented === true && Math.abs(s2.scale - s1.scale) < 0.02 && plainLog && plainLog.prevented === false;
    await clickButton("fit");
    await sleep(80);
    return { ok, detail: JSON.stringify({ s0, s1, s2, ctrlLog, plainLog }) };
  });

  await runCase("B/键盘缩放与平移", async () => {
    await evaluate(`(() => { const vp = document.querySelector('.d-mermaid .mmd-viewport'); vp.focus(); return true; })()`);
    const s0 = await stageState();
    const fire = (key) => evaluate(`(() => { const vp = document.querySelector('.d-mermaid .mmd-viewport'); const ev = new KeyboardEvent('keydown', { key: ${JSON.stringify("KEY")}, bubbles: true, cancelable: true }); vp.dispatchEvent(ev); return ev.defaultPrevented; })()`.replace('"KEY"', JSON.stringify(key)));
    await fire("+");
    await sleep(70);
    const s1 = await stageState();
    // 连续放大以允许方向键平移
    await fire("+"); await fire("+"); await fire("+"); await fire("+");
    await sleep(70);
    const s2 = await stageState();
    await fire("ArrowRight");
    await sleep(60);
    const s3 = await stageState();
    await fire("-");
    await sleep(60);
    const s4 = await stageState();
    await fire("0");
    await sleep(80);
    const s5 = await stageState();
    const ok = s1.scale > s0.scale * 1.05 && s2.scale > s1.scale && s3.tx !== s2.tx && s4.scale < s3.scale && Math.abs(s5.scale - s0.scale) <= 0.03;
    return { ok, detail: JSON.stringify({ s0, s1, s2, s3, s4, s5 }) };
  });

  await runCase("B/查看源码展开/收起且原文逐字一致", async () => {
    const before = await geom();
    const clicked = await clickButton("source");
    await sleep(60);
    const g = await geom();
    const exp1 = await evaluate(`(() => { const b = document.querySelector('.d-mermaid button[data-mmd-act="source"]'); return b ? b.getAttribute('aria-expanded') : null; })()`);
    const openOk = clicked && g.rawVisible === true && exp1 === "true" && g.rawText === before.rawText && g.rawText.indexOf("graph LR") >= 0;
    const clicked2 = await clickButton("source");
    await sleep(60);
    const g2 = await geom();
    const exp2 = await evaluate(`(() => { const b = document.querySelector('.d-mermaid button[data-mmd-act="source"]'); return b ? b.getAttribute('aria-expanded') : null; })()`);
    return { ok: openOk && clicked2 && g2.rawHidden === true && exp2 === "false", detail: JSON.stringify({ openOk, exp1, exp2, rawLen: before.rawText.length }) };
  });

  await runCase("B/明暗主题重渲染并保持适应态", async () => {
    await clickButton("fit");
    await sleep(80);
    const light = await evaluate(`(() => { const f = document.querySelector('.d-mermaid'); const n = f.querySelector('svg.flowchart g.node rect, svg.flowchart g.node polygon'); return { fill: n ? getComputedStyle(n).fill : '', state: f.dataset.mmdState, errors: !!f.querySelector('.mmd-error') }; })()`);
    await evaluate(`document.documentElement.setAttribute('data-theme','dark'); true`);
    const changed = await waitFor(`(() => { const f = document.querySelector('.d-mermaid'); if (!f || f.dataset.mmdState !== 'ready') return false; const n = f.querySelector('svg.flowchart g.node rect, svg.flowchart g.node polygon'); return !!n && getComputedStyle(n).fill !== ${JSON.stringify(light.fill)}; })()`, 7000);
    const dark = await geom();
    const darkFill = await evaluate(`(() => { const n = document.querySelector('.d-mermaid svg.flowchart g.node rect, .d-mermaid svg.flowchart g.node polygon'); return n ? getComputedStyle(n).fill : ''; })()`);
    const darkOk = changed && dark.state === "ready" && dark.errors === false && dark.overlaps.length === 0 && dark.labelsInside.length === 0 && dark.svgR.right <= dark.vpR.right + 2;
    await evaluate(`document.documentElement.removeAttribute('data-theme'); true`);
    const back = await waitFor(`(() => { const f = document.querySelector('.d-mermaid'); if (!f || f.dataset.mmdState !== 'ready') return false; const n = f.querySelector('svg.flowchart g.node rect, svg.flowchart g.node polygon'); return !!n && getComputedStyle(n).fill === ${JSON.stringify(light.fill)}; })()`, 7000);
    const light2 = await geom();
    return {
      ok: light.state === "ready" && !light.errors && darkOk && back && light2.overlaps.length === 0,
      detail: JSON.stringify({ light, darkFill, changed, back, darkState: dark.state, overflow: dark.pageOverflowX }),
    };
  });

  await runCase("B/1440/768/390 容器自适应与移动端工具栏", async () => {
    const out = [];
    let ok = true;
    for (const w of [1440, 768, 390]) {
      await viewport(w, w === 390 ? 844 : 900);
      await sleep(320);
      const st = await evaluate(`(async () => {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const fig = document.querySelector('.d-mermaid');
        const vp = fig.querySelector('.mmd-viewport');
        const svg = fig.querySelector('svg.flowchart');
        const head = fig.querySelector('.mmd-head');
        const card = fig.getBoundingClientRect();
        const vr = vp.getBoundingClientRect(), sr = svg.getBoundingClientRect(), hr = head.getBoundingClientRect();
        const btns = [...fig.querySelectorAll('button[data-mmd-act]')].filter((b) => { const r = b.getBoundingClientRect(); const cs = getComputedStyle(b); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; }).map((b) => ({ act: b.dataset.mmdAct, h: +b.getBoundingClientRect().height.toFixed(1), r: b.getBoundingClientRect().right }));
        return {
          w: innerWidth, state: fig.dataset.mmdState,
          vp: [vr.left, vr.right, vr.top, vr.bottom].map((v) => +v.toFixed(1)),
          svg: [sr.left, sr.right, sr.top, sr.bottom].map((v) => +v.toFixed(1)),
          card: [card.left, card.right].map((v) => +v.toFixed(1)),
          head: [hr.left, hr.right].map((v) => +v.toFixed(1)),
          overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          btns,
          zoom: (fig.querySelector('.mmd-zoom') || {}).textContent
        };
      })()`);
      const fits = st.svg[0] >= st.vp[0] - 2 && st.svg[1] <= st.vp[1] + 2 && st.svg[2] >= st.vp[2] - 2 && st.svg[3] <= st.vp[3] + 2;
      const headIn = st.head[0] >= st.card[0] - 1 && st.head[1] <= st.card[1] + 1;
      const btnOk = ["zoomin", "zoomout", "fit", "source"].every((a) => st.btns.some((b) => b.act === a));
      const minH = w === 390 ? 32 : 26;
      const heightsOk = st.btns.every((b) => b.h >= minH && b.r <= st.card[1] + 1);
      const itemOk = st.state === "ready" && fits && headIn && btnOk && heightsOk && st.overflowX <= 1 && st.card[0] >= -1 && st.card[1] <= w + 1;
      ok = ok && itemOk;
      out.push({ w, fits, headIn, btnOk, heightsOk, itemOk, overflowX: st.overflowX, state: st.state, btns: st.btns, zoom: st.zoom, vp: st.vp, svg: st.svg, card: st.card, head: st.head });
    }
    // 390 下点击放大仍可用
    await clickButton("zoomin");
    await sleep(80);
    const sMobile = await stageState();
    ok = ok && sMobile && sMobile.scale > 0 && parseInt(sMobile.zoom, 10) > 0;
    await clickButton("fit");
    await viewport(1440, 900);
    await sleep(340);
    const sDesktop = await stageState();
    ok = ok && sDesktop && sDesktop.scale > 0;
    return { ok, detail: JSON.stringify(out) };
  });

  await runCase("B/路由往返清理旧实例并重新渲染", async () => {
    await evaluate(`location.hash = '#/'; true`);
    await waitFor(`(() => document.body.dataset.view === 'landing' && !!document.querySelector('.lp-hero, .lpx-hero') || document.body.dataset.view === 'landing')()`, 7000);
    await sleep(200);
    const gone = await evaluate(`document.querySelectorAll('.d-mermaid, .mmd-card').length`);
    await gotoHash("#/dev/d-arch/doc004", "三进程与契约通道");
    const settled = await waitMmdSettled(8000);
    const g = await geom();
    const bound = await evaluate(`document.querySelectorAll('#app .d-mermaid').length + ':' + document.querySelectorAll('#app .mmd-card').length`);
    return { ok: gone === 0 && settled && g.state === "ready" && g.hasSvg && g.overlaps.length === 0 && bound === "1:1", detail: JSON.stringify({ gone, settled, state: g.state, bound }) };
  });

  await runCase("B/控制台无未捕获异常", async () => {
    const errs = await evaluate(`(window.__pageErrors || []).slice()`);
    return { ok: errs.length === 0, detail: JSON.stringify(errs) };
  });
}

/* ── C. 边界、语法与失败回退 ── */
const HOST_SETUP_JS = `(() => {
  let host = document.getElementById('mmd-test-host');
  if (host) host.remove();
  host = document.createElement('div');
  host.id = 'mmd-test-host';
  host.style.cssText = 'width:min(760px, 94vw); margin:24px auto; padding:0; position:relative; z-index:1;';
  document.body.appendChild(host);
  window.__mkFigure = function(code, cap) {
    const fig = document.createElement('figure');
    fig.className = 'd-codebox d-mermaid';
    fig.innerHTML = '<figcaption>' + (cap || '📊 Mermaid 流程图') + '</figcaption><pre class="d-code"><code></code></pre>';
    fig.querySelector('code').textContent = code;
    return fig;
  };
  return true;
})()`;

async function synEnhance(codes) {
  return evaluate(`(async () => {
    const host = document.getElementById('mmd-test-host');
    host.innerHTML = '';
    const codes = ${JSON.stringify(codes)};
    codes.forEach((code, i) => host.appendChild(window.__mkFigure(code, '📊 测试图 ' + (i + 1))));
    if (typeof window.__mmdEnhance !== 'function') throw new Error('window.__mmdEnhance 未暴露');
    await window.__mmdEnhance(host);
    const rows = [...host.querySelectorAll('.d-mermaid')].map((f) => {
      const svg = f.querySelector('svg.flowchart');
      const pre = f.querySelector('pre.d-code');
      const err = f.querySelector('.mmd-error');
      return {
        state: f.dataset.mmdState || '',
        hasSvg: !!svg,
        nodes: svg ? svg.querySelectorAll('g.node').length : 0,
        rawVisible: (() => { if (!pre) return false; const r = pre.getBoundingClientRect(); const cs = getComputedStyle(pre); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; })(),
        rawText: pre ? pre.querySelector('code').textContent : '',
        errText: err ? (err.textContent || '').trim() : '',
        errRole: err ? err.getAttribute('role') : '',
        errCount: f.querySelectorAll('.mmd-error').length,
        sourceVisible: (() => { const b = f.querySelector('button[data-mmd-act="source"]'); if (!b) return false; const cs = getComputedStyle(b); return cs.display !== 'none' && cs.visibility !== 'hidden' && b.getBoundingClientRect().width > 0; })(),
        viewportVisible: (() => { const v = f.querySelector('.mmd-viewport'); if (!v) return false; const r = v.getBoundingClientRect(); const cs = getComputedStyle(v); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; })()
      };
    });
    return rows;
  })()`);
}

async function synGeom(figIndex) {
  return evaluate(`(() => {
    const host = document.getElementById('mmd-test-host');
    const fig = host.querySelectorAll('.d-mermaid')[${figIndex}];
    if (!fig) return { missing: true };
    const svg = fig.querySelector('svg.flowchart');
    const stage = fig.querySelector('.mmd-stage');
    const vp = fig.querySelector('.mmd-viewport');
    if (!svg || !vp) return { missing: true, state: fig.dataset.mmdState };
    const m = new DOMMatrixReadOnly(getComputedStyle(stage).transform || 'none');
    const scale = Math.hypot(m.a, m.b);
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: +r.x.toFixed(1), y: +r.y.toFixed(1), right: +r.right.toFixed(1), bottom: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; };
    const nodes = [...svg.querySelectorAll('g.node')];
    const bboxes = nodes.map((n) => { const bb = n.getBBox(); const r = n.getBoundingClientRect(); return { id: n.id, bw: +bb.width.toFixed(1), bh: +bb.height.toFixed(1), r: rect(n), txt: (n.textContent || '').trim() }; });
    const overlaps = [];
    for (let i = 0; i < bboxes.length; i++) for (let j = i + 1; j < bboxes.length; j++) {
      const a = bboxes[i].r, b = bboxes[j].r;
      const ox = Math.min(a.right, b.right) - Math.max(a.x, b.x);
      const oy = Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y);
      if (ox > 1.5 && oy > 1.5) overlaps.push([bboxes[i].id, bboxes[j].id, +ox.toFixed(1), +oy.toFixed(1)]);
    }
    const labelBad = [];
    for (const n of nodes) {
      const nr = n.getBoundingClientRect();
      for (const p of n.querySelectorAll('.nodeLabel p, .nodeLabel')) {
        const lr = p.getBoundingClientRect();
        if (lr.width < 1 || lr.height < 1) continue;
        if (lr.left < nr.left - 3 || lr.right > nr.right + 3 || lr.top < nr.top - 3 || lr.bottom > nr.bottom + 3) {
          labelBad.push({ node: (n.textContent || '').slice(0, 20), p: [lr.left, lr.top, lr.right, lr.bottom].map((v) => Math.round(v)), n: [nr.left, nr.top, nr.right, nr.bottom].map((v) => Math.round(v)) });
          break;
        }
      }
    }
    const vpR = rect(vp), svgR = rect(svg);
    const edgeLabels = [...svg.querySelectorAll('g.edgeLabel')].map((e) => { const bb = e.getBBox(); return { bw: +bb.width.toFixed(1), bh: +bb.height.toFixed(1), txt: (e.textContent || '').trim() }; });
    const pOverflow = [];
    for (const p of svg.querySelectorAll('.nodeLabel p, .edgeLabel p')) {
      if (p.clientWidth > 0 && p.scrollWidth > p.clientWidth + 2) pOverflow.push({ txt: (p.textContent || '').slice(0, 24), sw: p.scrollWidth, cw: p.clientWidth });
    }
    const vb = svg.viewBox && svg.viewBox.baseVal ? { w: +svg.viewBox.baseVal.width.toFixed(1), h: +svg.viewBox.baseVal.height.toFixed(1) } : null;
    return {
      state: fig.dataset.mmdState, scale: +scale.toFixed(4), vpR, svgR, bboxes, overlaps, labelBad, edgeLabels, pOverflow, vb,
      fits: svgR.x >= vpR.x - 2 && svgR.right <= vpR.right + 2 && svgR.y >= vpR.y - 2 && svgR.bottom <= vpR.bottom + 2,
      outOfSvg: nodes.filter((n) => { const r = n.getBoundingClientRect(); return r.left < svgR.x - 2 || r.right > svgR.right + 2 || r.top < svgR.y - 2 || r.bottom > svgR.bottom + 2; }).map((n) => n.id),
      zoom: (fig.querySelector('.mmd-zoom') || {}).textContent || '',
      allText: (svg.textContent || '').replace(/\s+/g, ' ')
    };
  })()`);
}

async function testBoundary() {
  await runCase("C/注入宿主容器", async () => {
    const ok = await evaluate(HOST_SETUP_JS);
    return { ok: !!ok, detail: "" };
  });

  await runCase("C/常见 flowchart 语法矩阵（形状/连线/子图/classDef）", async () => {
    const code = `flowchart LR
  A[矩形节点] --> B(圆角节点)
  B -.-> C{判断条件}
  C ==> D[(数据库)]
  D -->|标签边| E((圆形))
  E --- F[[子程序]]
  F --> G[/平行四边形/]
  subgraph SG[子图分组]
    G --> H["带引号与 contract:call 文本"]
  end
  classDef accent fill:#ede7ff,stroke:#7c4dff,stroke-width:2px,color:#2b2140;
  class A,H accent
  linkStyle default stroke:#8b7bc0,stroke-width:2px;`;
    const rows = await synEnhance([code]);
    const row = rows[0];
    const g = await synGeom(0);
    const texts = (g.bboxes ? g.bboxes.map((b) => b.txt).join("|") : "") + '|' + (g.allText || '');
    const must = ["矩形节点", "圆角节点", "判断条件", "数据库", "圆形", "子程序", "平行四边形", "子图分组", "contract:call"];
    const missing = must.filter((t) => texts.indexOf(t) < 0);
    const ok = row.state === "ready" && row.hasSvg && row.nodes >= 8 && row.rawVisible === false && g && g.fits && g.overlaps.length === 0 && g.labelBad.length === 0 && g.outOfSvg.length === 0 && g.pOverflow.length === 0 && missing.length === 0;
    return { ok, detail: JSON.stringify({ state: row.state, nodes: row.nodes, missing, overlaps: g && g.overlaps, labelBad: g && g.labelBad, fits: g && g.fits, outOfSvg: g && g.outOfSvg, pOverflow: g && g.pOverflow }) };
  });

  await runCase("C/长文本与长无空格 token 自动换行且不越界", async () => {
    const code = `graph TB
  A[这是一段非常长的中文节点说明用于验证自动换行是否生效以及节点宽度是否受到合理约束] -->|这是一条很长的连接线标签用于验证边标签换行与背景框不会溢出| B["contract:call_with_a_very_long_unbroken_token_abcdefghijklmnopqrstuvwxyz_0123456789"]
  B --> C[短]`;
    const rows = await synEnhance([code]);
    const row = rows[0];
    const g = await synGeom(0);
    const longNode = g.bboxes ? g.bboxes.find((b) => b.txt.indexOf("这是一段非常长") >= 0) : null;
    const tokenNode = g.bboxes ? g.bboxes.find((b) => b.txt.indexOf("contract:call_with") >= 0) : null;
    const maxNodeW = g.bboxes ? Math.max(...g.bboxes.map((b) => b.bw)) : 0;
    const maxEdgeW = g.edgeLabels ? Math.max(0, ...g.edgeLabels.map((e) => e.bw)) : 0;
    const ok = row.state === "ready" && row.hasSvg && row.nodes >= 3 && longNode && tokenNode && longNode.bh >= 90 && tokenNode.bh >= 90 && maxNodeW <= 320 && maxEdgeW <= 330 && g.fits && g.overlaps.length === 0 && g.labelBad.length === 0 && g.pOverflow.length === 0;
    return { ok, detail: JSON.stringify({ state: row.state, longNode, tokenNode, maxNodeW, maxEdgeW, fits: g.fits, labelBad: g.labelBad, pOverflow: g.pOverflow, edgeLabels: g.edgeLabels }) };
  });

  await runCase("C/复杂布局（12 节点含分支回边与子图）：不重叠不溢出", async () => {
    const code = `flowchart TD
  A[开始] --> B{校验}
  B -->|通过| C[加载配置]
  B -->|失败| D[返回错误]
  C --> E[初始化数据库]
  C --> F[初始化插件]
  E --> G[扫描媒体目录]
  F --> G
  G --> H[生成缩略图]
  H --> I{结果检查}
  I -->|成功| J[写入索引]
  I -->|失败| K[记录重试]
  K --> G
  J --> L[启动界面]
  D --> L
  subgraph SG[后台任务]
    E
    F
    G
    H
    K
  end`;
    const rows = await synEnhance([code]);
    const row = rows[0];
    const g = await synGeom(0);
    const ok = row.state === "ready" && row.hasSvg && row.nodes >= 12 && g.fits && g.overlaps.length === 0 && g.outOfSvg.length === 0 && g.labelBad.length === 0 && g.pOverflow.length === 0;
    return { ok, detail: JSON.stringify({ state: row.state, nodes: row.nodes, fits: g.fits, overlaps: g.overlaps.slice(0, 4), outOfSvg: g.outOfSvg.slice(0, 4), labelBad: g.labelBad.slice(0, 2), pOverflow: g.pOverflow.slice(0, 2), vb: g.vb, vp: g.vpR, svg: g.svgR }) };
  });

  await runCase("C/失败回退：非法语法明确提示并逐字保留源码、无 body 污染", async () => {
    const bad = "graph LR\n  A[开始 --> B{";
    const bodyBefore = await evaluate(`document.body.children.length`);
    const svgBefore = await evaluate(`document.querySelectorAll('body > svg').length`);
    const dbgBefore = await evaluate(`(window.__pageErrors || []).length`);
    const rows = await synEnhance([bad]);
    const row = rows[0];
    const bodyAfter = await evaluate(`document.body.children.length`);
    const svgAfter = await evaluate(`document.querySelectorAll('body > svg').length`);
    const dbgAfter = await evaluate(`(window.__pageErrors || []).length`);
    const errText = row.errText || "";
    const ok = row.state === "error" && row.hasSvg === false && row.rawVisible === true && row.rawText === bad && row.errRole === "alert" && row.errCount === 1 && errText.length >= 8 && /失败|失败|无法|error/i.test(errText) && row.sourceVisible === false && row.viewportVisible === false && bodyAfter === bodyBefore && svgAfter === svgBefore && dbgAfter === dbgBefore;
    return { ok, detail: JSON.stringify({ row, bodyBefore, bodyAfter, svgBefore, svgAfter, dbgBefore, dbgAfter }) };
  });

  await runCase("C/空内容与超长内容回退保留原文", async () => {
    const empty = "   \n\t  ";
    const huge = "graph LR\n  A[开始] --> B[结束]\n" + "  %% " + "x".repeat(50020);
    const rows = await synEnhance([empty, huge]);
    const ok0 = rows[0].state === "error" && rows[0].rawText === empty && rows[0].rawVisible === true && rows[0].errText.length > 0 && rows[0].hasSvg === false;
    const ok1 = rows[1].state === "error" && rows[1].rawText === huge && rows[1].rawVisible === true && rows[1].errCount === 1 && rows[1].hasSvg === false;
    return { ok: ok0 && ok1, detail: JSON.stringify({ e: { state: rows[0].state, rawLen: rows[0].rawText.length, err: rows[0].errText.slice(0, 80) }, h: { state: rows[1].state, rawLen: rows[1].rawText.length, err: rows[1].errText.slice(0, 80) } }) };
  });

  await runCase("C/故障隔离与幂等：同宿主合法图正常、重复增强不叠加错误条", async () => {
    const good = "graph LR\n  X[正常节点] --> Y[另一个节点]";
    const bad = "graph LR\n  A[坏 --> B{";
    const rows = await synEnhance([good, bad]);
    const goodOk = rows[0].state === "ready" && rows[0].hasSvg && rows[0].nodes === 2 && rows[0].rawVisible === false;
    const badOk = rows[1].state === "error" && rows[1].errCount === 1 && rows[1].rawVisible === true && rows[1].rawText === bad;
    // 再次增强同一宿主：不应重复绑定/生成重复错误条
    const again = await evaluate(`(async () => {
      const host = document.getElementById('mmd-test-host');
      await window.__mmdEnhance(host);
      const figs = [...host.querySelectorAll('.d-mermaid')];
      return figs.map((f) => ({ state: f.dataset.mmdState, errCount: f.querySelectorAll('.mmd-error').length, svgCount: f.querySelectorAll('svg.flowchart').length, headCount: f.querySelectorAll('.mmd-head').length }));
    })()`);
    const idem = again.length === 2 && again[0].state === "ready" && again[0].svgCount === 1 && again[0].headCount === 1 && again[1].state === "error" && again[1].errCount === 1 && again[1].svgCount === 0 && again[1].headCount === 1;
    return { ok: goodOk && badOk && idem, detail: JSON.stringify({ goodOK: goodOk, badOk, again }) };
  });

  await runCase("C2/失败后主题切换仍保留错误提示与源码", async () => {
    const rows = await evaluate(`(async () => {
      const host = document.getElementById('mmd-test-host');
      host.innerHTML = '';
      host.appendChild(window.__mkFigure('graph LR\\n  A[坏 --> B{', '失败图'));
      await window.__mmdEnhance(host);
      document.documentElement.setAttribute('data-theme', 'dark');
      await new Promise((r) => setTimeout(r, 500));
      const f = host.querySelector('.d-mermaid');
      const out = { state: f.dataset.mmdState, errCount: f.querySelectorAll('.mmd-error').length, rawVisible: (() => { const p = f.querySelector('pre.d-code'); const r = p.getBoundingClientRect(); return r.height > 0 && getComputedStyle(p).display !== 'none'; })(), hasSvg: !!f.querySelector('svg.flowchart') };
      document.documentElement.removeAttribute('data-theme');
      await new Promise((r) => setTimeout(r, 200));
      return out;
    })()`);
    return { ok: rows.state === "error" && rows.errCount === 1 && rows.rawVisible && !rows.hasSvg, detail: JSON.stringify(rows) };
  });
}

/* ── 主流程 ── */
async function main() {
  console.log(`R68 Mermaid 渲染回归 · 目标 ${target} · Chrome ${CHROME}`);
  await launch();
  try {
    await viewport(1440, 900);
    await testNormal();
    const errs0 = await evaluate(`(window.__pageErrors || []).slice()`);
    if (errs0.length) record("A/正常路径控制台无未捕获异常", false, JSON.stringify(errs0));
    await testInteraction();
    await testBoundary();
    await runCase("C/全流程结束控制台无未捕获异常", async () => {
      const errs = await evaluate(`(window.__pageErrors || []).slice()`);
      return { ok: errs.length === 0, detail: JSON.stringify(errs) };
    });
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
    for (const f of failed.slice(0, 40)) console.log("  -", f.name, "→", f.detail);
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
