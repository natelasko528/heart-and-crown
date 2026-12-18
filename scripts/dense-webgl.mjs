// After build: VIEW=3d VW=844 VH=480 DPR=1 node scripts/qa.mjs scripts/dense-webgl.mjs
// Paused late-game workload. Count actual WebGL calls and
// submitted triangles. Frame latency on SwiftShader is not a hardware score.
import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';
export default async function dense({page,tapSel,wait,shot}){
  for(const key of ['new','tut:0','start','brief-go']){
    const sel='[data-s="'+key+'"]';
    await page.waitForSelector(sel,{visible:true,timeout:60000});
    if(key==='tut:0')await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
    await page.$eval(sel,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    assert(await tapSel(sel),key); console.log('Chose '+key);
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&__hc.view.world&&!__hc.view.pending,{timeout:85000});
  const results=await page.evaluate(grid=>{
    const {app,view,render,sim}=__hc,world=view.world,s=app.s;
    app.speed=0;app.settings.weather='clear';app.settings.light='day';
    s.explored.fill(1);
    const row=['cottage','farm','quarry','barracks','market','wall','tower'];
    let n=0;
    for(let y=2;y<s.h-2;y++)for(let x=2;x<s.w-2;x++){
      const i=y*s.w+x;
      if(s.bAt[i]||s.terrain[i]>=2||(x*2+y)%3===0||Math.hypot(x-s.w/2,y-s.h/2)>9)continue;
      sim.placeBuilding(s,s.kingdoms[0],row[n++%row.length],x,y,true);
    }
    // Use plausible land positions for screenshots. DENSE_GRID=1 instead
    // measures a fixed 8x3 synthetic block independent of terrain rules.
    const dx=s.w/2,dy=s.h/2;
    const open=s.terrain.map((t,i)=>({x:i%s.w+.5,y:Math.floor(i/s.w)+.5,t,i}))
      .filter(p=>p.t<2&&!s.bAt[p.i]);
    const distance=(p,x,y)=>Math.hypot(p.x-x,p.y-y);
    open.sort((a,b)=>distance(a,dx,dy)-distance(b,dx,dy));
    const home=open[0];
    open.sort((a,b)=>distance(a,home.x,home.y)-distance(b,home.x,home.y));
    for(let i=0;i<24;i++){
      const c=sim.spawnCompany(s,s.kingdoms[0],['militia','archers','knights'][i%3]);
      c.x=grid?dx-3.5+i%8:open[i].x;
      c.y=grid?dy-1.5+Math.floor(i/8):open[i].y;
    }
    const renderer=world.renderer,gl=renderer.getContext();
    const data=[];
    for(const z of [.65,1.6]){
      Object.assign(app.cam,{z,x:(grid?dx:home.x)*64-view.width/(2*z),y:(grid?dy:home.y)*64-view.height/(2*z)});
      world.lastGeometry='';render.benchDraw(1);
      let bytes=0;const send=gl.bufferSubData;
      gl.bufferSubData=function(...args){bytes+=(args[4]||args[2].length)*args[2].BYTES_PER_ELEMENT;return send.apply(this,args)};
      try{
        world.lastGeometry='';render.benchDraw(1);
        const {calls,triangles}=renderer.info.render;
        const count=o=>Math.min(o.geometry.drawRange.count,o.geometry.index.count)/3;
        const top=[...world.groups.values()].filter(b=>b.mesh.visible).map(b=>[b.mesh.name,b.mesh.count,b.mesh.count*b.mesh.geometry.index.count/3*(b.front?2:1)]).sort((a,b)=>b[2]-a[2]).slice(0,12);
        data.push({z,calls,triangles,top,ground:count(world.turf),water:count(world.water),bytes});
      }finally{gl.bufferSubData=send}
    }
    return {w:s.w,sites:n,companies:s.companies.length,data};
  },process.env.DENSE_GRID==='1');
  console.log(JSON.stringify(results));
  assert(results.sites>30&&results.companies>=24&&results.data.every(f=>f.calls&&f.triangles));
  await wait(300);await shot('dense');
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await wait(180);
  const samples=await page.evaluate(()=>{
    if(!matchMedia('(prefers-reduced-motion: reduce)').matches)return -1;
    const {view,app,render}=__hc;
    const resolution=view.world.resolution,measure=resolution.sample;
    let count=0;
    resolution.sample=function(dt){count++;return measure.call(this,dt)};
    try{app.speed=1;render.benchDraw(2)}
    finally{app.speed=0;resolution.sample=measure}
    return count;
  });
  assert.equal(samples,2,'Reduced motion still needs adaptive resolution');
  console.log('Reduced motion left adaptive resolution active.');
}
