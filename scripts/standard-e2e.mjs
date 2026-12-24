import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';
export default async function records({page,tapSel,shot,evalJs,ff,wait}){
  async function see(sel){
    await page.waitForSelector(sel,{visible:true,timeout:35000});
    await page.$eval(sel,e=>e.scrollIntoView({block:'center',behavior:'instant'}));await wait(180);
  }
  const tap=async(sel)=>{await see(sel);assert(await tapSel(sel),sel);};
  async function start(){
    for(const name of ['new','tut:0','start','brief-go']) await tap('[data-s="'+name+'"]');
    await page.waitForFunction(()=>!!window.__hc?.app.s&&!__hc.app.s.over&&!__hc.view.pending);
    await tap('#clock');
  }
  async function record(n){
    await evalJs(count=>{
      const {app,sim,step}=window.__hc,s=app.s,g=s.generals[0];
      app.speed=0;
      const c=sim.spawnCompany(s,s.kingdoms[0],'archers');
      Object.assign(c,{x:g.x,y:g.y,origin:count===1?'Ashby':'Oakridge',xp:200});
      step(s);
      for(let j=0;j<count;j++){
        const thief={id:s.nextId++,type:'bandits',owner:-1,x:c.x+.4,y:c.y+.2,hp:1,maxHp:80,
          path:[],fight:0,repath:0,order:{kind:'recall',tx:3,ty:3,k:-1},camp:-1,stolen:{food:16,gold:3}};
        s.companies.push(thief);sim.hurtCompany(s,thief,15,0,c);
      }
      app.ui++;
    },n);
    assert.equal(await evalJs(()=>__hc.app.s.standards.rescues.score),n);
    await evalJs(()=>__hc.app.s.kingdoms[0].techs.push('the_flowering'));
    await ff(1);
    await see('#annals-end');
    return page.$eval('#annals-end',e=>e.innerText);
  }
  await start();
  assert.match(await record(1),/Choose a veteran record/);
  await page.reload({waitUntil:'domcontentloaded'});
  await tap('#title-annals');
  const choice='[data-s="trial:rescues"]';
  await tap(choice);await tap('[data-s="trial:off"]');await tap(choice);
  await see('[data-s="trial:off"]');
  assert.match(await page.$eval('[data-s="trial:off"]',e=>e.innerText),/First victory with Rowan Vale/);
  await shot('standards');
  await tap('[data-s="title"]');
  await start();
  assert.equal(await evalJs(()=>__hc.app.s.standardTrial?.kind),'rescues');
  const outcome=await record(2);
  assert.match(outcome,/Record broken/);assert.match(outcome,/A name to live up to/);
  assert.match(outcome,/Copper banner available/);
  await shot('record-broken');
  await page.reload({waitUntil:'domcontentloaded'});
  await tap('#title-annals');
  await tap('[data-s="banner:copper"]');
  await see('[data-s="banner:copper"][aria-pressed="true"]');
  await shot('copper-earned');
  await tap('[data-s="title"]');
  await start();
  assert.equal(await evalJs(()=>__hc.app.s.kingdoms[0].color),'#de8143');
  assert.equal(await evalJs(()=>__hc.app.s.standardTrial.score),2);
  await shot('copper-reign');
  console.log('Two solo finishes, Annals choice, undo, named target and surpassing it, Copper equipped in a third reign passed.');
}
