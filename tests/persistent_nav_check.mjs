#!/usr/bin/env node
/**
 * R67 全站常驻顶部任务栏回归测试（零 npm 依赖 · 直接驱动本机 Chromium/Chrome CDP）
 *
 * 覆盖场景：
 *   A. 正常路径：所有主要路由在 1440/768/390 视口下 #lp-nav 可见、52px 高、顶部 0、
 *      结构/文本/控件几何与主页基线一致、无横向溢出、无第二套可见顶栏。
 *   B. 交互与切换：点击导航、hash 跳转、浏览器前进/后退期间逐帧采样，任务栏不消失、
 *      不重复渲染、不闪烁、不跳动；主题/外观/语言/配色/进入/关于交互可用。
 *   C. 边界/直达/兼容：直接访问子页首帧即显示；移动端抽屉与语言浮动按钮；深色主题。
 *   E. R73 图库、解码、插件和外观演示，版本与下载、移动菜单、语言切换和键盘访问。
 *
 * 用法：
 *   node tests/persistent_nav_check.mjs [--target site|single] [--tour-only]
 *   CHROME=/path/to/chrome node tests/persistent_nav_check.mjs
 */

import { argv, target, BASE_URL, CHROME, sleep, launch, closeBrowser, send, evaluate, viewport, goto, waitRoute } from "./browser_session.mjs";

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : "  → " + detail}`);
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
  record("C2/#/faq 渲染 42 条问答、8 组目录与依据链接且页脚可达",
    info.view === "landing" && info.items === 42 && info.toc === 8 && info.src >= 42 && info.foot && /常见问题/.test(info.title) && info.errors.length === 0,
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
    mobile.overflow <= 1 && mobile.items === 42 && mobile.errors.length === 0,
    JSON.stringify(mobile));
  const openState = await evaluate(`(() => {
    const items = [...document.querySelectorAll('details.pg-faq-item')];
    if (items.length !== 42 || items.filter(item => item.open).length !== 1) return false;
    return items.every(item => {
      const summary = item.querySelector('summary');
      if (!item.open) summary.click();
      const result = item.open && item.querySelector('.pg-faq-src a').getBoundingClientRect().width > 0 &&
        item.scrollWidth <= item.clientWidth + 1;
      summary.click();
      return result && !item.open;
    });
  })()`);
  record("C2/42 条问答均可展开和收起，展开后依据链接可见", openState === true, String(openState));
  await goto("#/faq@faq-q-share-qr-history");
  await sleep(360);
  const direct = await evaluate(`(() => {
    const item = document.querySelector("#faq-q-share-qr-history");
    const y = item.getBoundingClientRect().top;
    return { open: item.open, y, related: item.closest(".pg-faq-group").querySelector("header a").hash };
  })()`);
  record("C2/问答直达时显示答案并可返回参数演示", direct.open && direct.y >= 50 && direct.y <= 70 &&
    direct.related === "#/features@decoder", JSON.stringify(direct));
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

/* R73. 单文件 / 部署版共用同一组产品演示，测试不加载远端页面。 */
async function testProductTour() {
  const run = (fn, ...args) => evaluate(`(${fn})(...${JSON.stringify(args)})`);
  const press = async (key) => {
    const keyCode = { Tab: 9, Enter: 13, Escape: 27, End: 35, ArrowRight: 39, ArrowDown: 40 }[key];
    for (const type of ["keyDown", "keyUp"]) {
      await send("Input.dispatchKeyEvent", { type, key, code: key, windowsVirtualKeyCode: keyCode });
    }
    await sleep(80);
  };
  const check = async (name, fn, ...args) => {
    const result = await run(fn, ...args);
    record("E/" + name, result === true, JSON.stringify(result));
  };
  const url = "https://atomgit.com/gcw_UrA9sdDn/MeowStarMap/releases";
  const mirrors = ["pan.xunlei.com", "pan.baidu.com", "yun.139.com"];
  await viewport(1440);
  // 从新文档测试首次 Tab，避免沿用前一组单页跳转留下的键盘焦点。
  await send("Page.navigate", { url: "about:blank" });
  await goto("#/");
  await check("直接打开本地文件时不加载站外统计脚本", () =>
    ![...document.scripts].some(s => s.src && new URL(s.src).hostname === "hm.baidu.com"));
  if (target === "site") {
    await check("中文首页按需加载字体，不请求文档字库", async () => {
      await document.fonts.ready;
      // file:// 下 Resource Timing 不一定包含本地资源。用字形范围将 CSS 文件名对应到实际字库。
      const faces = [...document.fonts].filter(font => font.family === "Noto Sans SC");
      const rules = [...document.styleSheets].flatMap(sheet => [...sheet.cssRules])
        .filter(rule => rule instanceof CSSFontFaceRule);
      function fontStatus(name) {
        const rule = rules.find(r => r.style.getPropertyValue("src").includes(name + ".woff2"));
        const range = rule?.style.getPropertyValue("unicode-range");
        return faces.find(font => font.unicodeRange === range)?.status;
      }
      const home = fontStatus("noto-sans-sc"), docs = fontStatus("noto-sans-sc-docs");
      return (home === "loaded" && docs === "unloaded") || {home,docs};
    });
  }
  await press("Tab");
  await check("首个 Tab 显示跳过导航的入口", () => {
    const link = document.activeElement;
    const rect = link.getBoundingClientRect();
    return link.id === "skip-nav" && rect.top >= 0 && rect.bottom <= innerHeight;
  });
  if (await evaluate('document.activeElement.id === "skip-nav"')) await press("Enter");
  await check("跳过导航后焦点进入正文，路由不变", () =>
    document.activeElement.matches("#app main") && location.hash === "#/");
  await press("Tab");
  await check("正文第一个操作可用键盘访问", () => document.activeElement.matches(".tour-primary"));
  await check("首选 AtomGit、三条备用网盘与提取码", (url, mirrors) => {
    const primary = document.querySelector(".tour-primary");
    const links = [...document.querySelectorAll("#lp-dl-menu [role=menuitem]")];
    const backup = links.slice(1);
    return (primary.href === url && links[0].href === url && backup.length === 3 &&
      backup.every((a, i) => a.hostname === mirrors[i]) &&
      ["4jae", "y7t9"].every((code, i) => backup[i].href.includes(code) && backup[i].textContent.includes(code)))
      || links.map(a => a.href);
  }, url, mirrors);
  await check("十九张导览资源与十八张小图可解码，演示无外部图片请求", async () => {
    const srcs = Object.values(JSON.parse(document.getElementById("tour-assets").textContent));
    const sizes = await Promise.all(srcs.map(async src => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }));
    return (srcs.length === 37 && srcs.every(src => /^(data:image\/webp;base64,|assets\/tour\/)/.test(src)) &&
      sizes.every(([w, h]) => w > 0 && h > 0)) || sizes;
  });
  await run(() => document.querySelector(".tour-shot").click());
  await check("查看 3.0 客户端截图", () => !!document.querySelector(".tour-dialog[open] img") &&
    document.activeElement.matches(".tour-dialog button"));
  await press("Escape");
  // 原生 dialog 的 close 事件在后续帧触发，等待 DOM 清理完成后再移动焦点。
  for (let i = 0; i < 30 && await evaluate('!!document.querySelector(".tour-dialog")'); i++) await sleep(40);
  await check("Esc 关闭大图并归还焦点", () => !document.querySelector(".tour-dialog") &&
    document.activeElement.matches(".tour-shot"));
  await run(() => document.querySelector(".tour-jump").focus());
  await press("Tab");
  await check("Tab 从首屏移到图库后焦点立即可见", () => {
    const link = document.activeElement, {top,bottom} = link.getBoundingClientRect();
    return (link.matches("#gallery .tour-link:focus-visible") && top >= 52 && bottom <= innerHeight) ||
      {link:link.className, top, bottom};
  });
  await run(() => document.querySelector(".tour-jump").click());
  await waitRoute("#/@gallery");
  await sleep(420); // 等待路由缩放动画结束再量取位置
  await check("首页锚点定位到图库，四种视图保持相同样图", () => {
    const gallery = document.querySelector("#gallery");
    const y = gallery.getBoundingClientRect().top;
    const modes = ["list", "timeline", "grid", "waterfall"];
    return (y >= 50 && y < 65 && modes.every(view => {
      gallery.querySelector('[data-tour=view][data-value="' + view + '"]').click();
      return gallery.querySelectorAll(".mode-" + view + " .tour-tile").length === 4 &&
        gallery.querySelector("[aria-pressed=true][data-tour=view]").dataset.value === view;
    })) || { y, mode: gallery.querySelector(".tour-grid").className };
  });
  await press("ArrowRight");
  await check("方向键切换并保留焦点", () => document.activeElement.dataset.value === "grid" &&
    !!document.querySelector(".mode-grid"));
  await check("收藏、筛选、清空与取消筛选", () => {
    const grid = document.querySelector("#gallery");
    const click = selector => grid.querySelector(selector).click();
    const tiles = () => grid.querySelectorAll(".tour-tile").length;
    click("[data-tour=only]");
    const before = tiles();
    click("[data-tour=fav]");
    click("[data-tour=fav]");
    const empty = !!grid.querySelector(".tour-empty");
    click("[data-tour=only]");
    click("[data-tour=fav]");
    click("[data-tour=only]");
    const after = tiles();
    click("[data-tour=only]");
    return (empty && before === 2 && after === 1 && tiles() === 4) || { before, empty, after };
  });
  await check("原图显示六项参数，截图给出原因，切回可恢复", () => {
    const panel = document.querySelector("#decoder");
    const screen = () => panel.querySelector("[data-value=screen]").click();
    const hasParams = () => panel.querySelectorAll("dd").length === 6 &&
      ["16:20", "50 mm", "f/2.8", "2.5×", "35%"].every(v => panel.innerText.includes(v));
    if (!hasParams()) return panel.innerText;
    screen();
    if (panel.querySelector("dd") || !panel.querySelector(".tour-missing")) return panel.innerText;
    panel.querySelector("[data-value=original]").click();
    return hasParams();
  });
  await check("切换数据去向，诊断信息包含关闭变量", () => {
    const panel = document.querySelector("[data-widget=network]");
    const views = ["online", "local", "reports"].map(k => {
      panel.querySelector('[data-value="' + k + '"]').click();
      return panel.querySelector(".tour-flow").textContent;
    });
    return (new Set(views).size === 3 && views[2].includes("MSM_TELEMETRY_DISABLED=1")) || views;
  });

  await goto("#/features@plugins");
  await sleep(420);
  await check("功能总览直达插件章节", () => {
    const top = document.querySelector("#plugins").getBoundingClientRect().top;
    return (top >= 50 && top < 65 && document.querySelectorAll(".tour-index nav a").length === 8) || top;
  });
  await check("遍历 13 个市场条目，区分内置解码器和可选插件", () => {
    const plugins = JSON.parse(document.querySelector("#faq-data").textContent).site.marketPlugins;
    const panel = document.querySelector("[data-widget=plugins]");
    const errors = [];
    for (const p of plugins) {
      panel.querySelector('[data-tour=group][data-value="' + p.group + '"]').click();
      panel.querySelector('[data-tour=plugin][data-value="' + p.id + '"]').click();
      const out = panel.querySelector(".tour-plugin-copy");
      if (out.querySelector(".tour-id").textContent !== p.id ||
        !out.querySelector(".st-" + (p.bundled ? "stable" : "plugin")) ||
        !out.innerText.includes("v" + (p.bundled || p.version)) ||
        !panel.querySelector(".tour-output > *")) errors.push(p.id);
    }
    return (plugins.length === 13 && !errors.length) || errors;
  });
  await check("足迹地图、选取保留照片、拼图与九宫格", () => {
    const q = s => document.querySelector(".tour-market " + s);
    const pick = v => q('[data-value="' + v + '"]').click();
    pick("record");
    const place = q(".tour-map b").textContent;
    pick("dusk");
    if (place === q(".tour-map b").textContent) return "map";
    pick("organize");
    pick("right");
    if (!q("[data-value=right][aria-pressed=true]")) return "keep";
    pick("create");
    pick("nine");
    if (document.querySelectorAll(".print-nine img").length !== 9) return "nine";
    pick("pair");
    return document.querySelectorAll(".print-pair img").length === 2;
  });
  await check("插件权限分组覆盖 13 项，限额链接指向宿主能力文档", () => {
    const widget = document.querySelector("[data-widget=permissions]");
    const section = widget.closest("details");
    section.querySelector("summary").click();
    const scopes = ["media", "files", "network", "handlers", "identity"].flatMap(group => {
      widget.querySelector('[data-value="' + group + '"]').click();
      return [...widget.querySelectorAll(".tour-api code")].map(c => c.textContent);
    });
    const link = widget.querySelector("a.tour-link").hash;
    section.querySelector("summary").click();
    return (new Set(scopes).size === 13 && scopes.includes("identity") && scopes.includes("library.delete") &&
      scopes.includes("net.p2p") && link === "#/dev/d-host/doc012") || { scopes, link };
  });
  await check("画廊多选计数，退出多选后清空", () => {
    const g = document.querySelector("#gallery");
    const multi = () => g.querySelector("[data-tour=multi]").click();
    multi();
    for (const name of ["dusk", "bloom"]) g.querySelector('[data-tour=picked][data-value="' + name + '"]').click();
    const count = g.querySelectorAll(".picked").length;
    const status = g.querySelector("[role=status]").innerText;
    multi();
    return (count === 2 && status.includes("2") && !g.querySelector(".picked")) || { count, status };
  });
  await check("扫描、迁移、删除与移除来源分别显示独立流程", () => {
    for (const [k, values] of Object.entries({folder:["detect","custom","legacy"], file:["classify","rename","trash","hide"]})) {
      const panel = document.querySelector('[data-widget="' + k + '"]');
      const steps = values.map(v => {
        panel.querySelector('[data-value="' + v + '"]').click();
        return panel.querySelector(".tour-flow").innerText;
      });
      if (new Set(steps).size !== values.length) return steps;
    }
    return true;
  });
  await check("玻璃演示独立于站点主题，版本清单与上限一一对应", () => {
    const theme = document.documentElement.dataset.theme;
    const look = document.querySelector("#look");
    look.querySelector("[data-value=night]").click();
    look.querySelector("[data-value=soft]").click();
    const limits = [...document.querySelectorAll(".tour-limits>div")].map(row => row.textContent);
    return (theme === document.documentElement.dataset.theme && !!look.querySelector(".tone-night.glass-soft") &&
      document.querySelectorAll(".tour-versions li").length === 6 && !!document.querySelector(".tour-versions .st-dev") &&
      !!document.querySelector(".tour-versions .st-planned") && /3\.0\.0.*20 MB.*100 MB/.test(limits[0]) &&
      /3\.0\.1.*200 MB.*200 MB/.test(limits[1])) || limits;
  });
  await run(() => {
    document.querySelector("#gallery [data-tour=multi]").click();
    location.hash = "#/@gallery";
  });
  await waitRoute("#/@gallery");
  await check("从多选模式返回首页仍可直接收藏", () => !!document.querySelector("#gallery [data-tour=fav]") &&
    !document.querySelector("#gallery [data-tour=picked]"));
  await check("「关于」区保留社交入口与完整的中文按钮名称", () => {
    const panel = document.querySelector(".tour-about-panel");
    return panel.querySelectorAll(".about-soc-btn").length === 8 &&
      panel.querySelector("#about-qq-btn").getAttribute("aria-label") === "QQ 群列表" &&
      panel.querySelector("#about-wx-btn").getAttribute("aria-label") === "微信（点击查看二维码）";
  });
  await goto("#/download");
  await check("下载页优先 AtomGit 并保留备用网盘", (url, mirrors) => {
    const main = document.querySelector(".pg-card .tour-link");
    const backup = [...document.querySelectorAll(".pg-card .lp-dl-item")];
    return (main?.href === url && backup.length === 3 && backup.every((a, i) => a.hostname === mirrors[i])) ||
      { main: main?.href, backup: backup.map(a => a.hostname) };
  }, url, mirrors);

  await goto("#/");
  await viewport(390, 844);
  // Chromium 完成 resize 回调后才会将常驻任务栏换成紧凑布局。
  for (let i = 0; i < 30 && !await evaluate('document.getElementById("lp-nav").hasAttribute("data-compact")'); i++) await sleep(40);
  await check("手机菜单、日夜和外观按钮的点击区域至少 44px", () =>
    ["#lp-nav-toggle","#lp-nav .lp-themebtn","#lp-nav .look-btn"].every(selector => {
      const el = document.querySelector(selector);
      return el && el.offsetWidth >= 44 && el.offsetHeight >= 44;
    }));
  await check("移动菜单可见并完整显示五个导航入口", () => {
    const menu = document.querySelector("#lp-nav-toggle");
    menu.click();
    const items = [...document.querySelectorAll("#lp-nav-pages .lp-nav-link")];
    const expanded = menu.getAttribute("aria-expanded");
    return (expanded === "true" && items.length === 5 &&
      items.every(a => a.clientHeight >= 44 && a.scrollWidth <= a.clientWidth + 1)) ||
      { expanded, width: innerWidth, rows: items.map(a => [a.clientHeight, a.clientWidth, a.scrollWidth]) };
  });
  await press("Escape");
  await check("关闭移动菜单后可用键盘打开下载选项", () => {
    const closed = document.querySelector("#lp-nav-toggle").getAttribute("aria-expanded") === "false";
    document.querySelector("#lp-dl-btn").focus();
    return closed;
  });
  await press("ArrowDown");
  await check("下载菜单首项可用键盘聚焦", url => document.activeElement.href === url, url);
  await press("End");
  await check("End 定位移动云盘", () => document.activeElement.hostname === "yun.139.com");
  await press("Escape");
  await check("Esc 收起下载选项并归还焦点", () => document.activeElement.id === "lp-dl-btn" &&
    document.querySelector("#lp-dl-menu").hidden);

  for (const [width, height] of [[320,568],[390,844],[768,1024],[820,1180],[1024,768],[1280,800],[1440,900]]) {
    await viewport(width, height);
    const errors = [];
    for (const route of ["#/", "#/features"]) {
      await goto(route);
      const result = await run(() => {
        const root = document.documentElement;
        const cut = [...document.querySelectorAll(".tour-window,.tour-output,.tour-index nav,.tour-choice,.tour-tools,.lp-routes")]
          .filter(el => el.scrollWidth > el.clientWidth + 2 || el.scrollHeight > el.clientHeight + 2)
          .map(el => el.className);
        if (root.scrollWidth > root.clientWidth + 1) cut.push("document");
        return cut;
      });
      if (result.length) errors.push({ route, result });
    }
    record("E/" + width + "px 首页与功能页可操作区域无溢出", errors.length === 0, JSON.stringify(errors));
  }
  await send("Emulation.setEmulatedMedia", {features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  for (const [width, height, lang, anchor] of [[390,844,"zh","versions"],[820,1180,"ar","plugins"]]) {
    await viewport(width,height);
    const hash = "#/features@" + anchor;
    await send("Page.navigate", {url: BASE_URL + "?lang=" + lang + hash});
    await waitRoute(hash);
    await check(lang + " 减少动态效果时直达章节不偏移", async id => {
      await document.fonts.ready;
      const y = document.getElementById(id).getBoundingClientRect().top;
      return Math.abs(y - document.getElementById("lp-nav").offsetHeight) <= 2 || {y};
    }, anchor);
  }
  await send("Emulation.setEmulatedMedia", {features:[]});
  await viewport(320,568);
  await goto("#/");
  for (const lang of ["ar", "fr", "zh"]) {
    await run(lang => window.__i18n.set(lang, false), lang);
    for (let i = 0; i < 60 && await evaluate("document.documentElement.dataset.lang") !== lang; i++) await sleep(70);
    await check(lang + " 切换语言后「关于」与社交入口同步更新", () =>
      document.getElementById("about-qq-btn").getAttribute("aria-label") === window.T("about.qqList", "QQ 群列表") &&
      document.querySelector(".about-cap").textContent === window.T("about.cap", "社交账号"));
    await run(() => document.getElementById("lp-dl-btn").click());
    await sleep(660);
    await check(lang + " 切换语言后 320px 下载菜单可达且阅读方向正确", (lang, url) => {
      const m = document.querySelector("#lp-dl-menu"), r = m.getBoundingClientRect();
      const dir = getComputedStyle(document.querySelector(".tour-home")).direction;
      return (document.documentElement.dataset.lang === lang && dir === (lang === "ar" ? "rtl" : "ltr") &&
        !m.hidden && r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 51 && r.bottom <= innerHeight + 1 &&
        m.querySelector("a").href === url) || { dir, hidden:m.hidden, rect:r.toJSON() };
    }, lang, url);
    await press("Escape");
  }
  await viewport(1280, 800);
  await run(() => {
    document.documentElement.dataset.theme = "light";
    document.documentElement.dataset.look = "color";
  });
  for (const [palette, route, selectors] of [
    ["energy","#/faq",[".pg-faq-toc a", ".pg-faq-item h3", ".pg-faq-item p", ".pg-faq-src a"]],
    ["deep","#/download",[".pg-card p", ".pg-card .lp-dl-desc", ".pg-card .tour-link"]]
  ]) {
    await goto(route);
    await run(name => document.querySelector('[data-lp-theme="' + name + '"]').click(), palette);
    await sleep(680);
    await check(palette + " 配色的文字与深色面板保持足够对比", selectors => {
      const rgba = s => s.match(/[\d.]+/g).map(Number);
      const light = rgb => rgb.slice(0,3).reduce((sum,c,i) => {
        const v = c / 255;
        return sum + [0.2126,0.7152,0.0722][i] * (v <= 0.04045 ? v/12.92 : ((v+0.055)/1.055)**2.4);
      }, 0);
      const result = selectors.map(selector => {
        const el = document.querySelector(selector);
        const bg = rgba(getComputedStyle(el.closest(".pg-faq-toc a,.pg-faq-item,.pg-card")).backgroundColor);
        const fg = rgba(getComputedStyle(el).color);
        // 以蓝色舞台的最亮处作为半透明面板的底色。
        const alpha = bg[3] ?? 1;
        const surface = [29,110,182].map((v,i) => v * (1-alpha) + bg[i] * alpha);
        const ratio = (light(fg) + .05) / (light(surface) + .05);
        return { selector, ratio: +ratio.toFixed(2), fg, bg };
      });
      return result.every(r => r.ratio >= 4.5) || result;
    }, selectors);
  }
  await check("演示流程无运行时错误", () => !window.__pageErrors.length || window.__pageErrors);
}

/* ── 主流程 ── */
async function main() {
  console.log(`R67 常驻任务栏回归 · 目标 ${target} · Chrome ${CHROME}`);
  try {
    await launch();
    if (!argv.includes("--tour-only")) {
      await testRouteConsistency();
      await testSwitchTrace();
      await testDirectAccess();
      await testFaqRoute();
      await testInteractionsDesktop();
      await testMobile();
    }
    await testProductTour();
  } catch (e) {
    record("测试运行未抛异常", false, e && e.stack ? e.stack.split("\n").slice(0, 3).join(" | ") : String(e));
  } finally {
    await closeBrowser();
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
