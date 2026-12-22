// Fast replay of timestamped, synthetic DOM contacts against the built game.
// The separate box-play journey exercises Chromium's native touch path.
import { press } from './box-play.mjs';
export const waitUntil='load';
export default async function stream({page,ff,wait}){
  for(const step of ['new','more','pace:short','tut:0','start','brief-go']){
    if(step==='tut:0')await page.$eval('#seed',el=>el.value='1739');
    await press(page,'[data-s="'+step+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'));
  await press(page,'#clock');await press(page,'#nav-army');await press(page,'#train-militia');
  await ff(16);await wait(520);await press(page,'#sheet h2 .x');
  await press(page,'#armyall');
  const count=await page.evaluate(()=>{
    const map=document.getElementById('c'),{app}=__hc,{s}=app,g=s.generals[0];
    if(!app.sel.length||app.tab)throw Error('Army unavailable');
    const digest=()=>JSON.stringify([app.sel,g.order,g.field,s.companies.map(c=>[c.id,c.order])]);
    const before=digest(),delay=app.settings.boxDelay;
    const x=Math.round(innerWidth*.36),y=Math.round(innerHeight*.44);
    if(document.elementFromPoint(x,y)!==map)throw Error('Field point covered');
    // Test capture across a genuine map/HUD boundary. The release stays
    // within tap slop, but must never fall through the minimap to terrain.
    const tray=document.querySelector('#minimap').getBoundingClientRect();
    const edge=tray.left,yEdge=Math.round(tray.top+tray.height*.45);
    if(document.elementFromPoint(edge-3,yEdge)!==map||document.elementFromPoint(edge+3,yEdge)===map)
      throw Error('Expected visible map/minimap edge');
    const contact=(type,time,cx,cy)=>{
      const event=new PointerEvent(type,{bubbles:true,cancelable:true,pointerId:5022,
        pointerType:'touch',isPrimary:true,clientX:cx,clientY:cy});
      Object.defineProperty(event,'timeStamp',{value:time});map.dispatchEvent(event);
    };
    contact('pointerdown',0,edge-3,yEdge);
    contact('pointerup',80,edge+3,yEdge);
    if(digest()!==before)throw Error('HUD edge release reached the map');
    for(const kind of ['amove','patrol','hold']){
      for(const [elapsed,delta] of [[delay+30,0],[80,50]]){
        app.order={kind};
        contact('pointerdown',0,x,y);contact('pointerup',elapsed,x+delta,y);
        if(digest()!==before||app.order?.kind!==kind||app.order?.x!==undefined)throw Error('Tool consumed hold/swipe '+kind);
        app.order=null;
      }
    }
    let observed=0;
    const leaked=()=>{observed++};
    map.addEventListener('pointerdown',leaked);
    for(let i=0;i<1000;i++){
      const pen=i%3===0,origin=i*1000,direction=i%2?1:-1;
      const send=(name,t,dx=0,dy=0,second=false)=>{
        const e=new PointerEvent(name,{bubbles:true,cancelable:true,pointerId:i*2+(second?3:2),
          pointerType:pen?'pen':'touch',isPrimary:!second,clientX:x+dx,clientY:y+dy});
        Object.defineProperty(e,'timeStamp',{value:origin+t});
        map.dispatchEvent(e);
      };
      send('pointerdown',0);
      send('pointermove',50,3,-4);
      switch(i%8){
        case 0:send('pointerup',delay,5,5);break;
        case 1:send('pointermove',delay-1,direction*12);send('pointerup',delay+1);break;
        case 2:send('pointermove',delay,45,35);send('pointercancel',delay+40);break;
        case 3:send('pointermove',delay,42,18);send('lostpointercapture',delay+7);break;
        case 4:send('pointerdown',delay,30,30,true);send('pointerup',delay+8);send('pointerup',delay+20,30,30,true);break;
        case 5:send('pointermove',delay+50,-60,-90);send('pointerup',delay+75);break;
        case 6:send('pointermove',delay-1,0,10);send('pointerup',delay+20);break;
        case 7:send('pointermove',delay,0,32);window.dispatchEvent(new Event('resize'));send('pointerup',delay+120,0,32);break;
      }
      if(digest()!==before||observed||document.getElementById('touch-box'))throw Error('Contact '+i+' changed orders, selection or leaked');
    }
    map.removeEventListener('pointerdown',leaked);
    return 1000;
  });
  console.log('PASS',count,'synthetic DOM contacts with live selected army, zero unexpected orders or selection changes');
}
