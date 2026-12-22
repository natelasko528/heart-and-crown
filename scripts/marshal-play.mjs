// VIEW=2d HERO_GL=1 DPR=1 VW=390 VH=844 node scripts/qa.mjs scripts/marshal-play.mjs
import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';
export default async function marshal({page,tapSel,wait,shot}){
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:35000});
    await page.$eval(selector,b=>b.scrollIntoView({block:'nearest',behavior:'instant'}));
    await wait(170);
    assert(await tapSel(selector),selector);
  };
  await tap('[data-s="new"]');await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await page.$eval('#seed',e=>e.value='1739');
  for(const step of ['tut:0','start','brief-go'])await tap('[data-s="'+step+'"]');
  await page.waitForFunction(()=>!!window.__hc.app.s&&!window.__hc.view.pending,{timeout:60000});
  await tap('#clock');await tap('#nav-army');await tap('#general-open');await tap('#hero-career');
  await tap('#school-vanguard-1');
  await tap('#school-sword');
  const record=()=>page.evaluate(()=>__hc.app.s.generals[0].command);
  assert.equal((await record()).vanguard,1);
  assert.equal((await record()).sword,'rowan');
  await shot('training');
  await tap('#school-back');await tap('#hero-enter');
  await page.waitForSelector('#hero-layer.field',{visible:true,timeout:75000});
  // Two stationary hostile companies make lock identity and switching observable.
  await page.evaluate(()=>{
    const {s}=__hc.app,g=s.generals[0];
    s.war[0][1]=s.war[1][0]=1;
    s.kingdoms[1].ai.next=s.time+1000;
    for(const dir of [-1,1]){
      const x=g.x+dir*2,y=g.y;
      s.companies.push({id:s.nextId++,owner:1,type:dir===1?'militia':'archers',hp:100,maxHp:100,x,y,
        order:{kind:'hold',tx:Math.floor(x),ty:Math.floor(y),k:-1},stance:2,ab:1000,path:[],repath:0,fight:0});
    }
  });
  for(const [width,height] of [[320,568],[844,390],[390,844]]){
    await page.setViewport({width,height,deviceScaleFactor:1,hasTouch:true,isMobile:true});
    await wait(300);
    const obscured=await page.evaluate(()=>Array.from(document.querySelectorAll('#hero-finesse button,#hero-tools button')).filter(b=>{
      const {left,top,width,height}=b.getBoundingClientRect();
      return width<44||height<44||!b.contains(document.elementFromPoint(left+width/2,top+height/2));
    }).map(b=>b.dataset.hero));
    assert.deepEqual(obscured,[],width+'px');
  }
  await tap('#hero-lock');
  const target=async()=>page.$eval('#hero-target',e=>e.textContent.split(' · ')[0]);
  const first=await target();assert(first);
  await tap('#hero-switch');
  assert.notEqual(await target(),first);
  // Hold the virtual stick and use a second finger. Browsers typically
  // synthesize click only for the first pointer in a touch sequence.
  const wire=await page.createCDPSession();
  const [stick,dodge]=await page.evaluate(()=>['#hero-stick','#hero-dodge'].map((id,i)=>{
    const r=document.querySelector(id).getBoundingClientRect();
    return {x:r.left+r.width*(i ? .5 : .82),y:r.top+r.height/2,id:i+1};
  }));
  const send=(type,...touchPoints)=>wire.send('Input.dispatchTouchEvent',{type,touchPoints});
  await send('touchStart',stick);await send('touchStart',stick,dodge);
  await send('touchEnd');await wire.detach();
  assert.equal((await record()).exertion.remaining,60);
  await shot('duel');
  await tap('#hero-lock');
  assert.equal(await target(),'');
  await tap('#hero-map');
  assert.equal(await page.$('#hero-layer.field'),null);
  console.log('PASS command school, equipment, lock, switch, dodge, three touch layouts and map return');
}
