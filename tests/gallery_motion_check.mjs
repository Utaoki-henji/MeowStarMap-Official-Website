#!/usr/bin/env node
/** 确认画廊的实际点击目标跟随画面。node tests/gallery_motion_check.mjs --target site|single */
import assert from "node:assert/strict";
import { launch, closeBrowser, send, evaluate, viewport, goto, target } from "./browser_session.mjs";

const run = (fn,...args) => evaluate(`(${fn})(...${JSON.stringify(args)})`);
const select = (key, value) => run((k,v) => {
  document.querySelector('#gallery [data-tour="'+k+'"]'+(v?'[data-value="'+v+'"]':'')).click();
},key,value);
async function freeze(ms) {
  const count = await run(t => {
    const moves = document.querySelector(".tour-grid").getAnimations({subtree:true})
      .filter(a => a.constructor === Animation);
    for (const a of moves) { a.pause(); a.currentTime = t; }
    return moves.length;
  },ms);
  assert.ok(count, "布局过渡没有开始");
}
async function clickCenter(selector,releaseAt) {
  const p = await run(s => {
    const r = document.querySelector(s).getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  },selector);
  for(const type of ["mousePressed","mouseReleased"]) {
    if(type==="mouseReleased"&&releaseAt)await freeze(releaseAt);
    await send("Input.dispatchMouseEvent",{type,...p,button:"left",clickCount:1});
  }
}
async function exercise(width,rtl) {
  await viewport(width,900);
  await send("Page.navigate",{url:"about:blank"});
  await goto("#/features@gallery");
  await run(async rtl => {
    if(rtl)document.documentElement.dir="rtl";
    await document.fonts.ready;
    document.querySelector(".tour-grid").scrollIntoView({block:"center",behavior:"instant"});
  },rtl);
  await select("view","list");
  await freeze(45);
  await clickCenter(".tile-bloom .tour-photo",165);
  assert.equal(await evaluate('document.querySelector("[data-tour=photo][aria-pressed=true]").dataset.value'),"bloom","瀑布流到列表途中点按可见的 bloom");
  assert.ok(await evaluate('!!document.querySelector(".tile-bloom.tour-moving")'),"选图时应保留布局动画");
  const liked = await evaluate('document.querySelector(".tile-bloom .tour-mark").ariaPressed');
  await clickCenter(".tile-bloom .tour-mark");
  assert.notEqual(await evaluate('document.querySelector(".tile-bloom .tour-mark").ariaPressed'),liked,"移动中的星标可单独操作");

  await select("multi");
  await freeze(70);
  await clickCenter(".tile-bloom .tour-photo");
  assert.equal(await evaluate('document.querySelector(".tour-tile.picked")?.dataset.photo'),"bloom","多选跟随画面");
  const before = await evaluate('document.querySelector(".tile-bloom .tour-photo").getBoundingClientRect().toJSON()');
  await select("view","timeline");
  await freeze(0);
  assert.ok(await run(prev => {
    const p=document.querySelector(".tile-bloom .tour-photo").getBoundingClientRect();
    return Math.abs(p.x+p.width/2-prev.x-prev.width/2)<1 && Math.abs(p.y+p.height/2-prev.y-prev.height/2)<1;
  },before),"反向切换时延续照片中心");
  await run(() => {
    const filter=document.querySelector("[data-g75-select=gAccount]");
    filter.focus({preventScroll:true});
    filter.value="A";
    filter.dispatchEvent(new Event("change",{bubbles:true}));
  });
  await freeze(45);
  assert.ok(await evaluate('document.activeElement.dataset.g75Select==="gAccount" && document.querySelectorAll(".tour-tile").length===2 && !document.querySelector(".tour-tile.picked")'),"筛选后原控件保持焦点，多选清空");
  const exiting=await run(()=>{
    const ghost=document.querySelector("[data-motion-copy].art-dusk");
    window.__duskImg=ghost.querySelector("img");
    const b=ghost.getBoundingClientRect();
    return {x:b.x+b.width/2,y:b.y+b.height/2,width:b.width,height:b.height,opacity:+getComputedStyle(ghost).opacity};
  });
  await run(()=>document.querySelector('[data-tour="gReset"]').focus({preventScroll:true}));
  await select("gReset");
  await freeze(0);
  assert.ok(await run(prev=>{
    const tile=document.querySelector(".tile-dusk"),photo=tile.querySelector(".tour-photo");
    const r=photo.getBoundingClientRect(),css=getComputedStyle(photo);
    const crop=css.clipPath.match(/^inset\(([\d.]+)px ([\d.]+)px/);
    const scale=new DOMMatrixReadOnly(css.transform).a;
    const width=r.width-2*scale*(crop?.[2]||0),height=r.height-2*scale*(crop?.[1]||0);
    return prev.opacity>0&&prev.opacity<1&&Math.abs(+getComputedStyle(tile).opacity-prev.opacity)<.015&&
      Math.abs(r.x+r.width/2-prev.x)<1&&Math.abs(r.y+r.height/2-prev.y)<1&&
      Math.abs(width-prev.width)<1&&Math.abs(height-prev.height)<1&&
      photo.querySelector("img")===window.__duskImg&&!document.querySelector("[data-motion-copy]");
  },exiting),"退出中清除筛选，按原图当前亮度、中心和裁切接回");
  assert.ok(await evaluate('document.activeElement.dataset.g75Select==="gAccount" && document.querySelectorAll(".tour-tile").length===4'),"重置禁用后焦点回到筛选控件");
  await select("view","list");
  assert.ok(await run(async()=>{
    const grid=document.querySelector(".tour-grid");
    await Promise.allSettled(grid.getAnimations({subtree:true}).map(a=>a.finished));
    await new Promise(requestAnimationFrame);
    const labels=[...grid.querySelectorAll(".tour-filename")];
    for(let i=0;i<2;i++){
      document.querySelector("[data-tour=multi]").click();
      if(!labels.every(el=>el.isConnected&&getComputedStyle(el).opacity==="1"))return false;
    }
    return labels.length===4;
  }),"多选切换时文件名保持可见");
  await select("view","timeline");
  await select("view","list");
  await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await run(() => new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
  await clickCenter(".tile-dusk .tour-filename");
  assert.ok(await evaluate('!!document.querySelector(".tile-dusk.picked")'),"静止后列表整行可多选");
  await select("multi");
  await clickCenter(".tile-prism .tour-filename");
  assert.ok(await evaluate('document.querySelector(".tile-prism .g75-photo").ariaPressed==="true"'),"静止后列表整行可单选");
  assert.ok(await evaluate('!document.querySelector(".tour-moving,[data-motion-copy]") && !document.querySelector(".tour-grid").getAnimations({subtree:true}).length'),"低动效即时清理");
  assert.deepEqual(await evaluate("window.__pageErrors"),[]);
  await send("Emulation.setEmulatedMedia",{features:[]});
  console.log("PASS",target,width,rtl?"RTL":"LTR","布局途中真实点按、星标、多选、反向切换、静止列表");
}
try {
  await launch();
  await exercise(1440,false);
  await exercise(390,false);
  await exercise(390,true);
} finally { await closeBrowser(); }
