// 在真实页面测量按下、切换、折返和收尾时的几何位置。支持 --target single|site。
import assert from 'node:assert/strict';
import {launch, closeBrowser, send, evaluate, viewport, goto, sleep, target} from './browser_session.mjs';

const run=(fn,...args)=>evaluate('('+fn+')(...'+JSON.stringify(args)+')');
async function check(label,fn,...args){
  const result=await run(fn,...args);
  assert.equal(result,true,label+' '+JSON.stringify(result));
  assert.deepEqual(await evaluate('window.__pageErrors'),[]);
  console.log('PASS',target,label);
}

try {
  await launch();
  await viewport(1440,900);
  if(target==='site'){
    await goto('#/features');
    await check('按下图库入口提前准备当前照片，导航和其他区域的懒加载保持原状',async()=>{
      const link=document.querySelector('.tour-index nav a[href$="@gallery"]');
      const images=[...document.querySelectorAll('.tour-grid img')];
      const press=ctrlKey=>link.dispatchEvent(new PointerEvent('pointerdown',{
        pointerType:'mouse',isPrimary:true,button:0,bubbles:true,ctrlKey
      }));
      press(true);
      if(images.some(img=>img.loading!=='lazy'))return '组合键不应预取';
      const before=scrollY;
      press(false);
      for(let n=0;n<50&&!images.every(img=>img.naturalWidth);n++)await new Promise(r=>setTimeout(r,20));
      return images.every(img=>img.naturalWidth>0)&&scrollY===before&&location.hash==='#/features'&&
        [...document.querySelectorAll('#gallery-player img')].every(img=>img.loading==='lazy')||
        images.map(img=>[img.loading,img.naturalWidth]);
    });
    await send('Page.navigate',{url:'about:blank'});
  }
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    document.addEventListener('msm:view',()=>requestAnimationFrame(()=>{
      const shot=document.querySelector('.tour-show .tour-shot');
      const trigger=document.querySelector('.tour-actions .lp-dl-btn');
      if(!shot||!trigger)return;
      function sample(){
        return [shot,trigger].flatMap(el=>{
          const b=el.getBoundingClientRect();
          return [b.left,b.top,b.width,b.height];
        });
      }
      const before=sample();
      trigger.dispatchEvent(new PointerEvent('pointerdown',{pointerType:'mouse',bubbles:true}));
      trigger.focus({preventScroll:true});
      window.__pressFrames=[before,sample()];
    }),{once:true});
  `});
  await goto('#/');
  await check('首屏刚出现即按下下载选项，截图与点击目标均不跳位',()=>{
    const [a,b]=window.__pressFrames;
    return a.every((x,i)=>Math.abs(x-b[i])<1)&&document.activeElement.matches('.lp-dl-btn')||[a,b];
  });
  await goto('#/features');
  for(const width of [1440,390]){
    await viewport(width,width===390?844:900);
    await check(width+'px 版本切换时菜单保持原位，章节跟随目录，折返沿用当前帧',async()=>{
      const guide=document.querySelector('.tour-index');
      const pick=(key,val)=>guide.querySelector('[data-tour="'+key+'"][data-value="'+val+'"]');
      const select=val=>pick('findStage',val);
      pick('findMode','releases').click();
      select('extra').click();
      await document.fonts.ready;
      await new Promise(r=>setTimeout(r,420));
      select('planned').scrollIntoView({block:'center',behavior:'instant'});
      const read=()=>[select('planned'),guide.querySelector('nav')].map(el=>el.getBoundingClientRect().top);
      const seek=t=>{
        for(const a of guide.getAnimations({subtree:true})){
          if(a.constructor!==Animation)continue;
          if(t===null)a.finish();
          else{a.pause();a.currentTime=t;}
        }
        return read();
      };
      const start=read();
      select('planned').click();
      const first=seek(0),mid=seek(58);
      select('extra').click();
      const reverse=seek(0),end=seek(null);
      await new Promise(requestAnimationFrame);
      const near=(x,y)=>Math.abs(x-y)<1.5;
      return [first,mid,reverse,end].every(v=>near(v[0],start[0]))&&near(start[1],first[1])&&mid[1]<first[1]-5&&
        near(mid[1],reverse[1])&&near(end[1],start[1])&&document.activeElement===select('extra')&&
        !!guide.querySelector('[data-topic=editor]')||{start,first,mid,reverse,end};
    });
  }
  await viewport(1440,900);
  await check('任务封面等新图解码，快速切组时保留当前操作和正确链接',async()=>{
    const q=s=>document.querySelector(s);
    const choose=(key,val)=>q('[data-tour='+key+'][data-value="'+val+'"]').click();
    choose('findMode','tasks');
    const cover=q('.guide-cover');
    await cover.querySelector('img').decode();
    const old=cover.querySelector('img');
    choose('findGroup','photo');
    const fresh=cover.querySelector('img[data-tour-art=dusk]');
    if(!old.isConnected||!fresh)return '新图就绪前旧图已消失';
    await fresh.decode();
    await new Promise(requestAnimationFrame);
    const blending=cover.getAnimations({subtree:true}).some(a=>a.effect.getKeyframes().some(f=>f.opacity==='0'));
    for(const v of ['create','library','share','create'])choose('findGroup',v);
    await cover.querySelector('[data-tour-art=prism]').decode();
    await new Promise(r=>setTimeout(r,440));
    return blending&&document.activeElement.dataset.value==='create'&&cover.querySelectorAll('img').length===1&&
      !!cover.querySelector('[data-tour-art=prism]')&&!!q('.guide-list [data-topic=editor]')&&
      !q('.guide-list [data-topic=history]')||{blending,pictures:cover.querySelectorAll('img').length};
  });
  await goto('#/features@topic-video');
  await check('放映复用录屏图片，连按上一张从当前混合比例折返，拖动立即接管',async()=>{
    const root=document.querySelector('.g75-clip');
    const pick=(key,v)=>root.querySelector('[data-tour="'+key+'"][data-value="'+v+'"]').click();
    const monitor=root.querySelector('.g75-monitor');
    const imgs=[...monitor.querySelectorAll('img')];
    await Promise.all(imgs.map(img=>img.decode()));
    const seek=ms=>{
      for(const a of monitor.getAnimations({subtree:true})){a.pause();a.currentTime=ms;}
      const layers=imgs.map(img=>getComputedStyle(img.parentElement));
      return Number(layers[0].zIndex)>0?Number(layers[0].opacity):1-Number(layers[1].opacity);
    };
    pick('gMedia','slides');
    await Promise.allSettled(root.getAnimations({subtree:true}).map(a=>a.finished));
    pick('gStep','next');
    if(!imgs.every(img=>img.isConnected))return '图片被重新创建';
    const start=seek(0),middle=seek(58);
    pick('gStep','prev');
    const reverse=seek(0);
    const counter=monitor.querySelector('bdi').textContent;
    pick('gStep','next');pick('gStep','next');
    pick('gMedia','video');
    const track=root.querySelector('input');
    track.value=12;
    track.dispatchEvent(new Event('input',{bubbles:true}));
    return start===1&&middle>0&&middle<1&&Math.abs(reverse-middle)<.02&&counter==='1 / 4'&&
      monitor.querySelector('.is-frame img')===imgs[3]&&!monitor.getAnimations({subtree:true}).length&&
      imgs.every(img=>img.isConnected)||{start,middle,reverse,counter};
  });
  await viewport(390,844);
  await goto('#/features@topic-history');
  await check('窄屏撤销和重置按钮不换行，路径与图标反馈可打断',async()=>{
    const root=document.querySelector('.y78-history');
    const btn=root.querySelector('[data-tour=gUndo]');
    const path=root.querySelector('.y78-result strong');
    const old=path.textContent,before=btn.getBoundingClientRect();
    btn.click();
    const after=btn.getBoundingClientRect();
    const changed=old!==path.textContent&&path.getAnimations().length>0&&btn.querySelector('svg').getAnimations().length>0;
    btn.click();
    await new Promise(r=>setTimeout(r,350));
    return changed&&old===path.textContent&&before.height<56&&after.height<56&&
      Math.abs(before.width-after.width)<1&&document.activeElement===btn&&
      !root.getAnimations({subtree:true}).length||{changed,before,after};
  });
  await goto('#/features@topic-cleaner');
  await check('容量条中途撤销延续当前位置，结果区更新而操作栏保持稳定',async()=>{
    const meter=document.querySelector('.x78-meter');
    const btn=document.querySelector('[data-tour=x78Preview]');
    const label=document.querySelector('.x78-result strong');
    const amount=()=>meter.firstElementChild.getBoundingClientRect().width/meter.getBoundingClientRect().width;
    const seek=ms=>{
      for(const a of meter.getAnimations({subtree:true})){a.pause();a.currentTime=ms;}
      return amount();
    };
    const start=amount(),before=btn.getBoundingClientRect().width;
    btn.click();
    const first=seek(0),mid=seek(50),active=label.getAnimations().length>0;
    const same=Math.abs(btn.getBoundingClientRect().width-before)<1;
    btn.click();
    const back=seek(0);
    for(const a of meter.getAnimations({subtree:true}))a.play();
    await new Promise(r=>setTimeout(r,380));
    return active&&same&&Math.abs(start-first)<.01&&mid>.01&&mid<.23&&Math.abs(mid-back)<.01&&
      Math.abs(start-amount())<.01&&document.activeElement===btn||{start,first,mid,back,active,same,end:amount()};
  });
  await goto('#/features@topic-editor');
  await check('编辑器整批复核只提示当前照片，逐帧拖动不经过入场过渡',async()=>{
    const choose=(key,v)=>document.querySelector('[data-tour="'+key+'"][data-value="'+v+'"]').click();
    choose('p75Edit','review');
    const root=document.querySelector('.x78-review');
    root.scrollIntoView({block:'center',behavior:'instant'});
    await new Promise(r=>setTimeout(r,420));
    choose('x78Picks','prism');
    const selected=document.activeElement;
    const changed=selected.getAnimations({subtree:true}).some(a=>a.effect.target.closest('.x78-review')&&a.constructor===Animation);
    const stable=[...root.children].filter(el=>el!==selected).every(el=>!el.getAnimations({subtree:true}).length);
    choose('p75Edit','frames');
    const input=document.querySelector('[data-p75-range=frame]');
    if(!input)return '缺少帧滑杆';
    input.value=4;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    return changed&&stable&&document.querySelectorAll('.x78-frames .tour-photo:not([hidden])').length===1&&
      !document.querySelector('.x78-frames').getAnimations({subtree:true}).length||{changed,stable};
  });
  await goto('#/features@gallery');
  await check('改变图库大小时照片、状态栏和下一面板同时移动，反向选择不跳位',async()=>{
    const q=s=>document.querySelector(s),control=q('[data-g75-select=gSize]');
    const choose=value=>{control.value=value;control.dispatchEvent(new Event('change',{bubbles:true}));};
    control.scrollIntoView({block:'center',behavior:'instant'});
    control.focus({preventScroll:true});
    await document.fonts.ready;
    const sample=()=>[q('.tour-foot'),q('#gallery-player'),q('#gallery .tour-notes')].map(el=>el.getBoundingClientRect().top)
      .concat((q('.tour-gallery-surface')||q('.tour-gallery')).getBoundingClientRect().bottom);
    const seek=ms=>{
      for(const a of q('#gallery').getAnimations({subtree:true})){
        if(a.constructor!==Animation)continue;
        if(ms==null)a.finish();
        else{a.pause();a.currentTime=ms;}
      }
      return sample();
    };
    const start=sample();
    choose('large');
    const first=seek(0),height=q('.tour-gallery').offsetHeight,mid=seek(82);
    const stable=height===q('.tour-gallery').offsetHeight;
    q('[data-tour=view][data-value=list]').click();
    const switched=seek(0);
    control.focus({preventScroll:true});
    choose('small');
    const reverse=seek(0),end=seek(null);
    const near=(a,b)=>a.every((p,i)=>Math.abs(p-b[i])<1.5);
    await new Promise(requestAnimationFrame);
    return stable&&near(first,start)&&mid.every((n,i)=>n>first[i]+6)&&near(mid,switched)&&near(mid,reverse)&&
      end.every((n,i)=>n<start[i]-6)&&near(end,sample())&&document.activeElement===control||
      {start,first,mid,stable,switched,reverse,end};
  });
  await goto('#/download');
  await check('后一次复制优先，连续通知不重置亮度或增加提示条',async()=>{
    const [a,b]=document.querySelectorAll('.mirror-copy');
    const writes=[];
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>new Promise((ok,no)=>writes.push({ok,no}))}});
    a.click();b.click();
    writes[1].no(new Error('denied'));
    await Promise.resolve();
    const tip=()=>document.querySelector('[data-notice=copy]');
    const text=tip().textContent;
    writes[0].ok();
    await Promise.resolve();
    if(a.classList.contains('copied')||text!==tip().textContent)return '迟到的复制结果覆盖了当前操作';
    const first=tip();
    for(const anim of first.getAnimations()){anim.pause();anim.currentTime=100;}
    const opacity=()=>+getComputedStyle(tip()).opacity;
    const current=opacity();
    a.click();writes[2].ok();await Promise.resolve();
    return a.classList.contains('copied')&&text!==tip().textContent&&Math.abs(current-opacity())<.02&&
      document.querySelectorAll('[data-notice=copy]').length===1||{current,after:opacity()};
  });
  await goto('#/features@topic-look');
  await check('开关响应立即生效，圆点平稳滑动，收回时仍从原位置出发',async()=>{
    const button=document.querySelector('[data-tour=demoMedia]');
    button.scrollIntoView({block:'center',behavior:'instant'});
    const knob=button.querySelector('.guide-switch');
    const left=()=>parseFloat(getComputedStyle(knob,'::after').translate)||0;
    const pause=ms=>{
      for(const a of knob.getAnimations({subtree:true})){a.pause();a.currentTime=ms;}
      return left();
    };
    const start=left();
    button.click();
    const first=pause(0),mid=pause(50);
    button.click();
    const back=pause(0);
    for(const a of knob.getAnimations({subtree:true}))a.play();
    await new Promise(r=>setTimeout(r,300));
    return button.ariaChecked==='true'&&start>10&&Math.abs(start-first)<1&&mid<start-1&&mid>0&&
      Math.abs(mid-back)<1&&left()===start||{start,first,mid,back,end:left()};
  });
  await viewport(1280,760);
  await goto('#/dev/d-arch/doc004');
  await check('文档返回顶部可中途接管，键盘回顶直接定位且标题获得焦点',async()=>{
    const wait=ms=>new Promise(r=>setTimeout(r,ms));
    const top=document.querySelector('#totop');
    await document.fonts.ready;
    scrollTo({top:innerHeight*1.15,behavior:'instant'});
    await wait(260);
    const start=scrollY;
    top.dispatchEvent(new PointerEvent('click',{detail:1,bubbles:true,pointerType:'mouse'}));
    await wait(65);
    dispatchEvent(new WheelEvent('wheel',{deltaY:26}));
    const interrupted=scrollY;
    await wait(370);
    const held=scrollY;
    top.click();
    return interrupted>0&&interrupted<start&&held===interrupted&&scrollY===0&&document.activeElement.matches('h1')||
      {start,interrupted,held,end:scrollY};
  });
  await check('流程图缩放中滚轮从可见倍率接管',async()=>{
    const q=s=>document.querySelector(s);
    for(let i=0;i<100&&!q('.mmd-stage svg');i++)await new Promise(r=>setTimeout(r,60));
    const stage=q('.mmd-stage');
    const read=()=>new DOMMatrixReadOnly(getComputedStyle(stage).transform).a;
    q('[data-mmd-act=zoomin]').click();
    for(const a of stage.getAnimations()){a.pause();a.currentTime=16;}
    const before=read(),vp=stage.parentElement,b=vp.getBoundingClientRect();
    vp.dispatchEvent(new WheelEvent('wheel',{bubbles:true,cancelable:true,ctrlKey:true,
      clientX:b.x+b.width/2,clientY:b.y+b.height/2,deltaY:-10}));
    const next=read();
    return next>before&&next<before*1.04&&!stage.getAnimations().length||{before,next};
  });
  await check('流程图源码双向展开，快速收回不跳动，收起后不再拦截操作',async()=>{
    const fig=document.querySelector('.mmd-card'),control=fig.querySelector('[data-mmd-act=source]');
    const source=fig.querySelector('.mmd-raw'),raw=source.textContent;
    control.scrollIntoView({block:'center',behavior:'instant'});
    control.focus({preventScroll:true});
    const seek=t=>{
      for(const a of fig.getAnimations({subtree:true})){
        if(a.constructor!==Animation)continue;
        a.pause();a.currentTime=t;
      }
      return fig.getBoundingClientRect().height;
    };
    const start=seek(0);
    control.click();
    const from=seek(0),mid=seek(55),open=control.ariaExpanded==='true';
    control.click();
    const back=seek(0),hidden=control.ariaExpanded==='false'&&source.inert;
    for(const a of fig.getAnimations({subtree:true}))a.play();
    await Promise.allSettled(fig.getAnimations({subtree:true}).map(a=>a.finished));
    await new Promise(requestAnimationFrame);
    return Math.abs(start-from)<1&&mid>start+8&&Math.abs(mid-back)<1&&open&&hidden&&
      Math.abs(start-seek(0))<1&&source.offsetHeight===0&&source.textContent===raw&&document.activeElement===control||
      {start,from,mid,back,open,hidden};
  });
  await goto('#/');
  await check('导航指示线在进入和退出中途可折返，切页不带动功能按钮或下载入口',async()=>{
    const q=s=>document.querySelector(s);
    const line=q('.lp-nav-indicator');
    const nav=hash=>new Promise(resolve=>{
      addEventListener('hashchange',resolve,{once:true});
      location.hash=hash;
    });
    const at=(el,t)=>{
      for(const a of el.getAnimations({subtree:true})){
        if(a.constructor!==Animation)continue;
        a.pause();a.currentTime=t;
      }
    };
    const marker=ms=>{
      at(line,ms);
      const r=line.getBoundingClientRect();
      return [r.left,r.width,+getComputedStyle(line).opacity];
    };
    const displacement=selector=>{
      const b=q(selector),app=q('#app');
      at(app,0);
      const start=b.getBoundingClientRect();
      at(app,360);
      const end=b.getBoundingClientRect();
      return Math.hypot(start.x-end.x,start.y-end.y);
    };
    const near=(a,b)=>a.every((val,i)=>Math.abs(val-b[i])<(i===2?.025:1));
    await nav('#/features');
    const intro=marker(22),finder=displacement('[data-tour=findGroup]');
    await nav('#/download');
    const handoff=marker(0),mid=marker(65);
    await nav('#/');
    const exit=marker(0),dy=displacement('.tour-actions .lp-dl-btn'),leaving=marker(52);
    await nav('#/privacy');
    const back=marker(0),end=marker(360),active=q('.lp-nav-link[aria-current=page]').getBoundingClientRect();
    return finder<1&&dy<1&&near(intro,handoff)&&near(mid,exit)&&leaving[2]<exit[2]&&near(leaving,back)&&
      Math.abs(end[0]-active.left)<1&&Math.abs(end[1]-active.width)<1||{intro,handoff,finder,mid,exit,dy,leaving,back,end};
  });
  await goto('#/');
  await check('连续切换截图保留当前取景，不在新图解码后突然复位',async()=>{
    const shot=document.querySelector('.tour-shot');
    await shot.querySelector('img').decode();
    const choose=async value=>{
      document.querySelector('[data-tour=screen][data-value="'+value+'"]').click();
      await shot.querySelector('img').decode();
      await new Promise(requestAnimationFrame);
    };
    await choose('selection');
    const frame=shot.firstElementChild;
    const measure=t=>{
      for(const a of frame.getAnimations()){a.pause();a.currentTime=t;}
      const r=frame.getBoundingClientRect();
      return [r.left,r.top,r.width,r.height];
    };
    const mid=measure(38);
    await choose('camera');
    const handoff=measure(0);
    return frame.classList.contains('shot-prior')&&mid.every((n,i)=>Math.abs(handoff[i]-n)<.8)||{mid,handoff};
  });
  await goto('#/features@topic-video');
  await run(()=>{
    const pick=k=>document.querySelector(k).click();
    pick('[data-tour=gMedia][data-value=slides]');
    pick('[data-tour=gStep][data-value=next]');
    pick('[data-tour=gPlay]');
    for(const a of document.querySelector('.g75-monitor').getAnimations({subtree:true})){a.pause();a.currentTime=35;}
  });
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await sleep(80);
  await check('播放中开启减少动态效果会保留当前帧并停止定时播放，手动切换仍然即时可用',()=>{
    const clip=document.querySelector('.g75-clip');
    const stopped=clip.querySelector('[data-tour=gPlay]').getAttribute('aria-pressed')==='false';
    const current=clip.querySelector('.is-frame');
    clip.querySelector('[data-tour=gStep][data-value=next]').click();
    return stopped&&current!==clip.querySelector('.is-frame')&&!clip.getAnimations({subtree:true}).length||{stopped};
  });
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  if(target==='site'){
    await send('Network.enable');
    await send('Network.setCacheDisabled',{cacheDisabled:true});
    await send('Network.setBlockedURLs',{urls:['*tour/video*.webp*']});
    await goto('#/features');
    await check('封面请求失败保留标题和可用链接，下一次选组恢复图片',async()=>{
      const cover=document.querySelector('.guide-cover');
      const pick=value=>document.querySelector('[data-tour=findGroup][data-value="'+value+'"]').click();
      await cover.querySelector('img').decode();
      pick('desktop');
      for(let i=0;i<80&&!cover.matches('.cover-error');i++)await new Promise(r=>setTimeout(r,25));
      const valid=cover.matches('.cover-error')&&!cover.hasAttribute('aria-busy')&&!cover.querySelector('.shot-prior')&&
        !!document.querySelector('.guide-list a[data-topic=look]')&&getComputedStyle(cover.querySelector('strong')).visibility==='visible';
      pick('photo');
      await cover.querySelector('img').decode();
      return valid&&!cover.matches('.cover-error')&&!!cover.querySelector('img[data-tour-art=dusk]')?.naturalWidth||{valid};
    });
    await send('Network.setBlockedURLs',{urls:[]});
  }
  // 用浏览器原生的 ::details-content，模拟 JS 无法使用 auto 插值的路径。
  await send('Page.addScriptToEvaluateOnNewDocument',{source:`
    const supports=CSS.supports.bind(CSS);
    CSS.supports=(...args)=>args[0]==='interpolate-size:allow-keywords'?false:supports(...args);
  `});
  await send('Page.navigate',{url:'about:blank'});
  await goto('#/faq');
  await check('问答在不支持自动高度插值的环境也能折返，结束后恢复自然高度',async()=>{
    const box=document.querySelector('.pg-faq-item'),summary=box.querySelector('summary');
    summary.scrollIntoView({block:'center',behavior:'instant'});
    await document.fonts.ready;
    const height=()=>box.getBoundingClientRect().height;
    const before=height();
    summary.click();
    const size=parseFloat(box.style.getPropertyValue('--answer-size'));
    // 浏览器内部的 ::details-content 不一定出现在 getAnimations() 中。
    let mid=height();
    for(let i=0;i<12&&mid>before-4;i++){
      await new Promise(requestAnimationFrame);
      mid=height();
    }
    summary.click();
    const back=height();
    await new Promise(r=>setTimeout(r,390));
    return size>20&&mid<before-3&&mid>before-size+1&&Math.abs(mid-back)<1.5&&Math.abs(height()-before)<1.5&&
      box.open&&!box.style.getPropertyValue('--answer-size')&&!box.matches('.motion-disclose,.measure-answer')||
      {before,size,mid,back,end:height()};
  });
} finally { await closeBrowser(); }
