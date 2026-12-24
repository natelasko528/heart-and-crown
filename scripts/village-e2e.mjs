import { checkContrast } from './control-contrast.mjs';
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
    return r.height>=44&&r.left>=0&&r.right<=innerWidth&&e.getAttribute('aria-describedby')==='cart-cost'&&
      document.getElementById('cart-cost')?.innerText==='Give up Ashby’s next delivery of 15 gold, 10 food. Nothing leaves storage.' &&
      e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  }));
  async function checkMap(){
    const info=await evalJs(()=>{
      const {app,project}=__hc,s=app.s,v=s.sites[0],c=s.companies[0];
      const sheet=document.querySelector('#sheet'),box=sheet.getBoundingClientRect(),canvas=document.querySelector('#c').getBoundingClientRect();
      const points=[[v.x+.5,v.y+.5],[c.x,c.y]].map(([tx,ty])=>{
        const [u,v]=project(tx,ty),x=u+canvas.left,y=v+canvas.top;
        return {x,y,onMap:document.elementFromPoint(x,y)?.closest('#sheet,#cmd,#mis,#nav,#top')==null&&x>0&&y>0&&x<innerWidth&&y<innerHeight};
      });
      const buttons=[...sheet.querySelectorAll('h2 button,.duty-actions button')].map(b=>b.getBoundingClientRect()).filter(b=>b.width);
      return {points,width:innerWidth,height:innerHeight,box:box.toJSON(),overflow:sheet.scrollWidth-sheet.clientWidth,
        small:buttons.filter(b=>b.width<43.99||b.height<43.99).map(b=>[b.width,b.height])};
    });
    console.log('Village layout',info.points, 'overflow',info.overflow,'targets below 44',info.small);
    assert(info.overflow<=1,JSON.stringify(info));
    assert.deepEqual(info.small,[],JSON.stringify(info));
    if(info.width<900&&info.height>=360)assert(info.points.every(p=>p.onMap),JSON.stringify(info));
  }
  await checkMap();
  await checkContrast(page,[['#cart-cost','.field-duty[data-village]'],[cart],['[data-a="encamp"]']]);
  await shot('cart-order');
  const rest='[data-a="encamp"]';
  const [x,y]=await page.$eval(rest,e=>{
    const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];
  });
  const stocks=()=>evalJs(()=>{const {gold,food}=__hc.app.s.kingdoms[0].res;return [gold,food]});
  const before=await stocks();
  await tap(rest);
  await page.waitForFunction(()=>__hc.app.s.companies[0].camped===true);
  // A second tap on the free action must not turn into a purchase.
  await page.touchscreen.tap(x,y);
  await wait(160);
  assert.equal(await evalJs(()=>__hc.app.s.sites[0].next),due);
  await tap(cart);
  await page.waitForFunction(()=>!document.querySelector('[data-a^="provision:"]'),{timeout:6000});
  assert.deepEqual(await evalJs(()=>{const s=__hc.app.s;return [s.companies[0].fatigue??0,s.sites[0].next]}),[0,due+60]);
  assert.match(await page.$eval('.cart-paid',e=>e.innerText),/Cart spent/);
  await checkMap();
  assert.deepEqual(await stocks(),before);
  await shot('cart-spent');
  const oath='[data-a^="swear:rescues"]';
  await page.$eval('.oath-choice',e=>e.scrollIntoView({block:'start',behavior:'instant'}));
  await wait(300);
  assert(await page.$eval(oath,e=>e.getBoundingClientRect().height>=44));
  await checkContrast(page,[[oath]]);
  await shot('oaths');
  await tap(oath);
  await page.waitForFunction(()=>__hc.app.s.companies[0].honors?.oath?.title==='Wardens of Ashby');
  assert(!await page.$('[data-a^="swear:"]'));
  await page.$eval('.oath-choice',e=>e.scrollIntoView({block:'start',behavior:'instant'}));
  await wait(200);
  assert(await page.$eval('.oath-choice.sworn',e=>!e.querySelector('button')&&e.innerText.includes('Wardens')));
  await shot('sworn');
  console.log('Village cart restored the company on one tap and spent exactly one delivery.');
}
