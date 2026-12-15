import assert from 'node:assert/strict';

export const waitUntil = 'load';
export default async function direct({page,tapSel,tapXY,evalJs,shot,viewMode,VW,VH}) {
  const depth = viewMode==='3d';
  const tap=async s=>{
    await page.waitForSelector(s,{visible:true,timeout:45000});
    assert.ok(await tapSel(s),s);
  };
  const frame=()=>evalJs(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
  for(const s of ['new','tut:0','start','brief-go'])await tap('[data-s="'+s+'"]');
  await page.waitForFunction(()=>window.__hc?.app.s && !window.__hc.view.pending && document.querySelector('#clock'),{timeout:60000});
  await tap('#clock');
  assert.equal(await evalJs(()=>__hc.app.speed),0);
  assert.equal(await evalJs(()=>!!document.querySelector('#app.depth')),depth);
  await evalJs(depth=>{
    const {app,center}=__hc,h=app.s.generals[0];
    app.cam.z=depth?4.7:2;
    center(h.x-.5,h.y-.5,.62);
    app.ui++;
  },depth);
  await frame();
  const {x,y,z,pitch}=await evalJs(()=>{
    const {app,view,project}=__hc,h=app.s.generals[0],r=document.querySelector('#c').getBoundingClientRect();
    const [x,y]=project(h.x,h.y);
    return {x:x+r.left,y:y+r.top,z:app.cam.z,pitch:view.pitch};
  });
  const width=64*z*(depth?1.21:1);
  const ground=y+(depth?0:width*.15);
  const crown=ground-(depth?width*(.56*Math.cos(pitch)+.085*Math.sin(pitch)):width*.76*.9)-13.52;
  const rad=width*(depth?.216:.324);
  console.log({VW,VH,viewMode,x,ground,crown,width});
  await shot('zoom');
  const points=[['body',x,(ground+crown)/2],['boots',x,ground],['ring',x+rad*.65,ground+rad*(depth?Math.sin(pitch):.46)*.72],['crown',x,crown]];
  if(VW>=500)points.push(['name',x+26,crown-19]);
  for(const [part,px,py] of points){
    const start=Date.now();
    await tapXY(px,py);
    await page.waitForSelector('#field-focus',{visible:true,timeout:6000});
    assert.equal(await evalJs(()=>document.querySelector('#field-focus b')?.textContent),'Rowan Vale','single tap on '+part);
    assert.equal(await evalJs(()=>!!document.querySelector('#hero-layer[open]')),false,'no automatic menu');
    assert.equal(await evalJs(()=>__hc.app.s.generals[0].readyAt),0,'tap must not fire Rally');
    assert.equal(await evalJs(()=>__hc.app.s.generals[0].order),'hold');
    console.log('PASS',part,Date.now()-start,'ms');
    if(part==='body')await shot('selected');
    await tap('#field-close');
    assert.equal(await evalJs(()=>!!document.querySelector('#field-focus')),false);
    assert.equal(await evalJs(()=>__hc.app.speed),0);
  }
  await tapXY(x+rad+42,ground);
  assert.equal(await evalJs(()=>!!document.querySelector('#field-focus')),false,'neighbor remains usable');
  console.log('PASS outside the general');
}
