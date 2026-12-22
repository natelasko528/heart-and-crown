// VIEW=2d DPR=1 OUT=/tmp/box-latency node scripts/qa.mjs scripts/box-latency.mjs
// Real-time CDP contacts measure browser event, DOM and animation-frame timing.
// Separate accelerated CDP timestamps exercise the recognizer, never latency.
// No claims about device sampling, GPU presentation, scan-out or physical input.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {press} from './box-play.mjs';

export const waitUntil='load';
const dump=(name,data)=>writeFileSync(join(process.env.OUT||'/tmp/qa/out',name+'.json'),JSON.stringify(data,null,2)+'\n');
const stats=xs=>{
  if(!xs.length) return;
  xs.sort((a,b)=>a-b);
  const pct=p=>+xs[Math.ceil(p*xs.length)-1].toFixed(2);
  return {n:xs.length,p50:pct(.5),p95:pct(.95),max:pct(1)};
};
export default async function latency({page,ff,tapSel,wait,viewMode}){
  assert.equal(viewMode,'2d');
  for(const step of ['new','more','pace:short','tut:0','start','brief-go']){
    if(step==='tut:0')await page.$eval('#seed',el=>el.value='1739');
    await press(page,'[data-s="'+step+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'));
  await press(page,'#clock');await press(page,'#nav-army');await press(page,'#train-militia');
  await ff(16);await press(page,'#sheet h2 .x');
  const wire=await page.createCDPSession();
  const send=(type,points=[],timestamp)=>wire.send('Input.dispatchTouchEvent',{
    type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1})),timestamp
  });
  // Dispatch the two parts of a short tap together. Waiting for CDP to
  // acknowledge touchStart under CPU contention can turn it into a long hold.
  const until=async(fn,...args)=>{
    const t=await page.waitForFunction(fn,{timeout:6000},...args);await t.dispose();
  };
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  await page.evaluate(()=>{
    const {app,center}=__hc,s=app.s,c=s.companies.find(c=>!c.owner),g=s.generals[0];
    if(!c||app.speed||app.tab)throw Error('Expected paused opening militia');
    const span=Math.max(1,Math.hypot(c.x-g.x,c.y-g.y));
    app.cam.z=Math.min(1.18,Math.min(innerWidth*.54,innerHeight*.3)/(span*64));
    center((g.x+c.x)/2-.5,(g.y+c.y)/2-.5,.48);
  });
  await settle();
  const fixture=await page.evaluate(()=>{
    const {app,project}=__hc,s=app.s,c=s.companies.find(c=>!c.owner),g=s.generals[0];
    const map=document.querySelector('#c'),r=map.getBoundingClientRect();
    const point=u=>{const [x,y]=project(u.x,u.y);return [Math.round(r.left+x),Math.round(r.top+y)]};
    const a=point(c),b=point(g);
    const lo=a.map((n,i)=>Math.min(n,b[i])-25),hi=a.map((n,i)=>Math.max(n,b[i])+25);
    const open=p=>document.elementFromPoint(...p)===map;
    if(![a,b,lo,hi].every(open))throw Error('Camera obscures army '+JSON.stringify([a,b,lo,hi]));
    const safe=[.27,.4,.5,.6].flatMap(y=>[.23,.5,.72].map(x=>[Math.round(innerWidth*x),Math.round(innerHeight*y)]))
      .find(([x,y])=>[[0,0],[27,27],[-20,0],[45,0]].every(([dx,dy])=>open([x+dx,y+dy]))&&
        [a,b].every(([xx,yy])=>Math.hypot(xx-x,yy-y)>80));
    if(!safe)throw Error('No empty exposed field');
    const digest=()=>JSON.stringify([g.order,g.field??null,...s.companies.filter(c=>!c.owner).map(c=>[c.id,c.order,c.then??null,c.resume??null])]);
    const before=digest(), delay=app.settings.boxDelay;
    const timing=[],stress=[],issues=[];
    const now=()=>performance.now();
    const same=()=>digest()===before;
    const selected=()=>app.sel.length===1&&app.sel[0]===c.id;
    const mixed=()=>selected() && /^General/.test(document.querySelector('#cmd-info b')?.textContent??'');
    const inspect=(stage,row)=>{
      if(!row)return;
      const orders=same(),selection=mixed();
      if(!orders||!selection||app.ask||app.order||document.getElementById('touch-box')){
        if(issues.length<12)issues.push({stage,index:row.index,orders,selection,order:digest(),ask:!!app.ask,mode:!!app.order,box:!!document.getElementById('touch-box')});
      }
    };
    const probe=window.boxQA={timing,stress,issues,mode:'',same,digest,selected,mixed,before,inspect};
    const timestamp=(entry,label)=>{
      if(entry[label]!==undefined)return;
      entry[label]=now();
      requestAnimationFrame(()=>{entry[label+'Frame']=now()});
    };
    function measure(){
      const entry=probe.live;
      if(!entry||entry.done)return;
      const box=document.getElementById('touch-box');
      if(box?.dataset.state==='press')timestamp(entry,'wheel');
      if(box?.dataset.state==='armed'&&box.querySelector('.box-count')?.getBoundingClientRect().width){
        timestamp(entry,'armed');
        if(box.dataset.count==='2'&&box.querySelectorAll('.box-mark').length===2)timestamp(entry,'marked');
      }
      if(entry.up===undefined)return;
      if(entry.kind==='order'){
        if(c.order.kind==='move'){
          entry.order={...c.order};timestamp(entry,'commit');entry.done=true;
        }
      }else if(!box && selected() && document.querySelector('#cmd-info')?.getBoundingClientRect().width &&
        (entry.kind==='tap'||mixed())){
        timestamp(entry,'commit');entry.done=true;
      }
    }
    const observer=new MutationObserver(measure);
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-state','data-count']});
    probe.stop=()=>observer.disconnect();
    const listen=e=>{
      if(!probe.mode||e.pointerType!=='touch'||e.target!==map)return;
      const at=now(),down=e.type==='pointerdown',fin=e.type==='pointercancel'||e.type==='pointerup';
      if(probe.mode==='stress'){
        if(down&&e.isPrimary){
          const prior=stress[stress.length-1];inspect('next contact',prior);
          const row={index:stress.length,trusted:e.isTrusted,down:e.timeStamp,received:at,events:[]};stress.push(row);
        }
        const row=stress[stress.length-1];
        if(!row)return;
        row.events.push([e.type,e.pointerId,e.timeStamp,e.clientX,e.clientY,e.isPrimary]);
        row.trusted &&= e.isTrusted;
        if(fin && e.isPrimary) {
          row.finish=e.type;row.span=e.timeStamp-row.down;
          row.ordersBeforeRelease=same();
        }
        if(!same() && issues.length<12)issues.push({index:row.index,stage:e.type,orders:digest()});
        return;
      }
      if(!e.isPrimary)return;
      if(down){
        probe.live={kind:probe.mode,trusted:e.isTrusted,down:e.timeStamp,dispatch:at,delay};
        timing.push(probe.live);
      }
      const entry=probe.live;
      if(!entry)return;
      if(e.type==='pointermove'&&entry.move===undefined){entry.move=e.timeStamp;entry.moveDispatch=at}
      if(fin){
        entry.up=e.timeStamp;entry.upDispatch=at;
        requestAnimationFrame(measure);
      }
    };
    for(const type of ['pointerdown','pointermove','pointerup','pointercancel'])window.addEventListener(type,listen,true);
    return {a,b,lo,hi,safe,delay,before,id:c.id,seed:s.seed,tick:s.tick,userAgent:navigator.userAgent,viewport:[innerWidth,innerHeight,devicePixelRatio]};
  });
  console.log('Fixture',fixture);dump('fixture',fixture);
  const mode=m=>page.evaluate(m=>{boxQA.mode=m;boxQA.live=null},m);
  const {a,lo,hi,safe,delay}=fixture;
  const samples=+(process.env.REAL_SAMPLES||8),total=+(process.env.STRESS_CASES||1000);
  let summary={};
  try{
    for(let i=0;i<samples;i++) {
      await mode('tap');
      await Promise.all([send('touchStart',[a]),send('touchEnd')]);
      await until(()=>boxQA.live?.commitFrame!==undefined);
      assert(await page.evaluate(()=>boxQA.same()&&boxQA.selected()));
      await mode('');assert(await tapSel('#cmd-x',{wait:0}));
      await until(()=>!__hc.app.sel.length);
      await mode('hold');
      await send('touchStart',[lo]);
      await until(()=>boxQA.live?.armedFrame!==undefined);
      await send('touchMove',[hi]);
      await until(()=>boxQA.live?.markedFrame!==undefined);
      await send('touchEnd');
      await until(()=>boxQA.live?.commitFrame!==undefined);
      assert(await page.evaluate(()=>boxQA.same()&&boxQA.mixed()));
      await mode('');
      if(i+1<samples){assert(await tapSel('#cmd-x',{wait:0}));await until(()=>!__hc.app.sel.length)}
    }
    const realtime=await page.evaluate(()=>boxQA.timing);
    const measures=(kind,fn)=>stats(realtime.filter(r=>r.kind===kind).map(fn).filter(Number.isFinite));
    summary={
      downToWheel:measures('hold',r=>r.wheel-r.down),
      downToArmedDOM:measures('hold',r=>r.armed-r.down),
      deadlineToArmedDOM:measures('hold',r=>r.armed-r.down-r.delay),
      deadlineToFollowingRAF:measures('hold',r=>r.armedFrame-r.down-r.delay),
      dragToHighlights:measures('hold',r=>r.marked-r.move),
      holdReleaseToUI:measures('hold',r=>r.commit-r.up),
      holdReleaseToRAF:measures('hold',r=>r.commitFrame-r.up),
      shortReleaseToUI:measures('tap',r=>r.commit-r.up),
      shortReleaseToRAF:measures('tap',r=>r.commitFrame-r.up),
    };
    console.log('Real-time results in ms',summary);dump('timing',realtime);dump('summary',summary);
    await mode('stress');
    const start=Date.now(),[x,y]=safe;
    // Timestamps deliberately vary within each synthetic-duration sequence.
    // Chromium still dispatches trusted touch events through the real map.
    for(let base=0;base<total;base+=10){
      const calls=[];
      const add=(kind,ps,t)=>calls.push(send(kind,ps,t/1000));
      for(let i=base;i<Math.min(base+10,total);i++){
        const end=Date.now()-1;
        const pattern=i%10,span=[delay+50,delay+12,110,delay+65,135,75,delay+85,delay+25,delay+30,delay+110][pattern];
        const t=end-span;
        const move=(dx,dy,at)=>add('touchMove',[[x+dx,y+dy]],t+at);
        add('touchStart',[safe],t);
        if(pattern===1) move(3,4,45);
        if(pattern===3) move(22,18,delay+10);
        if(pattern===4) add('touchStart',[safe,[x+45,y]],t+35);
        if(pattern===5) move(-18,0,35);
        if(pattern===6) move(24,21,delay+30);
        if(pattern===7) move(6,-4,delay-15);
        if(pattern===8) move(18,0,35);
        if(pattern===9) move(0,22,delay+20);
        add([2,3,5].includes(pattern)?'touchCancel':'touchEnd',[],end);
      }
      await Promise.all(calls);
      const result=await page.evaluate(()=>{
        boxQA.inspect('batch end',boxQA.stress.at(-1));
        return {count:boxQA.stress.length,issues:boxQA.issues.slice(0,2)};
      });
      if(result.count%100===0||base===0)console.log('Stress progress',result.count,Date.now()-start,'ms');
      assert.equal(result.count,Math.min(total,base+10));
      assert.deepEqual(result.issues,[]);
    }
    await mode('');await settle();
    const stress=await page.evaluate(()=>boxQA.stress);
    assert(stress.every(row=>row.trusted && row.finish && row.ordersBeforeRelease));
    const selectedBeforeTicks=await page.evaluate(()=>boxQA.same()&&boxQA.mixed());
    assert(selectedBeforeTicks);
    await ff(2);await settle();
    const delayed=await page.evaluate(()=>({tick:__hc.app.s.tick,same:boxQA.same(),selection:boxQA.mixed(),orders:boxQA.digest()}));
    console.log('Delayed state',delayed);
    assert(delayed.same && delayed.selection,'Orders changed after delayed ticks');
    summary.stress={sequences:stress.length,contacts:stress.flatMap(row=>row.events).filter(e=>e[0]==='pointerdown').length,
      trusted:stress.filter(r=>r.trusted).length,cancelled:stress.filter(r=>r.finish==='pointercancel').length,
      held:stress.filter(r=>r.span>=delay).length,moved:stress.filter(r=>r.events.some(e=>e[0]==='pointermove')).length,delayed};
    const destination=await page.evaluate(()=>{
      const {app,project}=__hc,s=app.s,r=document.getElementById('c').getBoundingClientRect(),c=s.companies.find(c=>!c.owner),g=s.generals[0];
      for(let y=1;y<s.h-1;y++) for(let x=1;x<s.w-1;x++) {
        const i=y*s.w+x,dist=Math.hypot(c.x-x-.5,c.y-y-.5);
        if(!s.explored[i]||s.terrain[i]!==0||s.bAt[i]||dist<2||dist>3.8||Math.hypot(g.x-x-.5,g.y-y-.5)<1.5)continue;
        const [px,py]=project(x+.5,y+.5),p=[r.x+px,r.y+py];
        if(document.elementFromPoint(...p)?.id==='c')return {x,y,p};
      }
    });
    assert(destination,'Find visible free grass for the first move');
    await mode('order');await Promise.all([send('touchStart',[destination.p]),send('touchEnd')]);
    await until(()=>boxQA.live?.commitFrame!==undefined);
    const first=await page.evaluate(()=>boxQA.live);
    assert.deepEqual([first.order.tx,first.order.ty],[destination.x,destination.y]);
    summary.firstCommand={releaseToObservedOrderMs:first.commit-first.up,releaseToFollowingRAFMs:first.commitFrame-first.up,destination};
    await ff(.6);
    summary.firstCommand.followThrough=await page.evaluate(()=>__hc.app.s.companies.find(c=>!c.owner).order);
    assert.equal(summary.firstCommand.followThrough.kind,'move');
    console.log('Completed',summary);
  }finally{
    const raw=await page.evaluate(()=>{boxQA.stop();return {timing:boxQA.timing,stress:boxQA.stress,issues:boxQA.issues,orders:boxQA.digest()}});
    dump('timing',raw.timing);dump('contacts',raw.stress);dump('verification',{issues:raw.issues,orders:raw.orders});dump('summary',summary);
    await wire.detach();
  }
}
