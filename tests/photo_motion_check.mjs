// R77 以实际滚动、图片请求、触摸序列验证照片和截图的连续性。
import assert from "node:assert/strict";
import {launch, closeBrowser, send, evaluate, viewport, goto, sleep, target} from "./browser_session.mjs";

const run = (fn,...args) => evaluate("("+fn+")(..."+JSON.stringify(args)+")");
const click = selector => run(s=>document.querySelector(s).click(),selector);
const touch = (type, ...touchPoints) => send("Input.dispatchTouchEvent",{type,touchPoints});
async function wait(fn) {
  for(let i=0;i<100;i++){
    if(await run(fn))return;
    await sleep(45);
  }
  throw new Error("等待超时 "+fn);
}
async function pass(name) {
  assert.deepEqual(await evaluate("window.__pageErrors"),[]);
  console.log("PASS",target,name);
}
async function reduce(on){
  await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:on?"reduce":"no-preference"}]});
  await run(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))));
}
async function bridge(width,key) {
  await viewport(width, width===390?844:900);
  await send("Page.navigate",{url:"about:blank"});
  await goto("#/@gallery");
  const result=await run(async k=>{
    const grid=document.querySelector(".tour-grid");
    const tile=grid.querySelector('[data-photo="'+k+'"]');
    tile.querySelector(".g75-photo").click();
    grid.scrollIntoView({block:"center",behavior:"instant"});
    const img=tile.querySelector("img");
    await img.decode();
    const old=tile.getBoundingClientRect();
    const changed=new Promise(r=>addEventListener("hashchange",r,{once:true}));
    document.querySelector(".tour-foot a").click();
    await changed;
    const layer=document.querySelector(".photo-bridge");
    if(!layer)return "没有生成共享图层";
    const moves=layer.getAnimations({subtree:true});
    for(const a of moves){a.pause();a.currentTime=0;}
    const before=layer.getBoundingClientRect(),dest=document.querySelector(".tour-decode>.tour-photo");
    const sameCenter=(a,b)=>Math.abs(a.x+a.width/2-b.x-b.width/2)<1&&Math.abs(a.y+a.height/2-b.y-b.height/2)<1;
    if(!sameCenter(old,before)||!layer.inert||layer.querySelector("img").src!==img.currentSrc)return "起点或图片不一致";
    if(getComputedStyle(layer).pointerEvents!=="none")return "临时层会拦截输入";
    for(const a of moves)a.currentTime=a.effect.getTiming().duration;
    return moves.length===2&&sameCenter(layer.getBoundingClientRect(),dest.getBoundingClientRect());
  },key);
  assert.equal(result,true);
  await reduce(true);
  assert.ok(await run(()=>!document.querySelector(".photo-bridge,.photo-arriving")));
  await run(()=>history.back());
  await wait(()=>location.hash==="#/@gallery");
  assert.ok(await run(()=>!document.querySelector(".photo-bridge,.tour-moving")));
  await reduce(false);
  await pass(width+"px 图库到参数的图片、裁切中心与中断清理");
  const transferred=await run(async()=>{
    const changed=new Promise(r=>addEventListener("hashchange",r,{once:true}));
    document.querySelector('#gallery a[href="#/features@gallery"]').click();
    await changed;
    return !!document.querySelector(".tour-grid .tour-moving");
  });
  assert.ok(transferred,"功能页应接续首页图库布局");
  await wait(()=>!document.querySelector(".tour-moving,[data-motion-copy]"));
  await pass(width+"px 两套图库复用布局过渡并清理");
}
async function swipe(dy,release="touchEnd"){
  const point=y=>({id:1,x:168,y:400+y});
  await touch("touchStart",point(0));
  for(let i=1;i<=6;i++){
    await touch("touchMove",point(i*dy/6));
    await sleep(20);
  }
  const delta=await run(()=>{
    const r=document.querySelector("dialog").getBoundingClientRect();
    return r.y+r.height/2-innerHeight/2;
  });
  await touch(release);
  return delta;
}
try {
  await launch();
  await viewport(1440,900);
  await goto("#/");
  const marker=await run(async()=>{
    const dots=document.querySelectorAll("#lp-nav .lp-thdot");
    const ring=document.querySelector(".palette-ring");
    const switchTo=(n,t)=>{
      dots[n].click();
      const anim=ring.getAnimations()[0];
      anim.pause();anim.currentTime=t;
      return ring.getBoundingClientRect().left;
    };
    const x=switchTo(3,50),next=switchTo(1,0);
    dots[0].click();
    await Promise.allSettled(ring.getAnimations().map(a=>a.finished));
    return Math.abs(x-next)<1&&dots[0].contains(ring)&&document.querySelectorAll(".palette-ring").length===1;
  });
  assert.ok(marker);
  await wait(()=>!document.querySelector(".appearance-fade"));
  await pass("配色指示圈中途折返，背景过渡结束后清理");
  await wait(()=>document.querySelector(".tour-shot img").naturalWidth>0);
  await click('[data-tour=screen][data-value=selection]');
  await wait(()=>!!document.querySelector(".shot-prior")?.getAnimations().length);
  await click('[data-tour=screen][data-value=camera]');
  await click('[data-tour=screen][data-value=gallery]');
  await wait(()=>!document.querySelector(".shot-prior,.shot-error,.tour-shot[aria-busy]"));
  assert.ok(await run(()=>document.querySelectorAll(".tour-shot img").length===1&&
    document.querySelector(".tour-shot img").dataset.tourArt==="gallery"));
  await pass("截图交叠中快速折返只留下最终选择");
  await bridge(1440,"dusk");
  await bridge(390,"bloom");
  await viewport(390,844);
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
  await goto("#/");
  await wait(()=>document.querySelector(".tour-shot img").naturalWidth>0);
  if(target==="site"){
    await send("Network.enable");
    await send("Network.setCacheDisabled",{cacheDisabled:true});
    const block=urls=>send("Network.setBlockedURLs",{urls});
    await block(["*selection.webp*"]);
    await click('[data-tour=screen][data-value=selection]');
    await wait(()=>!!document.querySelector(".tour-shot.shot-error"));
    assert.ok(await run(()=>document.querySelector(".tour-shot .shot-prior")?.naturalWidth>0 &&
      document.querySelector(".shot-retry").textContent.includes("重试")));
    await block([]);
    await click(".tour-shot");
    await wait(()=>!document.querySelector(".shot-prior,.shot-error,[aria-busy=true].tour-shot")&&
      document.querySelector(".tour-shot img").naturalWidth>0);
    await pass("拦截真实文件后保留旧图，原地重试切入新图");
    await click('[data-tour=screen][data-value=gallery]');
    await wait(()=>!document.querySelector(".shot-prior")&&document.querySelector(".tour-shot img").naturalWidth>0);
    await block(["*tour/gallery.webp*"]);
    await click(".tour-shot");
    await wait(()=>!!document.querySelector("dialog.shot-error .shot-retry"));
    assert.ok(await run(()=>document.querySelector(".tour-preview").naturalWidth>0));
    await block([]);
    await click("dialog .shot-retry");
    await wait(()=>!document.querySelector(".tour-preview,dialog.shot-error")&&document.querySelector("dialog img")?.naturalWidth>0);
    assert.ok(await run(()=>document.activeElement===document.querySelector("dialog button")));
    await click("dialog button");
    await wait(()=>!document.querySelector("dialog"));
    await pass("高清图失败时缩略图可见，重试后焦点仍在模态内");
  }
  await click(".tour-shot");
  await sleep(500);
  assert.ok(await swipe(92,"touchCancel")>70,"拖动应跟随手指");
  await sleep(350);
  assert.ok(await run(()=>!!document.querySelector("dialog[open]:not(.dragging)")&&getComputedStyle(document.querySelector("dialog")).transform==="none"));
  assert.ok(await swipe(150)>128);
  await wait(()=>!document.querySelector("dialog"));
  assert.ok(await run(()=>document.activeElement.matches(".tour-shot")&&getComputedStyle(document.body).overflow!=="hidden"));
  await pass("下拉大图取消复位，释放后关闭并归还焦点");
  await reduce(true);
  await click(".tour-shot");
  assert.ok(Math.abs(await swipe(140))<1);
  await wait(()=>!document.querySelector("dialog"));
  await pass("低动效下手势保持静止且可关闭");
  await reduce(false);
  await goto("#/download");
  const copy=await run(async()=>{
    let value;
    Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async text=>{value=text;}}});
    const [btn,other]=document.querySelectorAll(".mirror-copy");
    btn.click();await Promise.resolve();
    const success=value==="4jae"&&btn.classList.contains("copied");
    navigator.clipboard.writeText=async()=>{throw new Error("denied")};
    other.click();await Promise.resolve();
    return success&&getSelection().toString()==="y7t9"&&!other.classList.contains("copied")&&
      document.querySelectorAll("[data-notice=copy]").length===1;
  });
  assert.ok(copy);
  await pass("提取码复制成功及权限不足时手动复制");
} finally { await closeBrowser(); }
