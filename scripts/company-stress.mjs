// PORT=6362 VW=844 VH=390 DPR=1 VIEW=2d node scripts/qa.mjs scripts/company-stress.mjs
// A paired, synthetic cost comparison. Shared runners have variable contention,
// so enforce correctness here and deterministic budgets in company-detail-check.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function run({page,tapSel,evalJs,shot,wait,viewMode}){
  for(const key of ['new','tut:0','start','brief-go']){
    const sel='[data-s="'+key+'"]';
    await page.waitForSelector(sel,{visible:true,timeout:40000});
    await page.$eval(sel,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    if(key==='start')await page.$eval('#seed',e=>{e.value='101';e.dispatchEvent(new Event('input',{bubbles:true}))});
    assert(await tapSel(sel));
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!window.__hc.view.pending&&document.querySelector('#clock'));
  assert(await tapSel('#clock'));
  await evalJs(three=>{
    const {app,sim,step,center}=__hc,s=app.s,k=s.kingdoms[0];
    app.speed=0;s.companies=[];s.explored.fill(1);
    app.settings.weather='clear';app.settings.light='day';
    k.res.food=200;k.res.gold=250;
    // A clear seven-by-four patch of grass on seed 101.
    for(let i=0;i<28;i++){
      const c=sim.spawnCompany(s,k,three?'knights':'militia');
      c.x=14.5+i%7;c.y=20.5+Math.floor(i/7);c.xp=200;
    }
    step(s);app.cam.z=three?(innerWidth===800?1.25:.9):1;center(17,21.5,.53);
  },viewMode==='3d');
  await wait(950);
  await shot('standards');
  assert.equal(await evalJs(()=>__hc.app.s.companies.filter(c=>c.honors?.name).length),28);
  if(viewMode==='3d'){
    for(const selected of [false,true]){
    if(selected){
      await evalJs(()=>{const {app}=__hc;app.sel=app.s.companies.map(c=>c.id);app.cam.z=innerWidth===800?1.25:1.21;app.ui++});
      await wait(1200);
    }
    const geometry=await evalJs(()=>{
      const world=__hc.view.world;
      let triangles=0,riders=0,standards=0;
      for(const {mesh} of world.groups.values()){
        if(!mesh.visible)continue;
        if(mesh.name.startsWith('knights'))riders+=mesh.count;
        else if(mesh.name==='flag-veteran')standards+=mesh.count;
        else continue;
        triangles+=mesh.count*mesh.geometry.index.count/3;
      }
      return {triangles,riders,standards,cpu:world.cpu};
    });
    console.log('Mounted veteran meshes',selected?'selected':'idle',geometry);
    assert.equal(geometry.standards,28);
    assert(geometry.riders>=84&&geometry.triangles>0);
    assert(geometry.triangles<=(geometry.cpu?140000:190000));
    }
    return;
  }
  const timings=await evalJs(()=>{
    const {app,render}=__hc,companies=app.s.companies;
    const medals=companies.map(c=>c.honors);
    const out={ordinary:[],veteran:[]};
    app.speed=1;
    // Alternate the order to share warmup and any CPU throttling.
    for(let round=0;round<6;round++){
      for(const veteran of [!!(round%2),!(round%2)]){
        companies.forEach((c,i)=>c.honors=veteran?medals[i]:undefined);
        render.benchDraw(4);
        out[veteran?'veteran':'ordinary'].push(render.benchDraw(17));
      }
    }
    companies.forEach((c,i)=>c.honors=medals[i]);
    return out;
  });
  const median=values=>{const sorted=[...values].sort((a,b)=>a-b);return +((sorted[2]+sorted[3])/2).toFixed(2)};
  console.log('28 companies, forced full-scene draw ms',timings,
    {ordinary:median(timings.ordinary),veteran:median(timings.veteran)});
}
