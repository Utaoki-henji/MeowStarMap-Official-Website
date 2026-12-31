// R78 · 由真实入口进入演示，核对六语、版本、权限明细、历史恢复。支持 --target site|single。
import assert from 'node:assert/strict';
import {BASE_URL, closeBrowser, evaluate, goto, launch, send, sleep, target, viewport, waitRoute} from './browser_session.mjs';

const run=(fn,...args)=>evaluate('('+fn+')(...'+JSON.stringify(args)+')');
const click=selector=>run(s=>{document.querySelector(s).click()},selector);
const choose=(key,value)=>click('[data-tour="'+key+'"][data-value="'+value+'"]');
const wait=async(predicate,...args)=>{
  for(let retry=0;retry<90;retry++){
    if(await run(predicate,...args))return;
    await sleep(60);
  }
  throw Error('等待超时 '+args.join(' '));
};
const selected=(key,value)=>run((k,v)=>!!document.querySelector('[data-tour="'+k+'"][data-value="'+v+'"][aria-pressed=true]'),key,value);
const destinations={
  home:['gMedia','home'],filter:'#gallery-filters',video:['gMedia','video'],scan:['folder','detect'],migrate:['folder','legacy'],
  export:['file','rename'],history:['file','history'],trash:['file','trash'],params:['source','original'],recover:['gScreenMatch','toggle'],
  archive:['gDiff','archive'],codes:['gDiff','codes'],map:['plugin','nikki.map'],report:['plugin','nikki.report'],
  rate:['plugin','flashgaze'],dedupe:['plugin','meow.album-dedupe'],studio:['plugin','nikki.photostudio'],editor:['p75Extra','meow.editor'],
  review:['p75Extra','flashgaze'],assistant:['plugin','local.damiaocamera'],phone:['p75Extra','local.damiaocamera'],
  sync:['p75Extra','nikkisync.companion'],send:['plugin','meowstarmap.share'],cube:['plugin','nikkicube.album-reader'],
  look:'.tour-look',contrast:'details[open] [data-compare]',diag:'details[open] #tour-diagnostics',
  setup:['wizard','install'],upgrade:['wizard','upgrade'],remove:['wizard','remove'],update:['wizard','update'],
  market:['plugin','meow-star-map.plugin-market'],manage:['life','install'],auth:['permission','network'],
  decoder:['plugin','nikki.decoder'],provider:['plugin','meow-star-map.custom-update-source'],
  doctor:['plugin','meow-star-map.host-doctor'],cleaner:['plugin','local.c-drive-cleaner']
};
const docs={core:'doc005',theme:'doc018',tasks:'doc010',files:'doc013',secrets:'doc011',listen:'doc013',slots:'doc012',limits:'doc012'};

try{
  await launch();
  await viewport(1440,900);
  await goto('#/features');
  const groups=await run(()=>Array.from(document.querySelectorAll('[data-tour=findGroup]'),b=>b.dataset.value));
  assert.equal(groups.length,7);
  const links={};
  for(const group of groups){
    await choose('findGroup',group);
    const entries=await run(()=>[...document.querySelectorAll('.guide-browser .guide-entry')].map(a=>[a.dataset.topic,a.hash]));
    assert.ok(entries.length,group);
    for(const [topic,hash] of entries){
      assert.ok(!(topic in links),'重复任务 '+topic);
      links[topic]=hash;
    }
  }
  assert.deepEqual(Object.keys(links).sort(),[...Object.keys(destinations),...Object.keys(docs),'privacy'].sort());
  assert.equal(links.privacy,'#/privacy');
  for(const [topic,dest] of Object.entries(destinations)){
    assert.equal(links[topic],'#/features@topic-'+topic);
    await goto(links[topic]);
    const result=await run(d=>{
      const selector=typeof d==='string'?d:'[data-tour="'+d[0]+'"][data-value="'+d[1]+'"][aria-pressed="true"]';
      const el=document.querySelector(selector);
      const box=el?.getBoundingClientRect();
      return box?.height>0&&box.top<innerHeight&&box.bottom>52||[selector,box?.top,location.hash,window.__pageErrors];
    },dest);
    assert.equal(result,true,topic+' '+JSON.stringify(result));
  }
  console.log('PASS',target,'七个任务组和全部 '+Object.keys(destinations).length+' 个演示直达链接');
  await goto('#/features@topic-contrast');
  assert.equal(await run(()=>{
    const el=document.querySelector('[data-compare]');
    el.value=24;
    el.dispatchEvent(new Event('input',{bubbles:true}));
    return el.parentElement.style.getPropertyValue('--cut');
  }),'24%');
  await goto('#/features@topic-look');
  const switches=await run(()=>[...document.querySelectorAll('.guide-switches [role=switch]')].map(b=>b.dataset.tour));
  assert.equal(switches.length,5);
  for(const name of switches){
    await choose(name,'toggle');
    assert.ok(await run(k=>document.querySelector('[data-tour="'+k+'"]').getAttribute('aria-checked')==='false',name));
  }
  await choose('pace','off');
  await choose('pace','full');
  assert.equal(await run(()=>document.querySelectorAll('.guide-switches [aria-checked=false]').length),5);
  for(const name of switches)await choose(name,'toggle');
  await goto('#/features@topic-manage');
  for(const v of ['start','upgrade','remove','install']){
    await choose('life',v);
    assert.ok(await selected('life',v));
  }
  await goto('#/features');
  await choose('findMode','releases');
  for(const stage of ['beta','stable','build','dev','extra','planned']){
    await choose('findStage',stage);
    assert.ok(await run(key=>!!document.querySelector('.guide-browser a[href="#/features@release-'+key+'"]'),stage));
    await click('.guide-browser a[href*="@release-"]');
    await waitRoute('#/features@release-'+stage);
    assert.ok(await selected('release',stage),stage);
    await run(()=>history.back());
    await waitRoute('#/features');
    assert.ok(await selected('findStage',stage));
  }
  console.log('PASS',target,'日夜对照、五组动效偏好、插件生命周期、六个版本节点与回退');
  await choose('findMode','tasks');
  await choose('findGroup','create');
  await click('.guide-browser [data-topic=editor]');
  await waitRoute(links.editor);
  await choose('p75Edit','film');
  await run(()=>history.back());
  await waitRoute('#/features');
  assert.ok(await selected('findGroup','create'));
  await run(()=>history.forward());
  await waitRoute(links.editor);
  assert.ok(await selected('p75Edit','film'));
  await goto('#/features@topic-auth');
  await click('.tour-api a[href$="scope-net.listen"]');
  await waitRoute('#/dev/d-host/doc012@scope-net.listen');
  await wait(()=>{
    const r=document.getElementById('scope-net.listen')?.getBoundingClientRect();
    return r&&r.top>=52&&r.top<innerHeight;
  });
  assert.equal(await run(()=>document.querySelectorAll('.doc-article tr[id^="scope-"]').length),13);
  for(const [id,doc] of Object.entries(docs)){
    await goto(links[id]);
    assert.ok(await run(id=>{
      const [path,anchor]=location.hash.split('@');
      const el=anchor&&document.getElementById(decodeURIComponent(anchor));
      return path.endsWith('/'+id)&&!!document.querySelector('.doc-article')&&(!anchor||(!!el&&el.getBoundingClientRect().top<innerHeight));
    },doc),id+' '+links[id]);
  }
  assert.deepEqual(await run(()=>window.__pageErrors),[]);
  console.log('PASS',target,'编辑器选项恢复、13 项权限逐行定位、开发者文档直达');
  for(const [width,lang] of [[320,'fr'],[390,'zh'],[768,'es'],[820,'ar'],[1024,'ru'],[1440,'en']]){
    await viewport(width,900);
    await send('Page.navigate',{url:BASE_URL+'?lang='+lang+'#/features'});
    await waitRoute('#/features');
    const failures=await run(async locale=>{
      await document.fonts.ready;
      const errors=[];
      if(document.documentElement.dataset.lang!==locale)errors.push('language');
      for(const [mode,key] of [['tasks','findGroup'],['releases','findStage']]){
        document.querySelector('[data-tour=findMode][data-value="'+mode+'"]').click();
        const values=Array.from(document.querySelectorAll('[data-tour='+key+']'),b=>b.dataset.value);
        for(const value of values){
          document.querySelector('[data-tour='+key+'][data-value="'+value+'"]').click();
          const nodes=document.querySelectorAll('.guide-results,.guide-browser,.guide-groups,.guide-list,.guide-entry,.guide-mode,.tour-index');
          for(const el of nodes)if(!el.clientWidth||el.scrollWidth>el.clientWidth+2)errors.push([value,el.className,el.clientWidth,el.scrollWidth]);
          if(document.documentElement.scrollWidth>innerWidth)errors.push('overflow');
          for(const image of document.querySelectorAll('.guide-results img[data-tour-art]'))if(!image.getAttribute('src'))errors.push('src');
        }
      }
      return errors.concat(window.__pageErrors);
    },lang);
    assert.deepEqual(failures,[],width+' '+lang+' '+JSON.stringify(failures));
  }
  console.log('PASS',target,'六语任务与版本导航、窄屏和 RTL 无裁切');
}finally{await closeBrowser()}
