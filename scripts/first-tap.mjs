// Real touch, stylus and mouse presses on a touch display. Run with
// VW=1280 VH=830 DPR=1 node scripts/qa.mjs scripts/first-tap.mjs
// Repeat at VW=390 VH=844 for the compact controls and event pill.
import assert from 'node:assert/strict';
export const waitUntil='load';

export default async function({page,evalJs,wait,VW,VH,drag}){
  const ready=sel=>page.waitForSelector(sel,{visible:true});
  const paint=()=>evalJs(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  for(const choice of ['new','more','pace:short','tut:0','start','brief-go']){
    const sel='[data-s="'+choice+'"]';
    await ready(sel);
    if(choice==='tut:0')await page.$eval('#seed',el=>el.value='1739');
    await page.$eval(sel,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await page.tap(sel);
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!document.querySelector('#screen.on'));
  await paint();
  const client=await page.createCDPSession();
  const finger=(type,point)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:point?[point]:[]});
  const pointer=(type,pt,pointerType)=>client.send('Input.dispatchMouseEvent',{
    type,...pt,pointerType,button:'left',buttons:type==='mousePressed'?1:0,clickCount:1
  });
  const read=fn=>evalJs(fn);
  const locate=async sel=>{
    const handle=await page.waitForFunction(sel=>{
      const el=document.querySelector(sel);
      if(!el||el.disabled)return false;
      const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      if(!el.contains(document.elementFromPoint(x,y))){
        el.scrollIntoView({behavior:'instant',block:'center',inline:'nearest'});
        return false;
      }
      return {x,y};
    },{timeout:12000},sel).catch(err=>{throw Error('Unreachable '+sel,{cause:err})});
    return handle.jsonValue();
  };
  await evalJs(()=>{
    window.buttonEvents=[];
    document.addEventListener('click',e=>{
      const el=e.target.closest('[data-a],[data-s]');
      if(el)window.buttonEvents.push(el.dataset.a??el.dataset.s);
    },true);
  });
  let presses=0;
  const press=async(sel,kind='touch',redraw=false)=>{
    const pt=await locate(sel);
    if(kind==='touch'){
      await finger('touchStart',pt);
      if(redraw)await finger('touchMove',{x:pt.x+4,y:pt.y+1});
    }
    else await pointer('mousePressed',pt,kind);
    if(redraw){
      // Force a live change in the displayed resources and research progress
      // without relying on a frame falling near a particular wall-clock time.
      await evalJs(()=>{
        const {app}=window.__hc,k=app.s.kingdoms[0];
        k.res.food+=3;k.res.timber+=2;
        if(k.researching)k.rprog+=1;
        app.ui++;
      });
      await paint();
      await wait(110);
    }else await wait(45);
    if(kind==='touch')await finger('touchEnd');
    else await pointer('mouseReleased',pt,kind);
    await paint();
    const actions=await read(()=>window.buttonEvents.splice(0));
    assert.equal(actions.length,1,sel+' received '+JSON.stringify(actions));
    presses++;
  };
  const tab=async name=>{
    await press('#nav-'+name);
    assert.equal(await read(()=>__hc.app.tab),name,'one press should open '+name);
  };
  console.log('First press',VW,VH);
  try{
    if(VW<600){
      await press('#speed .on');
      await wait(3850);
      assert.equal(await read(()=>document.querySelector('#speed').classList.contains('open')),true);
      await press('[data-a="speed:3"]','touch',true);
      assert.equal(await read(()=>__hc.app.speed),3);
      await press('#speed .on');
      await press('[data-a="speed:1"]');
      assert.equal(await read(()=>__hc.app.speed),1);
      assert.equal(await read(()=>document.querySelector('#speed').classList.contains('open')),false);
      console.log('Phone speed selection remains open, then takes one tap.');
    }
    await press('#chip-food','touch',true);
    assert.equal(await read(()=>__hc.app.breakdown),'food');
    await press('#chip-food','touch',true);
    assert.equal(await read(()=>__hc.app.breakdown),'');
    // Freeze elapsed time before changing study, so a slow test run cannot
    // cross the threshold for the intentional loss-of-progress confirmation.
    await press('#clock');
    assert.equal(await read(()=>__hc.app.speed),0);
    await tab('learn');
    await press('#tech-crop_rotation','touch',true);
    assert.equal(await read(()=>__hc.app.s.kingdoms[0].researching),'crop_rotation');
    await press('#tech-forestry','pen',true);
    assert.equal(await read(()=>__hc.app.s.kingdoms[0].researching),'forestry','study lost during pen press');
    await tab('realm');
    const quotes=await read(()=>Array.from(document.querySelectorAll('.tax-rates button'),e=>e.innerText));
    assert.equal(quotes.length,3);
    const rates=quotes.map(q=>Number(q.match(/([0-9.]+) gold\/min/)?.[1]));
    assert.ok(rates[0]>0 && rates[0]<rates[1] && rates[1]<rates[2]);
    console.log('Tax forecasts, gold/min',rates);
    await press('[data-a="tax:0"]','mouse',true);
    assert.equal(await read(()=>__hc.app.s.kingdoms[0].tax),0,'tax change lost during mouse press');
    await press('[data-a="tax:1"]','pen',true);
    assert.equal(await read(()=>__hc.app.s.kingdoms[0].tax),1,'tax change lost during pen press');
    await tab('build');
    const farm=await locate('#card-farm');
    await finger('touchStart',farm);
    await finger('touchCancel');
    await paint();
    assert.equal(await read(()=>__hc.app.place),null,'cancelled finger should not choose a building');
    await press('#card-farm','touch',true);
    assert.equal(await read(()=>__hc.app.place?.type),'farm');
    await tab('army');
    const train=await locate('#train-militia');
    await drag(train.x,train.y,train.x,train.y-100,8);
    const queue=()=>read(()=>__hc.app.s.kingdoms[0].training.map(q=>q.type));
    assert.deepEqual(await queue(),[],'a drag should scroll without recruiting');
    await press('#train-militia','touch',true);
    assert.deepEqual(await queue(),['militia'],'a single press must recruit exactly once');
    await tab('menu');
    await press('[data-a="sound"]','touch',true);
    assert.equal(await read(()=>__hc.app.settings.sound),false,'one tap must toggle audio exactly once');
    await press('[data-a="settings"]');
    await press('[data-s="set-close"]');
    assert.ok(await read(()=>!document.querySelector('#screen.on')));
    if(await read(()=>__hc.app.tab))await press('#sheet [data-a="close"]');
    assert.equal(await read(()=>__hc.app.tab),'');
    if(await read(()=>document.getElementById('boxq').getBoundingClientRect().width)){
      await press('#boxq');
      assert(await read(()=>__hc.app.boxNext));
      await page.keyboard.press('Escape');
      assert(await read(()=>!__hc.app.boxNext && !__hc.app.tab),'Back cancels Box before opening Menu');
    }
    console.log('Menu, research, taxes, cancel, drag, recruitment and settings passed');

    // The tap on the canvas and the next, nearby tap on a menu are separate
    // gestures. A browser click from the first gesture must never activate it.
    const points=await page.$eval('#nav-learn',el=>{
      const r=el.getBoundingClientRect(),x=r.x+r.width/2;
      for(let y=Math.floor(r.top)-14;y>=r.top-39;y--){
        if(document.elementFromPoint(x,y)?.id==='c')return [{x,y},{x,y:r.top+12}];
      }
    });
    assert.ok(points,'No map space directly above Learn');
    await finger('touchStart',points[0]);
    await finger('touchEnd');
    assert.equal(await read(()=>__hc.app.tab),'');
    await finger('touchStart',points[1]);
    await finger('touchEnd');
    await paint();
    assert.equal(await read(()=>__hc.app.tab),'learn','new press after a nearby map tap was ignored');
    assert.deepEqual(await read(()=>window.buttonEvents.splice(0)),['tab:learn']);
    presses++;
    await press('#sheet [data-a="close"]');

    // Set up a real merchant offer. Choose once as soon as the card is visible.
    const before=await evalJs(()=>{
      const {sim,app}=__hc,k=app.s.kingdoms[0];
      if(!sim.offerEvent(app.s,'merchant'))throw Error('merchant offer unavailable');
      app.ui++;
      return {gold:k.res.gold,timber:k.res.timber};
    });
    if(VW<600)await press('#evpill');
    await press('[data-a="ev:0"]');
    const after=await read(()=>__hc.app.s.kingdoms[0].res);
    assert.equal(await read(()=>__hc.app.s.event),null,'visible offer ignored an intentional press');
    assert.equal(after.gold,before.gold-35);
    assert.equal(after.timber,before.timber+90);
    console.log('Rapid map → Learn and single merchant purchase passed.',presses,'button presses.');
  }finally{await client.detach()}
}
