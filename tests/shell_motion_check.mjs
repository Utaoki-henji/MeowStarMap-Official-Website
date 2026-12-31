// R76–77 主站衔接。node tests/shell_motion_check.mjs --target single|site
import { launch, closeBrowser, evaluate, viewport, goto, send, sleep } from "./browser_session.mjs";

async function check(name, fn) {
  const result = await evaluate(`Promise.race([(${fn})(),new Promise(r=>setTimeout(()=>r("等待状态超时"),6000))])`);
  if (result === true) console.log("PASS", name);
  else {
    console.error("FAIL", name, result);
    process.exitCode = 1;
  }
}

async function activate(selector) {
  await evaluate(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  for(const type of ["keyDown","keyUp"]){
    await send("Input.dispatchKeyEvent",{type,key:"Enter",code:"Enter",windowsVirtualKeyCode:13,text:type==="keyDown"?"\r":""});
  }
  await sleep(100);
}

try {
  await launch();
  await viewport(1440);
  await goto("#/features");
  await check("同级页面前进、后退与反向直达的标题方向", async () => {
    const secondary=[];
    const move = act => new Promise(resolve => {
      addEventListener("hashchange", () => {
        const el = document.querySelector(".pg-hero h1,.tour-index h1");
        const next=document.querySelector(".tour-index .guide-browser,.pg-hero+.pg-sec>:first-child");
        secondary.push(next?.getAnimations().some(a=>a.effect.getTiming().delay>0));
        const path = el.getAnimations().map(a=>a.effect.getKeyframes()[0].translate).find(Boolean);
        resolve(Math.sign(parseFloat(path)));
      }, {once:true});
      act();
    });
    const directions = [
      await move(()=>location.hash="#/privacy"), await move(()=>history.back()),
      await move(()=>history.forward()), await move(()=>location.hash="#/features")
    ];
    return directions.join()==="1,-1,1,-1"&&secondary.every(Boolean)||{directions,secondary};
  });
  await activate('.tour-index a[href$="@decoder"]');
  await check("键盘从功能目录跳到照片参数后，焦点落在目标标题",()=>{
    const heading=document.querySelector("#decoder h2");
    return document.activeElement===heading&&heading.getBoundingClientRect().top>=52&&heading.getBoundingClientRect().top<innerHeight;
  });
  for(const type of ["keyDown","keyUp"]){
    await send("Input.dispatchKeyEvent",{type,key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
  }
  await check("标题后的 Tab 进入当前章节，不跳回页首",()=>!!document.activeElement.closest("#decoder"));
  await goto("#/features");
  await sleep(220);
  const point=await evaluate(`(async()=>{
    await document.fonts.ready;
    const r=document.querySelector('.tour-index a[href$="@import"]').getBoundingClientRect();
    window.stoppedAt=0;
    window.addEventListener("scroll",function interrupt(){
      if(scrollY<=0)return;
      removeEventListener("scroll",interrupt);
      window.stoppedAt=scrollY;
      window.dispatchEvent(new WheelEvent("wheel",{deltaY:20}));
    });
    return {x:r.x+r.width/2,y:r.y+r.height/2};
  })()`);
  async function jump(){
    const {x,y}=point;
    for(const type of ["mousePressed","mouseReleased"]){
      await send("Input.dispatchMouseEvent",{type,x,y,button:"left",clickCount:1});
    }
    await sleep(370);
  }
  await jump();
  await check("鼠标短程点击有中间帧，滚轮接管后无迟到滚动",()=>{
    const end=scrollY+document.getElementById("import").getBoundingClientRect().top-52;
    return location.hash==="#/features@import"&&scrollY===window.stoppedAt&&scrollY>0&&scrollY<end-2||
      {hash:location.hash,stopped:window.stoppedAt,y:scrollY,end};
  });
  await evaluate('window.scrollTo({top:0,behavior:"instant"})');
  await jump();
  await check("中断后复点同一章节仍可精确落位",()=>Math.abs(document.getElementById("import").getBoundingClientRect().top-52)<2);
  await goto("#/faq");
  await activate('.pg-faq-toc a[href$="faq-g-plugins"]');
  await check("键盘从 FAQ 目录跳转后，焦点跟随标题",()=>document.activeElement===document.querySelector("#faq-g-plugins h2"));
  await goto("#/faq");
  await check("后退恢复 FAQ 之前的展开项和阅读位置，继续前进也保留位置",async()=>{
    const move=act=>new Promise(resolve=>{
      addEventListener("hashchange",()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)),{once:true});
      act();
    });
    await document.fonts.ready;
    const answer=()=>document.querySelectorAll(".pg-faq-item")[3];
    answer().open=true;
    window.scrollTo({top:720,behavior:"instant"});
    await move(()=>location.hash="#/features");
    window.scrollTo({top:1260,behavior:"instant"});
    await move(()=>history.back());
    const faq={y:scrollY,open:answer().open};
    await move(()=>history.forward());
    return Math.abs(faq.y-720)<2&&faq.open&&Math.abs(scrollY-1260)<2||{faq,y:scrollY};
  });
  await goto("#/dev/d-host");
  await check("后退恢复工作区筛选，换语和新入口互不串值",async()=>{
    const filter=()=>document.querySelector("[data-dev-filter]");
    const move=act=>new Promise(resolve=>{addEventListener("hashchange",resolve,{once:true});act();});
    filter().value="NoSuchDocument";
    filter().dispatchEvent(new Event("input",{bubbles:true}));
    await move(()=>location.hash="#/faq");
    await move(()=>history.back());
    const restored=filter().value==="NoSuchDocument"&&!!document.querySelector(".flt-empty");
    window.__i18n.set("en",false);
    for(let i=0;i<100&&document.documentElement.lang!=="en";i++)await new Promise(r=>setTimeout(r,20));
    const translated=filter().value==="NoSuchDocument"&&!!document.querySelector(".flt-empty");
    window.__i18n.set("zh",false);
    await move(()=>location.hash="#/faq");
    await move(()=>location.hash="#/dev/d-host");
    return restored&&translated&&!filter().value&&!document.querySelector(".flt-empty")||{restored,translated,filter:filter().value};
  });
  // doc019 正文包含“加载中换图”，用页面状态判断文档是否就绪。
  await goto("#/dev/d-motion/doc019");
  await check("直达交互动效文档后正文可读，侧栏选中当前文档", () =>
    !!document.querySelector(".doc-article") && document.querySelector('#sidebar a[aria-current="page"]')?.hash === location.hash
  );
  await goto("#/dev/d-host/doc012");
  await check("中文目录复点回到相同位置，保留正文和历史，桌面与移动目录同步", async () => {
    const item=document.querySelectorAll(".doc-toc a")[1];
    const id=decodeURIComponent(item.hash.split("@")[1]);
    const heading=document.getElementById(id);
    await document.fonts.ready;
    const step=()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    const change=new Promise(resolve=>addEventListener("hashchange",resolve,{once:true}));
    item.click();await change;await step();
    const first=heading.getBoundingClientRect().top, count=history.length;
    window.scrollTo({top:0,behavior:"instant"});
    await step();
    item.click();await step();
    const last=heading.getBoundingClientRect().top;
    const current=[...document.querySelectorAll('.doc-toc [aria-current],.doc-toc-m [aria-current]')];
    return heading.isConnected && count===history.length && Math.abs(first-last)<2 && last>=51 && last<120 &&
      current.length===2 && current.every(a=>a.hash===item.hash) && !!document.querySelector('#sidebar a.active[aria-current="page"]') ||
      {first,last,links:current.map(a=>a.hash),errors:window.__pageErrors};
  });
  await check("上一篇沿文档顺序反向进入，侧栏选中同步", async () => {
    const move=act=>new Promise(resolve=>{
      addEventListener("hashchange",()=>{
        const link=document.querySelector('#sidebar a[aria-current="page"]');
        const first=document.querySelector(".wrap h1").getAnimations()[0]?.effect.getKeyframes()[0];
        resolve(link?.hash===location.hash && Math.sign(parseFloat(first?.translate)));
      },{once:true});
      act();
    });
    const next=await move(()=>document.querySelector(".pager .next").click());
    const prev=await move(()=>document.querySelector(".pager a").click());
    return next===1 && prev===-1 || {next,prev};
  });
  await activate('.doc-toc a:nth-of-type(2)');
  await check("键盘选择文档目录时焦点落在目标标题",()=>{
    const el=document.activeElement;
    return el.matches(".doc-article :is(h2,h3,h4)") && el.id===decodeURIComponent(location.hash.split("@")[1]) &&
      el.getBoundingClientRect().top>=52 || {tag:el.tagName,id:el.id,hash:location.hash};
  });
  await viewport(390,844);
  await sleep(240);
  await check("展开途中接管抽屉，指针取消后复位", async () => {
    const drawer=document.getElementById("sidebar"),mask=document.getElementById("mask");
    document.getElementById("burger").click();
    const pointer=(type,clientX)=>drawer.dispatchEvent(new PointerEvent(type,{clientX,clientY:144,
      pointerId:21,pointerType:"touch",isPrimary:true,bubbles:true}));
    for(const a of [...drawer.getAnimations(),...mask.getAnimations()]){ a.pause(); a.currentTime=32; }
    const left=drawer.getBoundingClientRect().left,alpha=+getComputedStyle(mask).opacity;
    pointer("pointerdown",100);pointer("pointermove",90);
    const delta=drawer.getBoundingClientRect().left-left,fade=+getComputedStyle(mask).opacity-alpha;
    pointer("pointercancel",90);
    await new Promise(r=>setTimeout(r,400));
    const rest=!drawer.style.transform && !mask.style.opacity && document.body.classList.contains("sb-open");
    mask.click();
    return delta>=-11 && delta<=0 && Math.abs(fade)<.08 && rest || {delta,fade,rest};
  });
  await goto("#/");
  await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
  await evaluate('document.querySelector("#lp-nav-toggle").click()');
  await sleep(310);
  const start=await evaluate(`(()=>{
    const panel=document.querySelector("#lp-nav-pages"),r=panel.getBoundingClientRect();
    window.dragPath=[];
    document.addEventListener("pointermove",()=>{
      if(!panel.classList.contains("spatial-dragging"))return;
      const [x,y=0]=panel.style.translate.split(" ").map(parseFloat);
      window.dragPath.push({x,y});
    });
    return {x:r.x+r.width*.73,y:r.y+r.height*.5,id:1};
  })()`);
  const touch=(type,dx)=>send("Input.dispatchTouchEvent",{type,touchPoints:dx==null?[]:[{...start,x:start.x+dx}]});
  await touch("touchStart",0);
  for(const dx of [-16,-32,-48,-64,-80,-96,-72,-48,-24,-8]){
    await touch("touchMove",dx);await sleep(22);
  }
  await touch("touchEnd");
  await sleep(280);
  await check("真实多段横滑跟手，折返后复位且无垂直跳动",()=>{
    const btn=document.querySelector("#lp-nav-toggle"), path=window.dragPath;
    const open=btn.getAttribute("aria-expanded")==="true";
    if(open)btn.click();
    const min=path.findIndex(p=>p.x===Math.min(...path.map(q=>q.x)));
    return open&&path.length>=6&&min>=2&&min<path.length-1&&path.at(-1).x>-18&&path.every(({x,y},i)=>
      x<=0&&Math.abs(y)<1&&(!i||(i<=min?x<=path[i-1].x:x>=path[i-1].x)))||{open,path};
  });
  await send("Emulation.setTouchEmulationEnabled",{enabled:false});
  await sleep(240);
  await check("切换浮层时原面板退场，快速折返只留一个可交互菜单",async()=>{
    const nav=document.getElementById("lp-nav-toggle"),look=document.querySelector("#lp-nav .look-btn");
    const first=document.getElementById("lp-nav-pages"),second=document.getElementById("look-menu");
    nav.click();
    await new Promise(r=>setTimeout(r,270));
    look.click();
    const fading=first.inert && first.classList.contains("ios-ghost") && !second.hidden && !second.inert;
    nav.click();
    const back=!first.inert && nav.getAttribute("aria-expanded")==="true" && second.hidden;
    await new Promise(r=>setTimeout(r,300));
    nav.click();
    return fading && back && !second.inert && !second.classList.contains("ios-ghost") || {fading,back};
  });
  await check("通知替换、先后到期不会让其余条目跳位",async()=>{
    const wait=t=>new Promise(r=>setTimeout(r,t));
    const first=window.__toast("保留",{duration:1500});
    window.__toast("短",{key:"state",duration:1000});
    await wait(300);
    const y=()=>first.getBoundingClientRect().top;
    const start=y(),last=window.__toast("多行提示".repeat(16),{key:"state",duration:360});
    const shift=y()-start;
    for(let i=0;i<100&&last.isConnected;i++)await wait(16);
    const moving=!!first.getAnimations().length;
    for(let i=0;i<100&&first.isConnected;i++)await wait(20);
    return Math.abs(shift)<2 && moving && !first.isConnected && !document.querySelector("#toast>*") ||
      {shift,moving,remaining:document.getElementById("toast").childElementCount};
  });
  await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await check("低动效切层与通知立即落位",async()=>{
    const toggle=document.getElementById("lp-nav-toggle");
    toggle.click();toggle.click();
    const el=window.__toast("1",{duration:80});
    await new Promise(r=>setTimeout(r,140));
    return !el.isConnected && !document.querySelector(".ios-ghost,.spatial-dragging") &&
      !window.__pageErrors.length || window.__pageErrors;
  });
  await goto("#/dev/d-host/doc012");
  await check("RTL 下移动目录复点支持低动效，正文与抽屉各自保持方向",async()=>{
    window.__i18n.set("ar",false);
    for(let i=0;i<100&&document.documentElement.lang!=="ar";i++)await new Promise(r=>setTimeout(r,30));
    const menu=document.querySelector(".doc-toc-m"), link=menu.querySelectorAll("a")[1];
    menu.open=true;
    await document.fonts.ready;
    const changed=new Promise(resolve=>addEventListener("hashchange",resolve,{once:true}));
    link.click();await changed;
    window.scrollTo({top:0,behavior:"instant"});link.click();
    const heading=document.getElementById(decodeURIComponent(link.hash.split("@")[1]));
    const y=heading.getBoundingClientRect().top;
    const drawer=document.getElementById("sidebar");
    document.getElementById("burger").click();
    const x=drawer.getBoundingClientRect().right;
    const ok=getComputedStyle(drawer).direction==="rtl" && getComputedStyle(heading).direction==="ltr" &&
      Math.abs(x-innerWidth)<1 && y>=51 && y<120 && !heading.getAnimations().length && !drawer.getAnimations().length;
    document.getElementById("mask").click();
    return ok&&menu.open&&!window.__pageErrors.length || {x,y,errors:window.__pageErrors};
  });
} finally {
  await closeBrowser();
}
