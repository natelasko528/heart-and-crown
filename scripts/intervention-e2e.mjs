import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function intervention({page,evalJs,tapSel,shot}){
 const tap=async selector=>{
  await page.waitForSelector(selector,{visible:true,timeout:45000});
  await page.$eval(selector,e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  assert.ok(await tapSel(selector),selector);
 };
 await tap('[data-s="new"]');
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
   const deed=document.getElementById('hero-deed');
   new MutationObserver(()=>{
     if(!deed.hidden&&!window.awardedAt)window.awardedAt=performance.now();
     else if(deed.hidden&&window.awardedAt&&!window.readFor)window.readFor=performance.now()-window.awardedAt;
   }).observe(deed,{attributes:true,attributeFilter:['hidden']});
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
 const notice=()=>page.waitForSelector('#hero-deed:not([hidden])',{visible:true,timeout:25000});
 async function check(title,detail){
   const out=await evalJs(()=>{
     const deed=document.getElementById('hero-deed'),b=deed.getBoundingClientRect();
     const conflicts=[...document.querySelectorAll('#hero-head button,#hero-tools button,#hero-finesse button,#arm-open,#hero-aim,#hero-stick,#hero-hint')].filter(el=>{
       const r=el.getBoundingClientRect();
       return r.width&&r.right>b.left&&r.left<b.right&&r.bottom>b.top&&r.top<b.bottom;
     }).map(e=>e.id||e.dataset.hero);
     return {title:deed.firstElementChild.textContent,detail:deed.lastElementChild.textContent,conflicts,
        fits:b.width>0&&b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight&&deed.scrollWidth<=deed.clientWidth+1,
        animated:getComputedStyle(deed).animationName!=='none',reduced:matchMedia('(prefers-reduced-motion:reduce)').matches};
   });
   assert.equal(out.title,title);
   assert.match(out.detail,detail);
   assert(out.fits,JSON.stringify(out));
   assert.deepEqual(out.conflicts,[]);
   if(out.reduced)assert(!out.animated);
 }
 await notice();
 await check('Last stand',/Defeated a company/);
 // A new tactical prompt must not cancel the award.
 await tap('#hero-pause');
 await page.waitForFunction(()=>!__hc.app.speed);
 await check('Last stand',/Defeated a company/);
 await shot('last-stand');
 const record=await evalJs(()=>__hc.app.s.generals[0].command?.service?.rowan);
 assert.equal(record?.personal,1);
 assert.equal(record?.stands,1);
 await tap('#hero-pause');
 await page.waitForFunction(()=>window.readFor>0,{timeout:30000});
 const duration=await evalJs(()=>window.readFor);
 assert(duration>=3200);
 // A bandit packing a stolen sack. The real strike returns the stolen goods
 // even when a nonlethal hit lets the carrier get away.
 await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
 await evalJs(()=>{
   const s=__hc.app.s,h=s.generals[0],x=h.x,y=h.y-.85;
   h.hp=h.maxHp;
   s.companies=[{id:s.nextId++,owner:-1,type:'bandits',x,y,hp:80,maxHp:80,
     order:{kind:'recall',tx:Math.floor(x),ty:Math.floor(y-5),k:-1},
     camp:-1,stolen:{food:25,gold:15,depart:s.time+5},fight:0,path:[],repath:0}];
 });
 await page.waitForSelector('#hero-aim.ready',{timeout:20000});
 await tap('[data-hero="strike"]');
 await notice();
 await check('Supplies recovered',/\+25 food · \+15 gold/);
 await shot('rescue');
 assert.equal(await evalJs(()=>__hc.app.s.generals[0].command.service.rowan.rescues),1);
 await tap('#hero-map');
 assert(!await evalJs(()=>document.querySelector('#hero-layer').open));
 console.log('Last stand visible for '+Math.round(duration)+'ms through a pause prompt. One personal victory and one rescue recorded.');
}
