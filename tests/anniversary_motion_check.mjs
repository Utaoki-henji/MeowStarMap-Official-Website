#!/usr/bin/env node
/** node tests/anniversary_motion_check.mjs  通过 CDP 的触摸、鼠标和键盘输入测试两个渲染路径。 */
import assert from "node:assert/strict";
import { BASE_URL, closeBrowser, evaluate, launch, send, sleep, viewport } from "./browser_session.mjs";

const url = new URL("anniversary.html?nointro&nobloom", BASE_URL).href;
const touch = (type, ...touchPoints) => send("Input.dispatchTouchEvent", {type, touchPoints});
const wishVisible = () => evaluate("document.getElementById('wishMsg').classList.contains('vis')");
async function key(code) {
  const enter = code === "Enter";
  for (const type of ["keyDown", "keyUp"]) {
    await send("Input.dispatchKeyEvent", {
      type, key: enter ? "Enter" : " ", code, windowsVirtualKeyCode: enter ? 13 : 32,
      text: type === "keyDown" ? (enter ? "\r" : " ") : ""
    });
  }
}
async function openStage(webgl) {
  await launch({webgl});
  await viewport(390, 844);
  await send("Emulation.setTouchEmulationEnabled", {enabled: true, maxTouchPoints: 2});
  await send("Emulation.setEmulatedMedia", {features: [{name: "prefers-reduced-motion", value: "reduce"}]});
  await send("Page.addScriptToEvaluateOnNewDocument", {source: `
    localStorage.setItem("birthday.music",location.search.includes("shortcut")?"on":"off");
    // 某些 Chromium 即使关闭 GPU 仍有 WebGL，以同一页面的能力检测触发降级。
    if (!${webgl}) window.WebGLRenderingContext = undefined;
  `});
  await send("Page.navigate", {url});
  for (let i = 0; i < 200; i++) {
    if (await evaluate(`document.readyState === "complete" && ${webgl ?
      "!!window.__bday" : "!!document.getElementById('fallback2d')?.offsetWidth"}`)) {
      await evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true))))");
      return;
    }
    await sleep(60);
  }
  throw Error("蛋糕场景加载超时 " + await evaluate("JSON.stringify(window.__pageErrors)"));
}
async function gestures() {
  const p = await evaluate(`({
    x:innerWidth/2, y:(document.querySelector("#panel").getBoundingClientRect().bottom +
      document.querySelector(".bottom").getBoundingClientRect().top)/2, id:1
  })`);
  for (const expected of [true, false]) {
    await touch("touchStart", p);
    await touch("touchEnd");
    await sleep(320); // 包括触屏产生的兼容鼠标事件。
    assert.equal(await wishVisible(), expected, "单击蛋糕只应切换一次");
  }
  await touch("touchStart", {...p,x:8});
  await touch("touchEnd");
  assert.equal(await wishVisible(), false, "画布边角不是许愿热区");
  for (const release of ["touchEnd", "touchCancel"]) {
    await touch("touchStart", p);
    await touch("touchMove", {...p, x:p.x+42});
    await touch("touchMove", p);
    await touch(release);
    assert.equal(await wishVisible(), false, "拖回原位和取消不能误触许愿");
  }
  await touch("touchStart", p);
  await touch("touchStart", p, {...p, x:p.x+45, id:2});
  await touch("touchEnd");
  assert.equal(await wishVisible(), false, "双指不能误触许愿");
  for (const type of ["mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", {type, x:p.x, y:p.y, button:"left", clickCount:1});
  }
  assert.equal(await wishVisible(), true, "取消后鼠标仍可正常许愿");
  await evaluate("document.getElementById('hint').click()");
}
async function keyboard(webgl) {
  await evaluate("window.button = document.getElementById('hint'); button.focus()");
  for (const [code, show] of [["Enter",true],["Space",false]]) {
    await key(code);
    assert.equal(await wishVisible(), show);
    assert.equal(await evaluate(`document.activeElement===button && !!button.offsetWidth &&
      button.innerText.trim()===window.__i18n.t("${show ? "feedback.relight" : "feedback.hint"}")`), true,
      "许愿和点亮后按钮保留焦点，文案随状态变化");
  }
  // 在两种窄屏形态下切换长译文和书写方向，检查提示不推挤按钮或遮住工具栏。
  for (const [width,height,lang] of [[320,640,"fr"],[568,320,"ar"]]) {
    await viewport(width,height);
    await evaluate(`window.__i18n.changeLanguage("${lang}")`);
    await sleep(100);
    const top = await evaluate("button.getBoundingClientRect().top");
    await key("Enter");
    assert.equal(await wishVisible(), true);
    assert.equal(await evaluate(`(() => {
      const rect = button.getBoundingClientRect(), msg = document.getElementById("wishMsg").getBoundingClientRect();
      const panel = document.getElementById("panel").getBoundingClientRect();
      return Math.abs(rect.top-${top})<1 && rect.left>=0 && rect.right<=innerWidth &&
        msg.top>=0 && msg.bottom<=rect.top && msg.left>=0 && msg.right<=innerWidth &&
        (msg.bottom<=panel.top+parseFloat(getComputedStyle(document.getElementById("panel")).paddingTop) ||
          msg.top>panel.bottom) &&
        (${webgl} || getComputedStyle(document.getElementById("nogl")).visibility==="hidden");
    })()`), true, "提示和按钮不跳动、不重叠 " + lang);
    await key("Space");
  }
}

async function messageTimeout() {
  await send("Emulation.setEmulatedMedia", {features: []});
  await key("Enter");
  await sleep(1200);
  await key("Space");
  await sleep(55); // 在退出过渡中再次许愿。
  await key("Enter");
  await sleep(6100);
  assert.equal(await wishVisible(), true, "前一个提示的计时器不能提前结束新提示");
  await sleep(1300);
  assert.equal(await evaluate(`!document.getElementById('wishMsg').classList.contains('vis') &&
    getComputedStyle(document.getElementById('wishMsg')).visibility==='hidden' &&
    document.activeElement===button && button.innerText.trim()===window.__i18n.t("feedback.relight")`), true,
    "提示退场后仍可直接点亮蜡烛");
  await key("Space");
  assert.equal(await evaluate("button.innerText.trim()===window.__i18n.t('feedback.hint')"), true);
}

async function shortcut(webgl) {
  await viewport(320,640);
  await send("Emulation.setEmulatedMedia",{features:[]});
  await send("Page.navigate", {url:new URL("anniversary.html?shortcut&nobloom",BASE_URL).href});
  for(let i=0;i<100;i++){
    if(await evaluate("document.readyState==='complete' && !!window.__intro?.active && !!window.__music"))break;
    await sleep(50);
  }
  // 不播放声音，只统计页面实际请求的轨道。键盘启动，分别用触摸和键盘提前进入。
  await evaluate(`(() => {
    window.entered=0; window.tracks=[];
    addEventListener("birthday:entered",()=>entered++);
    const player=window.__music.sp;
    player.unlock=()=>{}; player.playing=()=>true; player.play=id=>tracks.push(id);
    window.__i18n.changeLanguage("fr");
    document.getElementById("iTap").focus();
  })()`);
  await key("Enter");
  await sleep(300);
  const p=await evaluate(`(() => {
    const go=document.getElementById("iGo"), rect=go.getBoundingClientRect();
    if(document.activeElement!==go || rect.left<0 || rect.right>innerWidth ||
       rect.height<44 || rect.bottom>innerHeight || !go.innerText.includes(window.__i18n.t('intro.enter')))return null;
    return {x:rect.left+rect.width/2,y:rect.top+rect.height/2,id:1};
  })()`);
  assert.ok(p,"六语入口可见并接续焦点");
  if(webgl)await key("Space");
  else { await touch("touchStart",p); await touch("touchEnd"); }
  for(let i=0;i<10 && await evaluate("window.__intro.active");i++)await sleep(50);
  assert.equal(await evaluate("window.__intro.active"),false,"按下进入按钮应立即触发退场");
  await evaluate("window.__intro.exit()");
  for(let i=0;i<120 && !(await evaluate("window.entered"));i++)await sleep(50);
  assert.deepEqual(await evaluate(`({
    entered,tracks,focus:document.activeElement.id,active:!!document.getElementById("intro"),
    blocked:document.getElementById("panel").inert || window.__introHold,webgl:!!window.__bday
  })`), {entered:1,tracks:["song3","song1"],focus:"hint",active:false,blocked:false,webgl});
  await key("Enter");
  assert.equal(await wishVisible(),true,"进入后可立即许愿");
}

async function frameTiming(webgl) {
  // 等按需重绘停稳再接管动画帧。只替换当前测试页的时钟，不向生产代码暴露控制开关。
  await send("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await evaluate(`new Promise(resolve => {
    window.realFrame = window.requestAnimationFrame;
    realFrame(()=>realFrame(()=>realFrame(()=>resolve(true))));
  })`);
  await evaluate(`(() => {
    const canvas=document.querySelector("${webgl ? "#stage canvas" : "#fallback2d"}");
    const pending=new Map();
    let t=0, seq=0, writes=0, dots=0;
    window.requestAnimationFrame=fn=>{ pending.set(++seq,fn);return seq; };
    window.cancelAnimationFrame=id=>pending.delete(id);
    const width=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,"width");
    Object.defineProperty(canvas,"width",{get:width.get,set(n){ writes++; width.set.call(this,n); }});
    const arc=CanvasRenderingContext2D.prototype.arc;
    CanvasRenderingContext2D.prototype.arc=function(...args){
      if(this.canvas===canvas && args[2]!==3.5)dots++;
      return arc.apply(this,args);
    };
    window.step=(ms,count=1)=>{
      while(count--){
        t+=ms; dots=0;
        const frame=[...pending.values()];pending.clear();
        for(const run of frame)run(t);
      }
      return {dots,writes,width:canvas.width,css:canvas.clientWidth};
    };
  })()`);
  await send("Emulation.setEmulatedMedia",{features:[]});
  await evaluate("new Promise(r=>realFrame(()=>realFrame(()=>r(true))))");
  const initial=await evaluate("step(0)");
  assert.equal(initial.width,initial.css,"1x 渲染初始分辨率");
  const stable=await evaluate(`(() => {
    for(let i=0;i<15;i++)dispatchEvent(new Event("resize"));
    return step(16);
  })()`);
  assert.equal(stable.writes,0,"相同尺寸的布局通知不重建画布");
  if(webgl) {
    const slow=await evaluate("step(450,7)");
    assert.ok(slow.width<initial.width && slow.css===initial.css && slow.writes===1,
      "持续慢帧降低光栅分辨率，不改变舞台大小");
    return;
  }
  for(const hz of [120,30]){
    await evaluate(`(() => {
      const hint=document.getElementById("hint");
      if(hint.classList.contains("relight"))hint.click();
      hint.click();hint.click();hint.click();
    })()`);
    assert.equal((await evaluate(`step(1000/${hz},${hz})`)).dots,120,"重触发只保留最新一轮粒子");
    assert.equal((await evaluate(`step(1000/${hz},${Math.ceil(hz*1.2)})`)).dots,0,"不同刷新率下粒子按时消失");
  }
}

for (const webgl of [false,true]) {
  const name = webgl ? "WebGL" : "2D";
  try {
    await openStage(webgl);
    await gestures();
    console.log("PASS", name, "单次触摸、边界命中、拖动、取消与多指");
    await keyboard(webgl);
    console.log("PASS", name, "键盘焦点、提示位置和多语窄屏");
    if (!webgl) {
      await messageTimeout();
      console.log("PASS 共用提示中断和自动退场");
    }
    assert.deepEqual(await evaluate("window.__pageErrors"), []);
    await shortcut(webgl);
    console.log("PASS", name, "提前进入、焦点交接与单次音轨切换");
    await frameTiming(webgl);
    console.log("PASS", name, webgl ? "合并布局、持续慢帧降级" : "合并布局、30/120 Hz 粒子寿命");
    assert.deepEqual(await evaluate("window.__pageErrors"), []);
  } catch (err) {
    console.error("FAIL", name, err);
    process.exitCode = 1;
  } finally {
    await closeBrowser();
  }
}
