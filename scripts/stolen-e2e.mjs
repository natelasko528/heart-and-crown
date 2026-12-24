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
  await shot('pursuit');
  await tap(intercept);
  assert.deepEqual(await evalJs(()=>__hc.app.s.generals[0].field?.target),{type:'company',id});
  await ff(3); await wait(250);
  assert(await evalJs(()=>__hc.app.s.toasts.some(t=>t.text.startsWith('Recovered '))));
  await shot('supplies');
  console.log('A single tap found the carrier. A general order intercepted them and recovered the supplies.');
}
