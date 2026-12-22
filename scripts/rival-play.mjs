// Real DOM events and simulation. Stage a reproducible encounter in a fresh
// game so both projections get exactly the same targets, including fog loss.
import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';
export default async function test({page,tapSel,tapXY,wait,ff,shot,viewMode,VW}){
  const depth=viewMode==='3d',mouse=process.env.INPUT==='mouse';
  async function tap(sel){
    await page.waitForSelector(sel,{visible:true,timeout:30000});
    await page.$eval(sel,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    await page.waitForFunction(sel=>{
      const e=document.querySelector(sel),r=e?.getBoundingClientRect();
      return e&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    },{timeout:6000},sel);
    assert(await tapSel(sel));await wait(150);
  }
  const point=(part='body')=>page.evaluate(({part,depth})=>{
    const {app,view,project}=__hc,g=app.s.generals[1];
    const [x,y]=project(g.x,g.y),u=64*app.cam.z*(depth?1.21:1);
    const feet=y+(depth?0:u*.15),badge=feet-(depth?u*(.56*Math.cos(view.pitch)+.085*Math.sin(view.pitch)):Math.max(26,u*.76)*.9)-13*Math.min(1.04,Math.max(.68,u/110));
    const m=document.querySelector('#c'),r=m.getBoundingClientRect();
    const px=x+r.left+(part==='label'?32:0);
    const py=r.top+(part==='label'?badge-18:part==='crown'?badge:part==='feet'?feet:(badge+feet)/2);
    if(document.elementFromPoint(px,py)!==m)throw Error('General '+part+' blocked by '+document.elementFromPoint(px,py)?.id+' at '+[px,py]);
    return [px,py];
  },{part,depth});
  async function hit(part,right=false){
    const [x,y]=await point(part);
    if(right)await page.mouse.click(x,y,{button:'right'});else await tapXY(x,y);
    await wait(290);
  }
  await tap('[data-s=new]');await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const sel of ['tut:0','start','brief-go'])await tap('[data-s="'+sel+'"]');
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending,{timeout:70000});
  await tap('#clock');
  assert.equal(await page.evaluate(()=>!!document.querySelector('#app.depth')),depth);
  await page.evaluate(({depth,VW})=>{
    const {app,sim,center,step}=__hc,s=app.s,[a,b]=s.generals;
    s.war[0][1]=s.war[1][0]=true;
    const err=sim.trainCompany(s,s.kingdoms[0],'militia');
    if(err)throw Error(err);
    for(let i=0;i<80;i++)step(s);
    const c=s.companies.find(c=>c.owner===0);
    if(!c)throw Error('Unable to train in fixture');
    for(const [dx,dy] of [[2,0],[-2,0],[0,2],[0,-2]]){
      const x=Math.floor(a.x+dx),y=Math.floor(a.y+dy);
      if(!s.bAt[y*s.w+x]&&sim.canReach(s,c,x,y)){
        b.x=x+.5;b.y=y+.5;break;
      }
    }
    b.hp=b.maxHp*.82;b.order='hold';delete b.field;
    step(s);app.cam.z=VW<500?1.22:2;
    center((a.x+b.x)/2-.5,(a.y+b.y)/2-.5,.54);app.ui++;
  },{depth,VW});
  await wait(650);await shot('encounter');
  if(mouse){
    await page.mouse.move(...await point('crown'));await wait(200);
    assert.match(await page.$eval('#tip',el=>el.textContent),/Inspect enemy general/);
  }
  for(const part of ['label','crown','feet','body']){
    await hit(part);
    assert.equal(await page.evaluate(()=>__hc.app.selE),-1,'inspect '+part);
    if(part!=='body')await tap('#e-close');
  }
  await shot('inspect');
  if(process.env.DUSK){
    const change=async(on)=>page.evaluate(on=>{
      const {app}=__hc;
      if(on){
        window._lightPrefs={light:app.settings.light,weather:app.settings.weather,clarity:app.settings.clarity};
        Object.assign(app.settings,{light:'night',weather:'mist',clarity:true});
      }else Object.assign(app.settings,window._lightPrefs);
      app.ui++;
      return new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
    },on);
    await change(true);await shot('night-patrol');await change(false);
  }
  if(VW<=430){
    assert(await page.evaluate(()=>{
      const dial=document.querySelector('#minimap').getBoundingClientRect();
      return [...document.querySelectorAll('#toasts .toast')].every(el=>{
        const r=el.getBoundingClientRect();
        return !r.width||r.right<=dial.left||r.top>=dial.bottom||r.bottom<=dial.top;
      });
    }),'Field reports should clear the minimap');
  }
  console.log('Single taps inspect title, crown, boots and body. Dismissal and re-selection passed.');
  const orders=()=>page.evaluate(()=>{
    const {s,sel}=__hc.app;
    return {party:sel,war:!!s.war[0][1],hp:s.generals[1].hp,leader:s.generals[0].field?.target,
      army:s.companies.filter(c=>!c.owner).map(c=>c.order)};
  });
  // The same named character can return to peace or disappear while
  // the bar is open. Neither transition may let the user attack blindly.
  const war=async on=>{
    await page.evaluate(on=>{
      const {app}=__hc,s=app.s;
      s.war[0][1]=s.war[1][0]=on;app.ui++;
    },on);await wait(320);
  };
  await war(false);
  await tap('#rival-leader');await shot('diplomacy');
  assert.equal((await orders()).war,false);
  await tap('#ask-no');assert.equal((await orders()).war,false);
  await tap('#rival-army');
  await page.evaluate(()=>{
    const {app}=__hc,s=app.s,g=s.generals[1];
    window.returnPoint={x:g.x,y:g.y};
    g.x=s.kingdoms[1].hx+.5;g.y=s.kingdoms[1].hy+.5;app.ui++;
  });
  await page.waitForSelector('#ask-yes',{hidden:true,timeout:5000});
  assert.equal((await orders()).war,false);
  assert.equal(await page.evaluate(()=>__hc.app.selE),0);
  await page.evaluate(()=>{const {app}=__hc;Object.assign(app.s.generals[1],returnPoint);app.ui++});
  await war(true);await hit('crown');
  console.log('Peace confirmation, cancellation and fog loss passed.');
  await tap('#rival-leader');
  const duel=await orders();
  assert.deepEqual(duel.leader,{type:'general',id:1});
  assert.notEqual(duel.army[0].tt,'general');
  await shot('duel');
  await tap('#field-close');await hit('body');await tap('#rival-army');
  const ordered=await orders();
  assert(ordered.party.length);
  assert.deepEqual(ordered.leader,duel.leader);
  assert.equal(ordered.army[0].tt,'general');
  assert.equal(ordered.army[0].id,1);
  await shot('focus');
  await tap('#cmd-stop');await hit('crown',mouse);
  const repeat=await orders();
  assert.deepEqual(repeat.party,ordered.party);
  assert.equal(repeat.army[0].tt,'general');
  assert.deepEqual(repeat.leader,duel.leader);
  console.log('General-only, mixed force, stop and renewed direct focus passed.');
  await tap('#cmd-stop');if(await page.$('.mm-restore:not([hidden])'))await tap('.mm-restore');await tap('.mm-expand');await tap('.mm-foe');
  assert.match(await page.$eval('.mm-pin',e=>e.textContent),/HP/);
  await shot('tracked');
  if(process.env.SIZES){
    const original=page.viewport();
    for(const [width,height] of [[320,568],[844,390],[1024,768],[1280,830],[original.width,original.height]]){
      await page.setViewport({...original,width,height});await wait(650);
      await shot('battle-map-'+width);
      const blocked=await page.evaluate(()=>Array.from(document.querySelectorAll('#minimap .mm-pop button,.mm-large')).filter(el=>{
        const r=el.getBoundingClientRect();
        return r.width && !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }).map(el=>el.className));
      assert.deepEqual(blocked,[],'Unobstructed controls at '+width+': '+blocked);
    }
  }
  assert.notEqual((await orders()).army[0].tt,'general');
  await page.evaluate(()=>{
    const {s}=__hc.app;
    s.generals[1].x=s.kingdoms[1].hx+.5;s.generals[1].y=s.kingdoms[1].hy+.5;
  });
  await page.waitForFunction(()=>document.querySelector('.mm-pin')?.textContent.includes('Target lost'),{timeout:5000});
  assert(await page.$eval('.mm-send',e=>e.disabled));
  await page.evaluate(()=>{Object.assign(__hc.app.s.generals[1],returnPoint)});
  await tap('.mm-foe');await tap('.mm-send');
  const focused=await orders();
  assert.deepEqual(focused.leader,duel.leader);
  assert.equal(focused.army[0].tt,'general');
  console.log('Map lock, loss of contact and renewed focus passed.');
  await ff(6);await wait(500);await shot('contact');
  const contact=await orders();
  assert(contact.hp<ordered.hp,'HP should fall on contact');
  console.log('Enemy general health',ordered.hp,'to',contact.hp);
  // At contact both bodies can occupy the same pixels. A separated crest
  // is still an order target, including after stopping the selected group.
  const offset=await page.evaluate(()=>{
    const [a,b]=__hc.app.s.generals;
    const [x,y]=__hc.project(a.x,a.y),[u,v]=__hc.project(b.x,b.y);
    return Math.abs(x-u)<56&&Math.abs(y-v)<47?(x>u?-29:29):0;
  });
  if(offset){
    await tap('#cmd-stop');
    const [x,y]=await point('crown');
    await tapXY(x+offset,y-21);
    assert.equal((await orders()).army[0].tt,'general','The displaced rival crown stays tappable');
    console.log('Retargeted from the displaced crown during melee.');
  }
}
