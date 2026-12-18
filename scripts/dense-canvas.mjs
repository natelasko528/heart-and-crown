// VIEW=2d VW=1280 VH=830 DPR=1 node scripts/qa.mjs scripts/dense-canvas.mjs
// Frozen simulation to keep camera and actor counts stable across builds.
// benchDraw includes readback in software Chromium, not hardware frame rate.
import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';
export default async function dense({page,tapSel,wait,shot}){
  for(const step of ['new','tut:0','start','brief-go']){
    const sel='[data-s="'+step+'"]';
    await page.waitForSelector(sel,{visible:true,timeout:60000});
    if(step==='tut:0')await page.$eval('#seed',e=>{e.value='1739';e.dispatchEvent(new Event('input',{bubbles:true}))});
    await tapSel(sel);
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending);
  const stats=await page.evaluate(()=>{
    const {app,sim,render}=__hc,s=app.s;
    app.speed=0;app.settings.weather='clear';app.settings.light='day';
    render.setScale(1);s.explored.fill(1);s.tick=75;s.time=15;
    const kinds=['cottage','farm','quarry','barracks','market','wall','tower'];
    let n=0;
    for(let y=2;y<s.h-2;y++)for(let x=2;x<s.w-2;x++){
      if(s.bAt[y*s.w+x]||s.terrain[y*s.w+x]>=2||Math.abs(x-s.w/2)>12||Math.abs(y-s.h/2)>8)continue;
      sim.placeBuilding(s,s.kingdoms[0],kinds[n++%kinds.length],x,y,true);
    }
    const ground=[];
    for(let y=1;y<s.h-1;y++)for(let x=1;x<s.w-1;x++){
      if(s.terrain[y*s.w+x]===4||s.bAt[y*s.w+x])continue;
      ground.push({x:x+.5,y:y+.5,d:Math.hypot((x+.5-s.w/2)*.65,y+.5-s.h/2)});
    }
    ground.sort((a,b)=>a.d-b.d);
    for(let i=0;i<72;i++){
      const c=sim.spawnCompany(s,s.kingdoms[0],['militia','knights','archers'][i%3]);
      c.x=ground[i].x;c.y=ground[i].y;
    }
    return {buildings:n,companies:s.companies.length};
  });
  console.log('Dense canvas fixture',stats);
  assert(stats.buildings>60&&stats.companies>=72);
  for(const zoom of [.78,.49]){
    const centre=z=>{
      const {view,app}=__hc,s=app.s;
      Object.assign(app.cam,{z,x:s.w*32-view.width/(2*z),y:s.h*32-view.height/(2*z)});
    };
    await page.evaluate(centre,zoom);
    await wait(900);
    await page.evaluate(centre,zoom);
    await wait(420);
    const data=await page.evaluate(()=>{
      const {render}=__hc,ctx=document.querySelector('#c').getContext('2d');
      render.benchDraw(6);
      const medianMs=render.benchDraw(25);
      let sourcePixels=0;
      const tally={},keys=['save','restore','translate','drawImage','beginPath','ellipse','arc','clip','stroke','fill','fillRect','scale'];
      for(const k of keys){
        const original=ctx[k];tally[k]=0;
        ctx[k]=function(...args){
          tally[k]++;
          if(k==='drawImage')sourcePixels+=args.length===9?args[3]*args[4]:args[0].width*args[0].height;
          return original.apply(this,args);
        };
      }
      try{render.benchDraw(1)}finally{for(const k of keys)delete ctx[k]}
      return {camera:__hc.app.cam,sourcePixels:Math.round(sourcePixels),medianMs,tally,total:Object.values(tally).reduce((a,b)=>a+b,0)};
    });
    console.log(zoom,JSON.stringify(data));
    assert(data.tally.drawImage>200&&data.tally.save===data.tally.restore);
    await shot('dense-'+zoom);
  }
}
