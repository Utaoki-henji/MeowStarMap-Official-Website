// R77 产品演示的中间状态与降级路径。node tests/tour_motion_check.mjs --target site|single
import assert from "node:assert/strict";
import { launch, closeBrowser, send, evaluate, viewport, goto, target, sleep } from "./browser_session.mjs";

const run = fn => evaluate("(" + fn.toString() + ")()");
const reduce = on => send("Emulation.setEmulatedMedia", {
  features: [{name:"prefers-reduced-motion",value:on?"reduce":"no-preference"}]
});
async function check(label, fn) {
  const result = await run(fn);
  assert.equal(result, true, label+" "+JSON.stringify(result));
  assert.deepEqual(await evaluate("window.__pageErrors"), []);
  console.log("PASS",target,label);
}
const panelSwitch=()=>check("插件通道连切时预览和说明随内容尺寸接续",async()=>{
  const q=s=>document.querySelector(s),market=q(".tour-market");
  const pick=v=>q('[data-tour=p75Channel][data-value="'+v+'"]').click();
  const sample=()=>{
    const rect=s=>q(s).getBoundingClientRect();
    return [rect(".tour-output").top,rect(".tour-output").height,rect(".tour-plugin-copy").top,market.getBoundingClientRect().height];
  };
  const freeze=t=>{
    for(const a of market.getAnimations({subtree:true}))if(a.constructor===Animation){
      a.pause();a.currentTime=t;
    }
    return sample();
  };
  const err=(a,b)=>Math.max(...a.map((x,i)=>Math.abs(x-b[i])));
  market.scrollIntoView({block:"start",behavior:"instant"});
  await document.fonts.ready;
  const start=sample();
  pick("extra");
  const first=freeze(0),mid=freeze(36);
  pick("market");
  const reverse=freeze(0);
  const active=document.activeElement.dataset.value==="market";
  for(const a of market.getAnimations({subtree:true}))if(a.constructor===Animation)a.finish();
  await new Promise(requestAnimationFrame);
  const settled=sample();
  return active&&err(start,first)<1&&err(first,mid)>2&&err(mid,reverse)<1&&err(start,settled)<1&&
    [market,q(".tour-module"),q(".tour-output")].every(el=>!el.style.height&&!el.style.translate&&!el.getAnimations().some(a=>a.constructor===Animation))||
    {start,first,mid,reverse,settled,active};
});
try {
  await launch();
  await viewport(1440);
  await goto("#/");
  await sleep(900);
  await check("截图慢解码、乱序回包和解码失败", async () => {
    const q=s=>document.querySelector(s);
    const click=value=>q('[data-tour=screen][data-value="'+value+'"]').click();
    const button=q(".tour-shot"), old=button.querySelector("img");
    const decode=HTMLImageElement.prototype.decode;
    await old.decode();
    const pending=[];
    HTMLImageElement.prototype.decode=function(){
      return new Promise((resolve,reject)=>pending.push({resolve,reject}));
    };
    try {
      click("selection");
      const held=old.isConnected&&old.ariaHidden==="true"&&button.dataset.enlarge==="selection";
      click("camera");
      pending[0].resolve();
      await Promise.resolve();
      const prior=q(".shot-prior");
      const stale=prior===old && !prior.getAnimations().length;
      pending[1].resolve();
      await Promise.resolve();
      const fading=!!prior.getAnimations().length;
      click("gallery");
      pending[2].reject(new Error("模拟解码失败"));
      await Promise.resolve();
      const img=button.querySelector("img");
      await decode.call(img);
      await new Promise(requestAnimationFrame);
      await Promise.allSettled(button.getAnimations({subtree:true}).map(a=>a.finished));
      await new Promise(requestAnimationFrame);
      return held&&stale&&fading&&img.naturalWidth>0&&img.isConnected&&!q(".shot-prior")&&button.dataset.enlarge==="gallery"&&
        document.activeElement.dataset.value==="gallery" || {held,stale,fading};
    } finally { HTMLImageElement.prototype.decode=decode; }
  });
  await check("再次切图后立刻放大、退出，焦点归还当前截图",async()=>{
    const q=s=>document.querySelector(s),btn=q(".tour-shot");
    q('[data-tour=screen][data-value=camera]').click();
    btn.click();
    const dialog=q(".tour-dialog");
    const correct=dialog.open && dialog.querySelector("img").dataset.tourArt==="camera";
    dialog.querySelector("button").click();
    await new Promise(resolve=>setTimeout(resolve,500));
    return correct&&document.activeElement===btn&&!q(".tour-dialog,.shot-prior");
  });
  await goto("#/features@plugins");
  await panelSwitch();
  await check("分类底色和人像选框可反向接续，拖动对比即时更新", async()=>{
    const q=s=>document.querySelector(s);
    const pick=(k,v)=>q('[data-tour="'+k+'"][data-value="'+v+'"]').click();
    pick("plugin","nikki.report");
    const indicator=q(".tour-market .tour-choice .tour-indicator");
    const active=indicator.getAnimations().some(a=>a.effect.getKeyframes()[0].transform);
    pick("p75Channel","extra");
    const control=q("[data-p75-range=split]");
    for(const value of [1,33,98,40]){
      control.value=value;
      control.dispatchEvent(new Event("input",{bubbles:true}));
      if(!control.isConnected||q(".p75-compare").style.getPropertyValue("--cut")!==value+"%")return "滑杆延迟";
    }
    pick("p75Effect","ink");
    const effect=q(".p75-ink>.tour-photo:nth-child(2)");
    const frames=effect.getAnimations().flatMap(a=>a.effect.getKeyframes());
    if(!frames.length||frames.some(f=>f.scale||f.translate||f.transform))return "滤镜两侧画面没有对齐";
    pick("p75Edit","portrait");
    await new Promise(r=>setTimeout(r,400));
    pick("p75Zone","eyes");
    const mask=q(".p75-portrait i"), anim=mask.getAnimations()[0];
    anim.pause();anim.currentTime=64;
    const before=mask.getBoundingClientRect();
    pick("p75Zone","lips");
    const next=mask.getAnimations()[0];
    next.pause();next.currentTime=0;
    const after=mask.getBoundingClientRect();
    const error=Math.max(...["x","y","width","height"].map(k=>Math.abs(before[k]-after[k])));
    return active&&error<1&&mask.classList.contains("zone-lips")||{active,error};
  });
  await reduce(true);
  await run(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
  await check("中途减少动态效果立即落位，所有插图具备来源",()=>{
    const output=document.querySelector(".tour-output");
    const missing=[...document.querySelectorAll("img[data-tour-art]:not([src])")].map(img=>img.dataset.tourArt);
    const running=output.getAnimations({subtree:true}).map(a=>a.effect.target.className);
    const transform=getComputedStyle(output.querySelector(".zone-lips")).transform;
    return !running.length&&!missing.length&&transform==="none"||{running,missing,transform};
  });
  await reduce(false);
  await goto("#/features@versions");
  await check("版本指示器响应键盘，容量和焦点同步",()=>{
    const button=document.querySelector('[data-tour=release][data-value=stable]');
    button.focus({preventScroll:true});
    button.dispatchEvent(new KeyboardEvent("keydown",{key:"ArrowDown",bubbles:true}));
    const next=document.activeElement;
    const count=document.querySelectorAll(".tour-limits .is-release i").length;
    return next.dataset.value==="build"&&next.getAttribute("aria-pressed")==="true"&&
      !!next.querySelector(".tour-indicator")&&count===3;
  });
  await viewport(390,844);
  await goto("#/features@plugins");
  await run(()=>document.querySelector('[data-tour=p75Channel][data-value=market]').click());
  await sleep(420);
  await panelSwitch();
  await goto("#/features@decoder");
  await check("窄屏参数和安装说明可中途反向，尺寸约束随动画释放",async()=>{
    await document.fonts.ready;
    const q=s=>document.querySelector(s),nearly=(a,b)=>Math.abs(a-b)<1;
    for(const [key,next,prev,sel] of [
      ["source","low","original",".tour-readout"],
      ["gGroup","location","camera",".tour-readout"],
      ["wizard","update","install",".r75-explain [aria-live]"]
    ]){
      const select=v=>q('[data-tour="'+key+'"][data-value="'+v+'"]');
      select(next).scrollIntoView({block:"center",behavior:"instant"});
      const height=()=>q(sel).getBoundingClientRect().height;
      const freeze=t=>{
        for(const a of q(sel).getAnimations())if(a.constructor===Animation){a.pause();a.currentTime=t;}
        return height();
      };
      const start=height();
      select(next).click();
      const first=freeze(0),mid=freeze(55);
      select(prev).click();
      const reverse=freeze(0);
      for(const a of q(sel).getAnimations())if(a.constructor===Animation)a.finish();
      await new Promise(requestAnimationFrame);
      if(!nearly(first,start)||nearly(first,mid)||!nearly(mid,reverse)||!nearly(height(),start)||
        q(sel).style.height||document.activeElement!==select(prev))return {key,start,first,mid,reverse,final:height()};
    }
    return true;
  });
  await goto("#/features@gallery");
  await check("录屏反复拖动复用图像，进度无滞后",()=>{
    const clip=document.querySelector(".g75-clip"),control=clip.querySelector("input");
    const frames=[...clip.querySelectorAll(".g75-monitor img")];
    for(const t of [0,3,7,12,4,0]){
      control.value=t;
      control.dispatchEvent(new Event("input",{bubbles:true}));
      const current=clip.querySelector(".g75-monitor .is-frame img");
      if(current!==frames[Math.min(3,Math.floor(t/3))])return "帧不一致 "+t;
    }
    return frames.length===4&&frames.every(img=>img.isConnected&&img.hasAttribute("src"))&&
      !clip.querySelector(".g75-monitor").getAnimations({subtree:true}).length;
  });
  await check("无 morphdom 和 Web Animations 时仍能选片、查参数和切换视图", async()=>{
    window.morphdom=undefined;
    Element.prototype.animate=undefined;
    document.querySelector('[data-tour=view][data-value=list]').click();
    document.querySelector('[data-tour=photo][data-value=prism]').click();
    const img=document.querySelector(".tour-decode .art-prism img");
    img.loading="eager";
    await img.decode();
    return img.naturalWidth>0&&!!document.querySelector(".tour-grid.mode-list")&&
      !document.querySelector(".tour-moving,[data-motion-copy],img[data-tour-art]:not([src])");
  });
} finally { await closeBrowser(); }
