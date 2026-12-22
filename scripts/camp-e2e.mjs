// Stage a raid, then use the regular map and field controls for every order.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function camp({page,evalJs,shot,tapSel,tapTile,ff,wait,viewMode}){
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:45000});
    await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    const [w,h,hit]=await page.evaluate(selector=>{ // one round trip: the clock may be rebuilt between a lookup and a read
      const e=document.querySelector(selector),r=e.getBoundingClientRect();
      return [r.width,r.height,e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))];
    },selector);
    assert(hit && w>=43.99 && h>=43.99,selector+' blocked or small '+[w,h,hit]);
    assert(await tapSel(selector));
  };
  for(const key of ['new','tut:0'])await tap('[data-s="'+key+'"]');
  await page.$eval('#seed',e=>{e.value='1739';e.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const key of ['start','brief-go'])await tap('[data-s="'+key+'"]');
  await tap('#clock');
  const scene=async (army=false)=>evalJs(army=>{
    const {app,center,sim}=__hc,s=app.s,k=s.kingdoms[0],h=s.generals[0];
    const cp={id:s.nextId++,kind:'camp',x:10,y:12,hp:420,maxHp:420,next:500,gar:500};
    s.camps=[cp];s.bounty={camp:cp.id,gold:60,until:200};
    for(let y=10;y<=16;y++)for(let x=8;x<=12;x++)s.terrain[y*s.w+x]=0;
    for (const realm of s.kingdoms) realm.ai.next=500;
    app.speed=0;app.selE=0;app.sel=[];h.x=10.5;h.y=14.5;h.yaw=0;
    s.companies=[{id:s.nextId++,owner:-1,type:'bandits',camp:cp.id,x:10.5,y:11.5,
      hp:80,maxHp:80,order:{kind:'raid',tx:k.hx,ty:k.hy,k:0,id:k.keepId},path:[],repath:0,fight:0}];
    if(army)for(let i=0;i<3;i++)s.companies.push({id:s.nextId++,type:'militia',owner:0,
      x:9.5+i,y:14.5,hp:110,maxHp:110,order:{kind:'hold',tx:9+i,ty:14,k:-1},fight:0,path:[],repath:0});
    s.tick+=5;s.time+=1;sim.reveal(s);s.explored[cp.y*s.w+cp.x]=1;
    app.cam.z=1.1;center(cp.x,cp.y+.5,.45);app.ui++;
    return cp;
  },army);
  const cp=await scene();
  const target=()=>evalJs(()=>__hc.app.s.generals[0].field?.target);
  await page.waitForSelector('#raid-camp',{visible:true});await shot('raid');
  await tap('#raid-camp');await shot('options');
  assert.equal(await page.$eval('#e-attack',el=>el.textContent),'Raise troops');
  assert(!await target());
  await tap('#camp-general');
  assert.deepEqual(await target(),{type:'camp',id:cp.id});
  await tap('#field-hold');assert(!await target());
  await tap('#field-attack');
  await tapTile(cp.x,cp.y);
  assert.deepEqual(await target(),{type:'camp',id:cp.id});
  await evalJs(()=>{__hc.app.s.companies=[]});
  await ff(4);await wait(300);await shot('hit');
  assert(await evalJs(()=>__hc.app.s.camps[0].hp<420));
  await ff(50);await wait(300);await shot('burned');
  const tally=()=>evalJs(()=>{const s=__hc.app.s;return [s.camps.length,s.kingdoms[0].stats.camps,s.bounty]});
  assert.deepEqual(await tally(),[0,1,null]);
  await tap('#field-close');
  const second=await scene(true);
  await tap('#raid-camp');await shot('army');
  await tap('#e-attack');
  assert(await evalJs(id=>__hc.app.s.companies.filter(c=>c.owner===0).every(c=>c.order.id===id&&c.order.tt==='camp'),second.id));
  await ff(80);await wait(250);await shot('won');
  assert.deepEqual(await tally(),[0,2,null]);
  await tap('#cmd-x');
  await scene();
  await evalJs(()=>{const {app}=__hc,s=app.s; s.companies[0].camp=-1;s.companies[0].paid=1;app.ui++});
  await page.waitForFunction(()=>document.querySelector('#raid')?.textContent.includes('Hired'));
  assert(!await page.$('#raid-camp'));
  console.log('One tap, general, cancellation, camp footprint, damage, army, two bounties and hired raid passed.');
  if(viewMode==='3d'){
    await evalJs(()=>{const {app}=__hc,s=app.s; s.companies=[]; s.generals[0].y=13.5;
      s.camps[0].hp=10;app.ui++});
    await tap('#nav-army');await tap('#general-open');
    for(const choice of ['courage','discipline']){
      await tap('#hero-'+choice);
      assert.equal(await evalJs(()=>__hc.app.s.generals[0].rallyTraining),choice);
    }
    await shot('training');await tap('#hero-enter');
    await page.waitForSelector('[data-hero="strike"]',{visible:true,timeout:45000});
    await shot('field');
    await tap('[data-hero="strike"]');
    await page.waitForFunction(()=>__hc.app.s.camps.length===0,{timeout:18000});
    await shot('cleared');
    assert.deepEqual(await tally(),[0,3,null]);
    console.log('First-person tap cleared the damaged camp.');
  }
}
