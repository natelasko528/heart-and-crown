import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function intervention({page,evalJs,tapSel,shot}){
 const tap=async selector=>{
  await page.waitForSelector(selector,{visible:true,timeout:45000});
  await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
  assert.ok(await tapSel(selector),selector);
 };
 for(const key of ['new','more','pace:short'])await tap('[data-s="'+key+'"]');
 await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
 for(const key of ['tut:0','start','brief-go'])await tap('[data-s="'+key+'"]');
 await page.waitForFunction(()=>window.__hc?.app.s && !window.__hc.view.pending && document.querySelector('#clock'),{timeout:60000});
 for(const id of ['clock','nav-army','general-open'])await tap('#'+id);
 await evalJs(()=>{
   const {app}=__hc,s=app.s;
   app.settings.weather='clear';app.settings.light='day';
   s.companies=[];s.camps=[];
   for(const k of s.kingdoms){k.ai.next=1e7;k.autoAb=false}
   // Keep the duel outside tower and keep range.
   const h=s.generals[0];
   for(let y=6;y<s.h-6;y++)for(let x=6;x<s.w-6;x++){
     if(s.buildings.some(b=>Math.hypot(x-b.x,y-b.y)<8))continue;
     if([0,1,2].some(d=>s.terrain[x+(y-d)*s.w]>=2))continue;
     h.x=x+.5;h.y=y+.5;h.yaw=0;return;
   }
   throw new Error('No duel site');
 });
 await tap('#hero-enter');
 await page.waitForSelector('#hero-layer.field',{visible:true,timeout:60000});
 // Put the general on the last sliver of health. Use the normal strike control.
 await evalJs(()=>{
   const hint=document.getElementById('hero-hint');
   window.notices=[];
   new MutationObserver(()=>window.notices.push(hint.textContent)).observe(hint,{childList:true,subtree:true,characterData:true});
   const {s}=__hc.app,h=s.generals[0];
   h.hp=h.maxHp*.13;h.hurtAt=s.time;
   s.war[0][1]=s.war[1][0]=1;
   const x=h.x,y=h.y-1;
   s.companies=[{id:s.nextId++,owner:1,type:'militia',x,y,hp:1,maxHp:1,
     order:{kind:'hold',tx:Math.floor(x),ty:Math.floor(y),k:-1},
     stance:2,ab:1000,path:[],repath:0,fight:0}];
 });
 await page.waitForSelector('#hero-aim.ready',{timeout:20000});
 await tap('[data-hero="strike"]');
 await page.waitForFunction(()=>window.notices.some(t=>t.includes('Last stand')),{timeout:25000});
 await shot('last-stand');
 const record=await evalJs(()=>__hc.app.s.generals[0].command?.service?.rowan);
 assert.equal(record?.personal,1);
 assert.equal(record?.stands,1);
 console.log('Direct strike counted one personal victory, showed a last stand and saved the officer record.');
}
