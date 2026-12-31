#!/usr/bin/env node
/** R74 交互动效回归。node tests/motion_check.mjs --target site|single */
import { argv, BASE_URL, target, launch, closeBrowser, send, evaluate, viewport, goto, waitRoute, sleep } from "./browser_session.mjs";

let passed = 0, failed = 0;
const run = (fn, ...args) => evaluate(`(${fn})(...${JSON.stringify(args)})`);
async function check(name, fn, ...args) {
  let result;
  try { result = await run(fn, ...args); }
  catch (e) { result = e.message; }
  if (result === true) {
    passed++;
    console.log("PASS", name);
  } else {
    failed++;
    console.error("FAIL", name, JSON.stringify(result)?.slice(0, 480));
  }
}
async function reduce(on) {
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: on ? "reduce" : "no-preference" }] });
  await evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))");
}
async function press(code) {
  const [key, windowsVirtualKeyCode, text] = {
    Enter: ["Enter", 13, "\r"], Space: [" ", 32, " "], Escape: ["Escape", 27, ""],
  }[code];
  for (const type of ["keyDown", "keyUp"]) {
    await send("Input.dispatchKeyEvent", {type, key, code, windowsVirtualKeyCode, text:type==="keyDown"?text:""});
  }
}
async function tap(selector) {
  const point=await run(s=>{
    const r=document.querySelector(s).getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2,id:1};
  },selector);
  await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
  await sleep(85);
  await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await sleep(270);
}
async function swipe(selector, dx, dy=0, release="touchEnd", steps=5) {
  const {x,y}=await run((s,dir)=>{
    const r=document.querySelector(s).getBoundingClientRect();
    return {x:r.x+r.width*(dir>0 ? .33 : .7),y:r.y+r.height*.5};
  },selector,dx);
  const touch=(type,point)=>send("Input.dispatchTouchEvent",{type,touchPoints:point?[point]:[]});
  await touch("touchStart",{x,y,id:1});
  for(let i=1;i<=steps;i++) {
    await touch("touchMove",{x:x+dx*i/steps,y:y+dy*i/steps,id:1});
    await sleep(19);
  }
  await touch(release);
  await sleep(360);
}
async function waitFor(condition) {
  for (let i = 0; i < 120; i++) {
    if (await run(condition)) return;
    await sleep(60);
  }
  throw new Error("等待超时 " + condition);
}
async function routes() {
  await viewport(1440, 900);
  await goto("#/");
  await sleep(1050);
  await check("首屏停稳，默认无后台装饰循环", () => {
    const hero = document.querySelector(".tour-hero");
    const loops = document.getAnimations().filter(a => a.effect?.getTiming().iterations === Infinity && a.playState === "running");
    return (hero && !hero.getAnimations({subtree:true}).length && !loops.length && getComputedStyle(hero).opacity === "1") || loops.map(a=>a.animationName);
  });
  await check("跨页面没有整页缩放、重复动画或导航偏移", async () => {
    document.querySelector('#lp-nav [data-route="features"]').click();
    const frames = [], start = performance.now();
    do {
      await new Promise(requestAnimationFrame);
      const el = document.querySelector(".tour-full");
      if (!el) continue;
      const style = getComputedStyle(el);
      const matrix = new DOMMatrixReadOnly(style.transform === "none" ? undefined : style.transform);
      const nav = document.querySelector("#lp-nav").getBoundingClientRect();
      frames.push([matrix.a, el.getAnimations().length + (window.gsap?.getTweensOf(el, true).length || 0), nav.top, nav.height]);
    } while (performance.now() - start < 550 || (!frames.length && performance.now() - start < 3000));
    return (frames.length && frames.every(([scale, animations, y, height]) =>
      Math.abs(scale - 1) < .001 && animations < 2 && y === 0 && height === 52)) || frames;
  });
  await check("同页章节跳转保留节点、折叠状态，定位无二次入场", async () => {
    const gallery = document.querySelector("#gallery"), details = gallery.querySelector("details");
    details.open = true;
    const changed = new Promise(r=>addEventListener("hashchange",r,{once:true}));
    document.querySelector('.tour-index [href="#/features@gallery"]').click();
    await changed;
    await new Promise(requestAnimationFrame);
    return gallery.isConnected && details.open &&
      Math.abs(gallery.getBoundingClientRect().top - document.getElementById("lp-nav").offsetHeight) <= 2 &&
      getComputedStyle(gallery.closest("main")).opacity === "1";
  });
  await sleep(500);
}
async function gallery() {
  await check("切换四种布局时照片和工具栏复用，照片正在移动", async () => {
    const photo = document.querySelector("#gallery .tile-bloom img");
    const btn = document.querySelector('[data-tour="view"][data-value="grid"]');
    btn.click();
    const active = document.querySelector(".tour-grid").getAnimations({subtree:true});
    const moving = active.some(a=>a.effect.getKeyframes().some(k=>k.transform || k.translate));
    const retained = [photo.isConnected, btn.isConnected, moving];
    for (const mode of ["list","timeline","waterfall","grid","list","timeline"]) {
      document.querySelector('[data-tour="view"][data-value="'+mode+'"]').click();
      retained.push(document.querySelector(".tile-bloom img") === photo);
    }
    await new Promise(r=>setTimeout(r, 650));
    const stale = document.querySelector(".tour-grid").getAnimations({subtree:true}).length;
    return (retained.every(Boolean) && !stale && document.activeElement.dataset.value === "timeline" &&
      document.querySelectorAll(".mode-timeline .tour-tile").length === 4) || {retained,stale};
  });
  await check("快速收藏和取消筛选只保留最终结果，不遗留替身或焦点", async () => {
    const click = s => document.querySelector("#gallery "+s).click();
    click("[data-tour=only]");
    click(".tile-bloom [data-tour=fav]");
    const fallback = document.activeElement.dataset.tour === "only";
    click("[data-tour=only]");
    click(".tile-bloom [data-tour=fav]");
    for (let i=0;i<5;i++) click("[data-tour=multi]");
    click(".tile-dusk [data-tour=picked]");
    await new Promise(r=>setTimeout(r, 550));
    return fallback && document.querySelectorAll(".tour-tile").length === 4 &&
      document.querySelectorAll(".tour-tile.picked").length === 1 && !document.querySelector("[data-motion-copy]") &&
      document.activeElement.dataset.value === "dusk";
  });
  await check("参数切换只更新内容，按键和主图保持连接", ()=>{
    const box = document.querySelector(".tour-decode"), img = box.querySelector("img");
    const screen = box.querySelector('[data-value="screen"]');
    screen.click();
    return screen.isConnected && img.isConnected && !!box.querySelector(".tour-missing") && document.activeElement === screen;
  });
  await check("同一插件的地图选点不重置整幅预览", () => {
    const map = document.querySelector(".tour-map");
    const pin = map.querySelector('[data-value="prism"]');
    pin.click();
    return map.isConnected && pin.isConnected && pin.getAttribute("aria-pressed") === "true" && document.activeElement === pin;
  });
  await check("演示区切换无脚本错误", () => !window.__pageErrors.length || window.__pageErrors);
  await run(()=>document.querySelector('[data-tour=view][data-value=waterfall]').click());
  await viewport(820,880);
  await check("布局变换遇到断点切换，照片清除旧尺寸与临时裁切", async ()=>{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const grid=document.querySelector(".tour-grid");
    return !grid.querySelector(".tour-moving,[data-motion-copy]") &&
      [...grid.querySelectorAll("img")].every(img=>!img.style.getPropertyValue("--move-w")) &&
      document.documentElement.scrollWidth<=innerWidth+1;
  });
  await viewport(1440,900);
  await run(()=>document.querySelector('[data-tour=view][data-value=grid]').click());
  await reduce(true);
  await check("切换途中开启低动效，照片、选中底色与工具栏同步落位",()=>{
    const btn=document.querySelector('[data-tour=view][data-value=grid]');
    const ink=btn.querySelector(".tour-indicator").getBoundingClientRect(), r=btn.getBoundingClientRect();
    return btn.getAttribute("aria-pressed")==="true" && Math.abs(ink.x-r.x)<=1 && Math.abs(ink.width-r.width)<=2 &&
      !document.querySelector(".tour-moving,[data-motion-copy]") && !document.querySelector(".tour-gallery").getAnimations({subtree:true}).length;
  });
  await reduce(false);
}
async function panels() {
  await goto("#/");
  await sleep(500);
  await check("大图从来源打开，原生模态与焦点立即可用", () => {
    document.querySelector(".tour-shot").click();
    const d = document.querySelector("dialog[open]");
    return !!d && d.contains(document.activeElement) && !!d.getAnimations({subtree:true}).length;
  });
  await press("Escape");
  await waitFor(()=>!document.querySelector(".tour-dialog"));
  await check("Esc 退出大图后焦点归还，页面可继续滚动", () =>
    document.activeElement.matches(".tour-shot") && getComputedStyle(document.body).overflow !== "hidden");
  await check("QQ 与微信切换互斥，快速关闭且解除滚动锁",async()=>{
    const $=s=>document.querySelector(s);
    const qq=$("#about-qq-btn"),wx=$("#about-wx-btn"),panel=$("#about-wx");
    qq.click();
    const open=qq.getAttribute("aria-expanded")==="true" && !$("#about-qq-panel").hidden;
    wx.click();
    const dialog=!panel.hidden && panel.contains(document.activeElement) && $("#about-qq-panel").hidden;
    $("#about-wx-close").click();
    wx.click();
    document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
    await new Promise(r=>setTimeout(r,320));
    return open && dialog && panel.hidden && !document.documentElement.classList.contains("ab-lock") &&
      document.activeElement===wx && !$(".ios-ghost");
  });
  await check("通知限量、短时移除，保留无障碍播报区域",async()=>{
    for (let i=0;i<5;i++) window.__toast("item "+i,{duration:120});
    const toast=document.getElementById("toast");
    const ok=toast.children.length===3 && toast.firstElementChild.textContent==="item 2" && toast.getAttribute("aria-live")==="polite";
    await new Promise(r=>setTimeout(r,520));
    return ok && !toast.childElementCount && !toast.getAnimations({subtree:true}).length;
  });
  await check("多次切换主题只保留最新提示，视觉过渡不遮挡操作",async()=>{
    const btn=document.querySelector(".lp-themebtn");
    btn.click();btn.click();
    const layers=[...document.querySelectorAll(".appearance-fade")];
    const latest=document.querySelectorAll(".toast-item[data-notice=theme]").length===1;
    await Promise.allSettled(layers.flatMap(el=>el.getAnimations()).map(a=>a.finished));
    // finished 的微任务先于 finish 事件。再等一帧，核对监听器清理后的 DOM。
    await new Promise(requestAnimationFrame);
    const state={latest,layers:layers.length,removed:layers.every(el=>el.inert && !el.isConnected),
      remaining:document.querySelectorAll(".appearance-fade").length};
    return (latest && state.layers<=1 && state.removed && !state.remaining) || state;
  });
  await check("外观浮层快速关开无叠影，支持纵向滚动",async () => {
    const trigger = document.querySelector("#lp-nav .look-btn");
    for(let i=0;i<3;i++) { trigger.click(); await new Promise(requestAnimationFrame); }
    const m = document.querySelector("#look-menu");
    return !m.hidden && getComputedStyle(m).touchAction !== "none" && !document.querySelector(".ios-ghost");
  });
  await check("流光只在主动开启时运行",()=>{
    const toggle=document.querySelector(".look-fx");
    toggle.click();
    const flow=document.getElementById("r58-flow");
    return toggle.getAttribute("aria-checked")==="true" && flow.getAnimations({subtree:true}).some(a=>a.effect.getTiming().iterations===Infinity);
  });
  await reduce(true);
  await check("运行中打开减少动态效果立即清理动画",()=>{
    const panel = document.querySelector("#look-menu");
    return !panel.hidden && !panel.getAnimations().length && !document.querySelector(".ios-ghost,[data-gpu-motion]") &&
      getComputedStyle(panel).opacity === "1" && !document.getAnimations().some(a => a.playState === "running" && a.effect.getTiming().duration > 1);
  });
  await check("低动效下流光保持静态，关闭时不留图层",()=>{
    const toggle=document.querySelector(".look-fx"),flow=document.getElementById("r58-flow");
    const still=!flow.getAnimations({subtree:true}).length && getComputedStyle(flow).display!=="none";
    toggle.click();
    return still && getComputedStyle(flow).display==="none" && toggle.getAttribute("aria-checked")==="false";
  });
  await press("Escape");
  await check("减少动态效果时查看截图和关闭无需等待",()=>{
    document.querySelector(".tour-shot").click();
    const d = document.querySelector("dialog[open]");
    const resting = !d.getAnimations({subtree:true}).length;
    d.querySelector("button").click();
    return resting && !d.open;
  });
  await goto("#/features@gallery");
  await check("低动效模式切换布局立即落位",()=>{
    const b = document.querySelector('[data-tour=view][data-value=grid]');
    b.click();
    return !!document.querySelector(".mode-grid") && !document.querySelector("#gallery").getAnimations({subtree:true}).some(a=>a.effect.getTiming().duration>1);
  });
  await reduce(false);
  await check("偏好恢复后仅响应新交互，不重播首屏",()=>{
    document.querySelector('[data-tour=view][data-value=list]').click();
    return !!document.querySelector(".mode-list").getAnimations({subtree:true}).length &&
      !document.querySelector(".tour-full").getAnimations().length;
  });
}
async function reading() {
  await goto("#/faq");
  await sleep(600);
  const initial=await run(()=>{
    const d=document.querySelector(".pg-faq-item:not([open])");
    d.querySelector("summary").focus();
    return d.offsetHeight;
  });
  for(const code of ["Enter","Space"]) {
    await press(code);
    await sleep(320);
    await check("FAQ 原生键盘"+(code==="Enter"?"展开":"收起")+"保留焦点",(opened,height)=>{
      const d=document.activeElement.closest(".pg-faq-item");
      return !!d && d.open===opened && (opened?d.offsetHeight>height:d.offsetHeight===height);
    },code==="Enter",initial);
  }
  await check("FAQ 离屏内容可读，直达条目展开且保留其他答案",async()=>{
    const first = document.querySelector(".pg-faq-item");
    const groups = [...document.querySelectorAll(".pg-faq-group")];
    const readable = groups.every(el=>getComputedStyle(el).opacity === "1");
    const ready = new Promise(r=>addEventListener("hashchange",r,{once:true}));
    location.hash="#/faq@faq-q-share-qr-history";
    await ready;
    const dest = document.querySelector("#faq-q-share-qr-history");
    return readable && first.isConnected && first.open && dest.open && Math.abs(dest.getBoundingClientRect().top-52)<=2;
  });
  await viewport(390,844);
  await check("FAQ 跨方向反复切换语言，同一问题保持在顶栏下方",async()=>{
    const answer=()=>document.getElementById("faq-q-share-qr-history");
    const header=()=>document.getElementById("lp-nav").getBoundingClientRect().bottom;
    await document.fonts.ready;
    window.scrollTo({top:scrollY+answer().getBoundingClientRect().top-header(),behavior:"instant"});
    const states=[];
    for(const lang of ["en","fr","ar","zh","ar","zh"]){
      window.__i18n.set(lang,false);
      for(let i=0;i<100&&document.documentElement.dataset.lang!==lang;i++)await new Promise(r=>setTimeout(r,30));
      await document.fonts.ready;
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      states.push({lang,changed:document.documentElement.dataset.lang===lang,
        delta:answer().getBoundingClientRect().top-header(),
        open:answer().open&&document.querySelector(".pg-faq-item").open});
    }
    return states.every(st=>st.changed && st.open && Math.abs(st.delta)<=2) || states;
  });
  await run(()=>document.querySelector(".lang-fab").focus({preventScroll:true}));
  await press("Space");
  await sleep(270);
  await run(()=>document.querySelector('.lang-opt[data-lang="ar"]').focus());
  await press("Space");
  await sleep(270);
  await check("键盘选择语言后焦点回到触发按钮，页面停在原问题",()=>{
    const answer=document.getElementById("faq-q-share-qr-history");
    const header=document.getElementById("lp-nav").getBoundingClientRect();
    return document.documentElement.dataset.lang==="ar" && document.activeElement.matches(".lang-fab:focus-visible") &&
      document.getElementById("lang-menu").hidden && Math.abs(answer.getBoundingClientRect().top-header.bottom)<=2;
  });
  await run(()=>window.__i18n.set("zh",true));
  await viewport(1440,900);
  await goto("#/dev");
  await goto("#/dev/d-host/doc012");
  await sleep(600);
  await check("开发文档正文随时可读，无逐段隐藏",()=>{
    const nodes = [...document.querySelectorAll(".doc-article>*")];
    return nodes.length > 1 && nodes.every(el=>getComputedStyle(el).opacity === "1") &&
      document.getElementById("lp-nav").getBoundingClientRect().top === 0;
  });
  await viewport(390,844);
  await check("抽屉反复开关后的遮罩和侧栏状态一致",async()=>{
    const b=document.querySelector("#burger"), mask=document.querySelector("#mask");
    for(let i=0;i<3;i++){b.click();await new Promise(requestAnimationFrame)}
    await new Promise(r=>setTimeout(r,470));
    const reopened = document.getElementById("app").inert && document.body.classList.contains("sb-open") && getComputedStyle(mask).pointerEvents!=="none" && +getComputedStyle(mask).opacity>.95;
    mask.click();
    await new Promise(r=>setTimeout(r,470));
    return reopened && !document.getElementById("app").inert && !document.body.classList.contains("sb-open") && !mask.getAnimations().length && !document.querySelector("#sidebar").style.transform;
  });
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  await run(()=>document.querySelector("#burger").click());
  await sleep(370);
  await swipe("#sidebar",-120,3,"touchCancel");
  await check("系统取消横滑后抽屉复位",()=>document.body.classList.contains("sb-open") &&
    !document.querySelector("#sidebar").style.transform && !document.querySelector(".spatial-dragging"));
  await swipe("#sidebar",-120);
  await check("从链接起滑可关抽屉，不误触导航",()=>!document.body.classList.contains("sb-open") &&
    location.hash==="#/dev/d-host/doc012" && document.querySelector("#sidebar").inert);
  await goto("#/features@gallery");
  await run(()=>document.querySelector("#lp-nav .look-btn").click());
  await sleep(330);
  await swipe("#look-menu",110,0,"touchEnd",11);
  await check("触摸滑退面板不会选中下面的按钮",()=>document.querySelector("#look-menu").hidden &&
    !document.querySelector(".ios-ghost,.spatial-dragging") && document.activeElement.matches(".look-btn"));
  // 使用实际触摸事件。程序化 click 无法揭示浏览器在滑动后吞掉下一次点按的情况。
  await tap("#lp-nav-toggle");
  await check("横滑后首次点按可打开导航",()=>document.getElementById("lp-nav-toggle").getAttribute("aria-expanded")==="true" &&
    document.getElementById("lp-nav-pages").offsetHeight>0);
  await press("Escape");
  await sleep(240);
  await viewport(640,200);
  await tap("#lp-nav .look-btn");
  await swipe("#look-menu",0,-68);
  await check("小高度视口纵向滚动菜单，不触发横滑退出",()=>{
    const menu=document.getElementById("look-menu");
    return !menu.hidden && menu.scrollTop>0 && !menu.classList.contains("spatial-dragging");
  });
  await press("Escape");
  await viewport(390,844);
  await reduce(true);
  await run(()=>{
    document.querySelector("#lp-nav .look-btn").click();
    const menu=document.getElementById("look-menu");
    window.__swipeX=menu.getBoundingClientRect().x;
    window.__drift=0;
    menu.addEventListener("pointermove",()=>{
      window.__drift=Math.max(window.__drift,Math.abs(menu.getBoundingClientRect().x-window.__swipeX));
    });
  });
  await swipe("#look-menu",110,0,"touchEnd",11);
  await check("低动效保留横滑关闭，过程中面板保持静止",()=>
    document.querySelector("#look-menu").hidden && window.__drift<1 &&
    !document.querySelector(".ios-ghost,.spatial-dragging") && document.activeElement.matches(".look-btn"));
  await tap("#lp-nav-toggle");
  await check("低动效滑退后也可立即点按",()=>document.getElementById("lp-nav-toggle").getAttribute("aria-expanded")==="true");
  await press("Escape");
  await reduce(false);
  await send("Emulation.setTouchEmulationEnabled",{enabled:false});
  await check("窄屏短提示不折行，长提示不遮住语言按钮",async()=>{
    const short=window.__toast("主题已切换：跟随系统",{duration:1000}).querySelector("span");
    const long=window.__toast("A".repeat(60),{duration:1000});
    await new Promise(r=>setTimeout(r,300));
    const r=long.getBoundingClientRect(),lang=document.querySelector(".lang-fab").getBoundingClientRect();
    return short.offsetHeight<=parseFloat(getComputedStyle(short).lineHeight)+1 && long.scrollWidth<=long.clientWidth+1 &&
      r.left>=12 && r.right<=innerWidth-12 && r.bottom<lang.top;
  });
  await run(()=>window.__i18n.set("ar",false));
  await waitFor(()=>document.documentElement.lang==="ar");
  await sleep(500);
  await check("RTL 下移动菜单和图库键盘切换方向正确",async()=>{
    const toggle = document.querySelector("#lp-nav-toggle");
    toggle.click();await new Promise(requestAnimationFrame);
    const menu = document.querySelector("#lp-nav-pages");
    const shown=menu.clientHeight>0 && menu.getAnimations().length>0;
    toggle.click();
    const grid=document.querySelector("[data-tour=view][data-value=grid]");
    grid.click();
    grid.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowLeft",bubbles:true}));
    return shown && document.activeElement.dataset.value==="list" && !!document.querySelector(".mode-list");
  });
  await check("导航与阅读无运行时错误",()=>!window.__pageErrors.length || window.__pageErrors);
}
async function coldWorkspace(){
  await viewport(1192,820);
  await send("Page.navigate",{url:BASE_URL+"?lang=ar#/"});
  await waitRoute("#/");
  await run(()=>{ location.hash="#/dev/d-host/doc012"; });
  await waitRoute("#/dev/d-host/doc012");
  await check("阿拉伯语首页首次进入异步文档，正文方向独立",()=>
    document.documentElement.dir==="rtl" && getComputedStyle(document.querySelector(".doc-article")).direction==="ltr");
  await send("Page.navigate",{url:BASE_URL+"?lang=zh#/dev/d-host"});
  await waitRoute("#/dev/d-host");
  await check("冷启动直达工作区，快速切语不回滚最后选择",async()=>{
    const i=window.__i18n;
    i.set("fr",false);i.set("es",false);i.set("zh",false);
    await new Promise(r=>setTimeout(r,280));
    return document.documentElement.dataset.lang==="zh" && !!document.querySelector(".dev-filter");
  });
  await run(()=>window.__i18n.set("fr",false));
  await waitFor(()=>document.documentElement.lang==="fr");
  await check("筛选清空归还焦点，工作区控件同步英文回退",()=>{
    const filter=document.querySelector(".dev-filter");
    const query=value=>{filter.value=value;filter.dispatchEvent(new Event("input",{bubbles:true}));};
    const total=document.querySelectorAll(".dev-flt").length;
    query("not-a-document.1");
    query("not-a-document.2");
    const clear=document.querySelector("[data-flt-clear]");
    if(clear?.textContent!=="Clear filter"||document.querySelectorAll(".flt-empty").length!==1)return false;
    clear.click();
    const sources=[...document.querySelectorAll('script[src*="data/i18n."]')].map(n=>n.src);
    return total>0 && Array.from(document.querySelectorAll(".dev-flt")).every(el=>el.offsetHeight>0) &&
      document.activeElement===filter && !filter.value && !document.querySelector(".flt-empty") &&
      document.querySelector("#totop").title==="Back to top" && sources.length===new Set(sources).size &&
      !window.__pageErrors.length;
  });
}
async function pendingWorkspace() {
  if(target!=="site")return;
  // 首次请求失败仍然要有出口，重试沿用深链并恢复键盘位置。
  await send("Network.enable");
  await send("Network.setBlockedURLs",{urls:["*data/dev-docs.js*"]});
  try {
    await send("Page.navigate",{url:BASE_URL+"?lang=fr#/dev/d-host/doc012"});
    await waitFor(()=>document.body?.dataset.view==="loading" && document.readyState==="complete");
    await check("开发文档下载失败时提供重试，不显示空侧栏",()=>{
      const panel=document.querySelector(".dev-load");
      return panel?.querySelector("[role=alert]")?.textContent==="Could not load the developer documentation." &&
        panel.querySelector("button").textContent==="Retry" && !document.querySelector("#sidebar").offsetWidth;
    });
  } finally {
    await send("Network.setBlockedURLs",{urls:[]});
    await send("Network.disable");
  }
  if(await run(()=>!!document.querySelector(".dev-load button"))){
    await run(()=>{const retry=document.querySelector(".dev-load button");retry.focus();retry.click()});
    await waitRoute("#/dev/d-host/doc012");
    await check("重试成功返回原文档，键盘焦点落在标题",()=>!document.querySelector(".dev-load") &&
      document.activeElement.matches("h1") && !window.__pageErrors.length);
  }
  // 暂存本地文档的注入，模拟用户在请求途中切走。
  await send("Page.navigate",{url:BASE_URL+"?lang=zh#/"});
  await waitRoute("#/");
  await run(()=>{
    const head=document.head,insert=head.appendChild;
    head.appendChild=function(child){
      if(child.src?.endsWith("/data/dev-docs.js")){
        head.appendChild=insert;
        window.__releaseDev=()=>insert.call(head,child);
        return child;
      }
      return insert.call(head,child);
    };
    location.hash="#/dev";
  });
  await waitFor(()=>!!window.__releaseDev);
  await reduce(true);
  await check("等待文档时显示可读状态，低动效可中途静止",()=>{
    const box=document.querySelector(".dev-load");
    return !!box?.querySelector("[role=status]") && !box.getAnimations({subtree:true}).length;
  });
  await run(()=>{location.hash="#/features"});
  await waitRoute("#/features");
  await run(()=>{window.__releaseDev()});
  await waitFor(()=>!!window.__DEV__);
  await check("慢请求返回时保留用户已切换的页面",()=>location.hash==="#/features" &&
    !!document.querySelector(".tour-full") && !document.querySelector(".dev-load") && !window.__pageErrors.length);
  await reduce(false);
}
async function standalone() {
  if (target !== "site") return;
  await viewport(390,844);
  const pageURL = new URL("anniversary.html", BASE_URL).href;
  // 统计实际绘制，不依赖渲染循环的函数名。不要让浏览器回归播放声音。
  await send("Page.addScriptToEvaluateOnNewDocument", {source: `
    if (location.pathname.endsWith('/anniversary.html')) {
      try { localStorage.setItem("birthday.music","off"); } catch {}
      window.__draws = 0;
      for (const [ctx, method] of [[window.CanvasRenderingContext2D, 'fillText'],[window.WebGL2RenderingContext, 'clear'],[window.WebGLRenderingContext, 'clear']]) {
        if (!ctx) continue;
        const orig = ctx.prototype[method];
        ctx.prototype[method] = function(...args) {
          if (this.canvas.id === 'fallback2d' || this.canvas.parentElement?.id === 'stage') window.__draws++;
          return orig.apply(this,args);
        };
      }
    }
  `});
  await reduce(true);
  await send("Page.navigate", {url:pageURL});
  await waitFor(()=>document.readyState === "complete" && !!window.__intro);
  await check("周年庆低动效保留开启手势，直接进入并打开信件，Esc 归还焦点", async ()=>{
    const tap=document.querySelector("#iTap");
    if(!tap || !window.__intro.active || !document.querySelector("#panel").inert) return false;
    tap.click();
    await new Promise(r=>setTimeout(r,200));
    if(window.__intro.active || document.querySelector("#intro")) return "开场仍在播放";
    const btn=document.querySelector("#letterBtn");
    btn.focus();btn.click();
    const m=document.querySelector("#modal");
    const visible=m.classList.contains("show") && m.contains(document.activeElement);
    document.dispatchEvent(new KeyboardEvent("keydown",{key:"Tab",shiftKey:true,bubbles:true}));
    const back=document.activeElement.id==="letterBody";
    document.dispatchEvent(new KeyboardEvent("keydown",{key:"Tab",bubbles:true}));
    const forward=document.activeElement.id==="closeBtn";
    document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
    return visible && back && forward && !m.classList.contains("show") && m.inert && document.activeElement===btn;
  });
  await waitFor(()=>window.__draws>0);
  await sleep(420);
  await check("周年庆场景低动效空闲停绘，许愿与点亮按需重绘",async useGL=>{
    const pause=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    if(useGL && !window.__bday)return "未进入 WebGL";
    const n = window.__draws;
    await pause();await pause();
    if(n!==window.__draws)return "仍在连续绘制";
    document.querySelector("#hint").click();
    await pause();
    const m=window.__draws;
    if(n>=m || !document.querySelector("#wishMsg.vis"))return "未许愿";
    if(window.__bday)window.__bday.relight();else document.querySelector("#hint").click();
    await pause();
    return !document.querySelector("#wishMsg.show") && window.__draws>m && !window.__pageErrors.length;
  },argv.includes("--webgl"));
  if(argv.includes("--webgl")){
    await check("低动效下特效选择更新画面并保留按键状态",async()=>{
      const fx=document.querySelector('[data-fx="snow"]'),n=window.__draws;
      fx.click();
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      return window.__bday?.fx.snow && fx.getAttribute("aria-pressed")==="true" && window.__draws>n;
    });
  }
  await reduce(false);
  await check("周年庆音乐与语言菜单跟随偏好恢复过渡",()=>{
    const dock=document.querySelector("#soundDock .dock-surface");
    const r=dock?.shadowRoot;
    if(!r)return "未加载独立菜单";
    r.querySelector("#triggerBtn").click();
    return dock.dataset.reducedMotion==="false" && r.querySelector("#menuCard").dataset.state!=="open";
  });
  await reduce(true);
  await check("周年庆菜单切到低动效时立即落位，键盘可关闭并归还焦点",()=>{
    const dock=document.querySelector("#soundDock .dock-surface");
    const r=dock.shadowRoot,card=r.querySelector("#menuCard"),trigger=r.querySelector("#triggerBtn");
    const open=dock.dataset.reducedMotion==="true" && card.dataset.state==="open" && !card.inert;
    trigger.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true}));
    return open && card.dataset.state==="closed" && card.inert && r.activeElement===trigger;
  });
  await reduce(false);
  await check("周年庆恢复实时绘制，信件快速关闭再开启可反向衔接",async()=>{
    const btn=document.querySelector("#letterBtn"),m=document.querySelector("#modal");
    const n=window.__draws;
    btn.click();
    await new Promise(r=>setTimeout(r,90));
    document.querySelector("#closeBtn").click();
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const fading=m.inert && getComputedStyle(m).pointerEvents==="none";
    btn.click();
    await Promise.allSettled(m.getAnimations({subtree:true}).map(a=>a.finished));
    await new Promise(requestAnimationFrame);
    const state = {fading, inert:m.inert, focus:document.activeElement.id, opacity:getComputedStyle(m).opacity,
      draws:window.__draws-n, errors:window.__pageErrors};
    return (fading && !m.inert && m.contains(document.activeElement) && state.opacity==="1" &&
      state.draws>0 && !state.errors.length) || state;
  });
  await check("读信时纸张从按钮方向展开，正文保持阅读位置并支持从当前帧收起",async()=>{
    const modal=document.getElementById("modal"),paper=modal.querySelector(".paper"),body=document.getElementById("letterBody");
    const btn=document.getElementById("letterBtn");
    const origin=getComputedStyle(paper).transformOrigin.split(" ").map(parseFloat);
    const rect=btn.getBoundingClientRect(),box=paper.getBoundingClientRect();
    const clamped=(x,max)=>Math.min(max,Math.max(0,x));
    const dx=clamped(rect.left+rect.width/2-box.left,box.width);
    const dy=clamped(rect.top+rect.height/2-box.top,box.height);
    body.scrollTop=40;
    const scroll=body.scrollTop;
    const seek=t=>{
      for(const a of paper.getAnimations()){a.pause();a.currentTime=t;}
      return paper.getBoundingClientRect().top;
    };
    document.getElementById("closeBtn").click();
    const mid=seek(70);
    btn.click();
    const back=seek(0);
    for(const a of paper.getAnimations())a.play();
    await Promise.allSettled(modal.getAnimations({subtree:true}).map(a=>a.finished));
    document.getElementById("closeBtn").click();
    return Math.abs(dx-origin[0])<2&&Math.abs(dy-origin[1])<2&&Math.abs(back-mid)<1&&
      body.scrollTop===scroll&&document.activeElement===btn||{origin,dx,dy,mid,back};
  });
  await send("Page.navigate", {url:pageURL+"?opening"});
  await waitFor(()=>document.readyState==="complete" && !!document.querySelector("#iTap"));
  await run(()=>document.querySelector("#iTap").click());
  await sleep(380);
  await check("普通开场保留原有卡片演出",()=>window.__intro.active && window.__introHold &&
    !!document.querySelector("#intro.started .c") && !window.__pageErrors.length);
  await reduce(true);
  await check("开场中启用低动效，释放遮罩，无残留计时动作",()=>!window.__intro.active &&
    !window.__introHold && !document.querySelector("#intro,.fromIntro") && !document.querySelector("#panel").inert &&
    !window.__pageErrors.length);
  if(argv.includes("--full-intro")){
    await reduce(false);
    await send("Page.navigate",{url:pageURL+"?full-intro"});
    await waitFor(()=>document.readyState==="complete" && !!document.querySelector("#iTap"));
    // 不加速、不跳转时间轴，完整运行一次普通模式，核对进入时机和控件恢复。
    await check("周年庆原速播放到结尾，自动进入舞台并可许愿",async()=>{
      const intro=document.querySelector("#intro"),panel=document.querySelector("#panel");
      const start=performance.now();
      let readyAt=0, enteredAt=0;
      window.__intro.onReady(()=>{readyAt=performance.now()-start;});
      const entered=new Promise(resolve=>{
        const timer=setTimeout(resolve,30000);
        addEventListener("birthday:entered",()=>{
          clearTimeout(timer);
          enteredAt=performance.now()-start;
          resolve();
        },{once:true});
      });
      document.querySelector("#iTap").click();
      await entered;
      document.querySelector("#hint").click();
      const state={readyAt,enteredAt,active:window.__intro.active,held:window.__introHold,
        cards:intro.querySelectorAll(".c").length,connected:intro.isConnected,draws:window.__draws,
        blocked:panel.inert||document.querySelector(".bottom").inert,
        wish:!!document.querySelector("#wishMsg.vis"),errors:window.__pageErrors};
      return (readyAt>5000 && enteredAt>readyAt && enteredAt>12000 && !state.active && !state.held &&
        state.cards===window.__intro.n && !state.connected && state.draws>0 && !state.blocked &&
        state.wish && !state.errors.length) || state;
    });
    await reduce(true);
  }
  await send("Page.navigate", {url:new URL("faq.html",BASE_URL).href+"#gallery"});
  await waitFor(()=>!!document.querySelector(".toc") && document.readyState === "complete");
  await waitFor(()=>scrollY>0);
  await check("静态 FAQ 目录可定位，标题不被遮挡并保留全部答案",()=>{
    const dest=document.querySelector("#gallery:target");
    const y=dest?.getBoundingClientRect().top;
    return document.querySelectorAll(".qa").length===42 && y>=document.querySelector(".top").getBoundingClientRect().bottom &&
      y<innerHeight/2 && [...document.querySelectorAll(".toc a")].every(a=>!!document.getElementById(a.hash.slice(1)));
  });
  await reduce(false);
  await run(()=>document.querySelector('.toc a').focus());
  await press("Enter");
  await waitFor(()=>location.hash===document.querySelector('.toc a').hash);
  await check("静态 FAQ 目录交给原生焦点，阅读条跟随滚动",async()=>{
    const next=document.querySelector(':target');
    if(document.activeElement!==next)return "目录未交还焦点";
    if(!CSS.supports("animation-timeline: scroll(root block)"))return true;
    const progress=async fraction=>{
      scrollTo({top:(document.documentElement.scrollHeight-innerHeight)*fraction,behavior:'instant'});
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      const style=getComputedStyle(document.querySelector(".top"),"::after");
      return new DOMMatrixReadOnly(style.transform).a;
    };
    const a=await progress(.21),b=await progress(.79);
    return Math.abs(a-.21)<.02&&Math.abs(b-.79)<.02||{a,b};
  });
  for(const width of [390,320]){
    await viewport(width,844);
    await check(width+"px 静态 FAQ 长网址正常换行，跳转后题目完整可见",()=>{
      const qa=document.querySelector(".qa");
      qa.scrollIntoView({block:"start",behavior:"instant"});
      const header=document.querySelector(".top").getBoundingClientRect();
      return document.documentElement.scrollWidth<=innerWidth+1&&qa.getBoundingClientRect().top>=header.bottom&&
        [...document.querySelectorAll(".facts li,.qa p")].every(el=>el.scrollWidth<=el.clientWidth+1);
    });
  }
  await reduce(true);
  await check("静态 FAQ 低动效无滚动动画，链接与答案仍然可用",()=>
    !document.getAnimations().length&&!!document.querySelector(".qa .src a"));
}
try {
  await launch({webgl:argv.includes("--webgl")});
  if(!argv.includes("--standalone-only")) {
    await routes();
    await gallery();
    await panels();
    await reading();
    await coldWorkspace();
    await pendingWorkspace();
  }
  await standalone();
} finally {
  await closeBrowser();
}
console.log(`R74 ${target} · PASS ${passed} / FAIL ${failed}`);
if (failed) process.exitCode = 1;
