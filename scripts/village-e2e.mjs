// Use a tired company by a trading village, then give the actual field order.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function village({page,evalJs,shot,tapSel,wait}){
  async function tap(selector){
    await page.waitForSelector(selector,{visible:true,timeout:30000});
    await page.$eval(selector,e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    assert(await tapSel(selector));
  }
  for(const key of ['new','tut:0'])await tap('[data-s="'+key+'"]');
  await page.$eval('#seed',e=>{e.value='1739';e.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const key of ['start','brief-go'])await tap('[data-s="'+key+'"]');
  await tap('#clock');
  const {due,id}=await evalJs(()=>{
    const {app,center,sim}=__hc,s=app.s;
    app.speed=0;app.goal=null;
    const x=12,y=12;
    for(let j=y-3;j<=y+3;j++)for(let i=x-3;i<=x+3;i++)s.terrain[j*s.w+i]=0;
    const v={id:s.nextId++,sk:'village',x,y,name:'Ashby',friend:0,next:s.time+60};
    s.sites=[v];
    const c={id:s.nextId++,type:'militia',owner:0,fatigue:92,origin:v.name,
      x:x+.5,y:y+1.85,hp:110,maxHp:110,order:{kind:'hold',tx:x,ty:y+1,k:-1},fight:0,path:[],repath:0};
    s.companies=[c];s.camps=[];s.tick+=5;sim.reveal(s);s.explored[y*s.w+x]=1;
    app.sel=[c.id];app.cam.z=innerHeight<500?.9:1.3;center(x,y+.5,.49);app.ui++;
    return {id:v.id,due:v.next};
  });
  await wait(450);await evalJs(()=>__hc.center(12,12.5,.49));await wait(350);await shot('cart-map');
  if(await evalJs(()=>document.querySelector('.pocket-tabs')?.offsetWidth))await tap('.pocket-tabs');
  await tap('#nav-army');
  const cart='[data-a="provision:'+id+'"]';
  await page.waitForSelector(cart,{visible:true,timeout:6000});
  await page.$eval(cart,e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  assert(await page.$eval(cart,e=>{
    const r=e.getBoundingClientRect();
    return r.height>=44&&r.left>=0&&r.right<=innerWidth&&e.textContent.includes('Ashby')&&e.textContent.includes('15 gold, 10 food')&&
      e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }));
  await shot('cart-order');
  await tap(cart);
  await page.waitForFunction(()=>!document.querySelector('[data-a^="provision:"]'),{timeout:6000});
  assert.deepEqual(await evalJs(()=>{const s=__hc.app.s;return [s.companies[0].fatigue??0,s.sites[0].next]}),[0,due+60]);
  assert.match(await page.$eval('.cart-paid',e=>e.innerText),/Cart spent/);
  await shot('cart-spent');
  console.log('Village cart restored the company on one tap and spent exactly one delivery.');
}
