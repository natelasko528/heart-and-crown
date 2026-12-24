import { checkContrast } from './control-contrast.mjs';
// Stage a theft on the last pillage tick. Use the map controls to pursue the thief.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function supplies({page,evalJs,shot,tapSel,ff,wait}){
  const tap = async selector => {
    await page.waitForSelector(selector,{visible:true,timeout:12000});
    await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert(await tapSel(selector),selector);
  };
  for (const name of ['new','tut:0']) await tap('[data-s="'+name+'"]');
  await page.$eval('#seed',e=>{e.value='1739';e.dispatchEvent(new Event('input',{bubbles:true}))});
  for (const name of ['start','brief-go']) await tap('[data-s="'+name+'"]');
  await tap('#clock');
  const id = await evalJs(()=>{
    const {app,step,sim,center}=__hc, s=app.s, k=s.kingdoms[0], h=s.generals[0];
    app.speed=0;
    const x=k.hx,y=k.hy,dy=y<s.h/2?1:-1;
    const cp={id:s.nextId++,kind:'camp',x,y:y+dy*5,hp:420,maxHp:420,next:500,gar:500};
    s.camps=[cp]; s.bounty=null;
    for(let t=0;t<6;t++)s.terrain[(y+dy*t)*s.w+x]=0;
    h.x=x+.5; h.y=y+.5+dy*2;
    const carrier={id:s.nextId++,owner:-1,type:'bandits',camp:cp.id,x:x+.5,y:y+.5+dy,pill:28,
      hp:80,maxHp:80,order:{kind:'raid',tx:x,ty:y,k:0,id:k.keepId},path:[],repath:0,fight:0};
    s.companies=[carrier];step(s);sim.reveal(s);s.explored[cp.y*s.w+cp.x]=1;
    center(x,y+dy*2,.45);app.ui++;
    if (!carrier.stolen)throw Error('Theft not staged');
    return carrier.id;
  });
  await tap('[data-a="supplies:'+id+'"]');
  const intercept='[data-a="intercept:'+id+'"]';
  await page.waitForSelector(intercept,{visible:true,timeout:5000});
  assert(!await page.$('[data-a="supplies:'+id+'"]'), 'The finding prompt was consumed');
  await shot('before-dispatch');
  if(process.env.WATCH==='1'){
    const guard=await evalJs(()=>{
      const {app,sim}=__hc,s=app.s,k=s.kingdoms[0],archers=sim.spawnCompany(s,k,'archers');
      Object.assign(archers,{x:k.hx+2.5,y:k.hy+.5+(k.hy<s.h/2?1:-1),order:{kind:'hold',tx:k.hx+2,ty:k.hy+(k.hy<s.h/2?1:-1),k:-1}});
      app.ui++;
      return archers.id;
    });
    await page.waitForSelector('#send-watch',{visible:true});
    await wait(240);
    assert(await page.$eval('#send-watch',b=>{
      const r=b.getBoundingClientRect();
      return r.height>=44&&r.left>=0&&r.right<=innerWidth&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    }));
    const controls=await evalJs(()=>[...document.querySelectorAll('.pursuit button')].map(b=>{
      const r=b.getBoundingClientRect();
      return [b.id,r.width,r.height,b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
    }));
    console.log('Dispatch buttons',controls);
    assert(controls.every(([,w,h,active])=>w>=44&&h>=44&&active));
    const overflow=await evalJs(()=>Math.max(document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.pursuit')].map(e=>e.scrollWidth-e.clientWidth)));
    console.log('Watch overflow',overflow);assert(overflow<=1);
    await checkContrast(page,[['#send-watch'],['#camp-general'],['#e-attack']]);
    assert(await page.$eval('.pursuit',e=>e.innerText.includes('Flee in')));
    await shot('watch');
    await tap('#send-watch');
    assert(await evalJs(id=>__hc.app.s.companies.find(c=>c.id===id).order.rescue,guard));
    await page.waitForSelector('#watch-back',{visible:true});
    await tap('#watch-back');
    assert.equal(await evalJs(id=>__hc.app.s.companies.find(c=>c.id===id).order.kind,guard),'hold');
    await tap('#send-watch');
    await wait(220);await shot('watch-sent');
    const layout=await evalJs(()=>['#watch-back','#e-close','#clock'].map(q=>{
      const b=document.querySelector(q),r=b.getBoundingClientRect();
      return [q,r.width,r.height,b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
    }));
    console.log('Watch controls',layout);
    assert(layout.every(([,w,h,active])=>w>=44&&h>=44&&active));
    if(process.env.REALTIME==='1')await tap('#clock');
    else await ff(3);
    await page.waitForSelector('#toasts .recovered',{visible:true,timeout:15000});
    assert(await page.$eval('#toasts .recovered',e=>e.textContent.includes('25 food and 15 gold')));
    const result=await evalJs(id=>{const s=__hc.app.s,c=s.companies.find(c=>c.id===id);return [c.order.kind,c.honors?.rescues,!!s.generals[0].field]},guard);
    assert.deepEqual(result,['hold',1,false]);
    await wait(180);await shot('watch-recovered');
    if(process.env.REALTIME==='1'){
      await wait(1800);
      assert(await page.$('#toasts .recovered'));
    }
    await ff(4);
    await wait(240);
    const home=await evalJs(id=>{
      const s=__hc.app.s,c=s.companies.find(c=>c.id===id);
      return Math.hypot(c.x-c.order.tx-.5,c.y-c.order.ty-.5);
    },guard);
    console.log('Distance from original post',home);
    assert(home<.35,'Watch must be back at the original post');
    await page.waitForFunction(()=>document.querySelector('#toasts')?.innerText.includes('Archers back at post'),{timeout:6000});
    assert((await page.$eval('#toasts',e=>e.innerText)).includes('25 food and 15 gold'));
    await shot('watch-post');
    console.log('One tap dispatched a watch, recovered the sack and restored its post without moving the general.');
    return;
  }
  await tap(intercept);
  assert.deepEqual(await evalJs(()=>__hc.app.s.generals[0].field?.target),{type:'company',id});
  await ff(3); await wait(250);
  assert(await evalJs(()=>__hc.app.s.toasts.some(t=>t.text.startsWith('Recovered '))));
  await shot('supplies');
  console.log('A single tap found the carrier. A general order intercepted them and recovered the supplies.');
}
