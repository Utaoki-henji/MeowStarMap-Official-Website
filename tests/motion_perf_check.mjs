// node tests/motion_perf_check.mjs --target site|single [--budget]
// 仅用于同一台机器比较。帧间隔取自 rAF 回调，不能代替设备上的实际合成帧率。
import assert from "node:assert/strict";
import {argv,launch,closeBrowser,send,evaluate,viewport,goto,sleep,target} from "./browser_session.mjs";

const run=(fn,...args)=>evaluate("("+fn+")(..."+JSON.stringify(args)+")");

async function measure(selector,key,values){
  return run(async(sel,key,values)=>{
    const root=document.querySelector(sel);
    root.scrollIntoView({block:"center",behavior:"instant"});
    await document.fonts.ready;
    const frame=()=>new Promise(requestAnimationFrame);
    await frame();await frame();
    const samples=[],dispatch=[];
    for(const value of values){
      const control=root.querySelector('[data-tour="'+key+'"][data-value="'+value+'"],[data-g75-select="'+key+'"]');
      let last=await frame();
      const begin=performance.now();
      if(control instanceof HTMLSelectElement){
        control.value=value;
        control.dispatchEvent(new Event("change",{bubbles:true}));
      }else control.click();
      dispatch.push(performance.now()-begin);
      for(let i=0;i<20;i++){
        const now=await frame();
        samples.push(now-last);
        last=now;
      }
    }
    const p=(arr,n)=>+arr.sort((a,b)=>a-b)[Math.ceil(n*arr.length)-1].toFixed(2);
    return {samples:samples.length,p50:p(samples,.5),p95:p(samples,.95),
      over50:samples.filter(x=>x>=50).length,dispatchMedian:p(dispatch,.5)};
  },selector,key,values);
}
try{
  await launch();
  await send("Page.addScriptToEvaluateOnNewDocument",{source:`
    window.__cls=0;
    let score=0, first=-Infinity, prev=-Infinity;
    new PerformanceObserver(entries=>{
      for(const {startTime:t,hadRecentInput,value} of entries.getEntries()){
        if(hadRecentInput)continue;
        if(t-prev>=1000||t-first>=5000){first=t;score=0;}
        prev=t;score+=value;
        window.__cls=Math.max(window.__cls,score);
      }
    }).observe({type:'layout-shift',buffered:true});
  `});
  for(const width of [1440,390]){
    await viewport(width,width===390?844:900);
    await send("Page.navigate",{url:"about:blank"});
    await goto("#/");
    await evaluate("document.fonts.ready.then(()=>true)");
    await sleep(1050);
    const cls=await evaluate("window.__cls");
    await goto("#/features");
    await sleep(320);
    const finder=await measure(".guide-browser","findGroup",["photo","create","share","desktop","plugins","developer","library"]);
    await goto("#/features@gallery");
    await sleep(320);
    const gallery=await measure(".tour-gallery","view",["list","grid","timeline","waterfall","grid","timeline","list","waterfall"]);
    const size=await measure(".tour-gallery","gSize",["large","small","medium","large","medium","small","large","medium"]);
    await goto("#/features@plugins");
    await sleep(300);
    const plugins=await measure(".tour-market","group",["tools","create","record","share","organize","tools","share","record"]);
    await sleep(440);
    const leftovers=await evaluate('document.querySelectorAll(".photo-bridge,.photo-arriving,.tour-moving,[data-motion-copy],.ios-ghost,.shot-prior,.guide-cover[aria-busy],.appearance-fade").length');
    assert.equal(leftovers,0);
    assert.deepEqual(await evaluate("window.__pageErrors"),[]);
    console.log(JSON.stringify({target,width,cls,finder,gallery,size,plugins,leftovers}));
    if(argv.includes("--budget")){
      assert.ok(cls<=.05,"首页 CLS 超过 0.05");
      for(const [name,stats] of Object.entries({finder,gallery,size,plugins})){
        assert.ok(stats.p95<=20,`${name} P95 ${stats.p95} ms，请在空闲的 60 Hz 环境下复核帧间隔`);
      }
    }
  }
}finally{await closeBrowser();}
