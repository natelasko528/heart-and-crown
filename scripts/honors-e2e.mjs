import { checkContrast } from './control-contrast.mjs';
// Stage one veteran and a final blow, then inspect both records through the game's controls.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function honors({page,evalJs,shot,tapSel,wait}){
  async function show(selector){
    await page.waitForSelector(selector,{visible:true,timeout:25000});
    await page.$eval(selector,e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    await wait(180);
  }
  async function tap(selector){await show(selector);assert(await tapSel(selector),selector);}
  for(const key of ['new','tut:0'])await tap('[data-s="'+key+'"]');
  await page.$eval('#seed',e=>{e.value='1739';e.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const key of ['start','brief-go'])await tap('[data-s="'+key+'"]');
  await page.waitForFunction(()=>!__hc.view.pending);
  await tap('#clock');
  const id=await evalJs(()=>{
    const {app,center,sim,step}=__hc,s=app.s,g=s.generals[0],k=s.kingdoms[0];
    app.speed=0;
    const x=k.hx+2,y=k.hy+2;
    const v={id:s.nextId++,sk:'village',x,y:y-1,name:'Ashby',friend:0,next:s.time+60};
    s.sites=[v];s.camps=[];s.companies=[];
    const c=sim.spawnCompany(s,k,'militia');
    Object.assign(c,{x:x+.5,y:y+1.25,origin:v.name,xp:200,order:{kind:'hold',tx:x,ty:y+1,k:-1}});
    g.x=x-.7;g.y=y+.9;step(s);
    for(const attacker of [c,'general']){
      const enemy={id:s.nextId++,type:'bandits',owner:-1,x:x+.9,y:y+.5,hp:1,maxHp:80,
        path:[],fight:0,repath:0,order:{kind:'recall',tx:x,ty:y,k:-1},camp:-1,stolen:{food:25,gold:15}};
      s.companies.push(enemy);
      sim.hurtCompany(s,enemy,100,0,attacker);
    }
    s.tick+=20;s.time+=4;
    sim.reveal(s);s.explored[v.y*s.w+x]=1;
    app.cam.z=1.55;center(x+.5,y+.5,.60);app.ui++;
    return c.id;
  });
  await wait(640);await shot('standard');
  await tap('#nav-army');
  const row='#co-'+id;await show(row);
  const story=await page.$eval(row,e=>e.innerText);
  for(const text of ['of Ashby','With Rowan Vale 1','Rescues 1'])assert(story.includes(text),story);
  assert(await page.$eval('#sheet',e=>e.scrollWidth<=e.clientWidth+1));
  if(await evalJs(()=>innerWidth>=360&&innerWidth<600&&innerHeight>=780)){
    assert(await evalJs(()=>{
      const tip=document.querySelector('#sheet .army-tip').getBoundingClientRect();
      return tip.top>=document.querySelector('#sheet h2').getBoundingClientRect().bottom;
    }),'Army instructions should be below the pinned header');
    const map=await evalJs(()=>{
      const {app,project}=__hc, c=app.s.companies[0];
      const [x,y]=project(c.x,c.y),sheet=document.querySelector('#sheet').getBoundingClientRect();
      const sizes=['#clock','#general-open','#nav-army'].map(q=>{const r=document.querySelector(q).getBoundingClientRect();return [q,r.width,r.height]});
      return {x,y,sheet:sheet.top,sizes};
    });
    console.log('Visible formation and action targets',map);
    assert(map.y+28<map.sheet&&map.y>135);
    assert(map.sizes.every(([,w,h])=>w>=44&&h>=44));
  }
  await shot('company');
  const checks=await evalJs(()=>{
    const read=q=>getComputedStyle(document.querySelector(q));
    const luminance=rgb=>rgb.match(/[0-9]+/g).slice(0,3).reduce((acc,n,i)=>{
      const v=n/255;
      return acc+[.2126,.7152,.0722][i]*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
    },0);
    const contrast=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    const lock='#sheet .item.lock', bg=luminance(read(lock).backgroundColor);
    return {tierContrast:contrast(bg,luminance(read(lock+' .t i').color)),stock:read('#chip-food img').width,
      costs:read(lock+' .cost img').width,overflow:document.documentElement.scrollWidth-innerWidth};
  });
  console.log('Armoury legibility',checks);
  assert(checks.tierContrast>=4.5&&checks.overflow<=1);

  await tap('#general-open');await tap('#hero-career');await page.waitForSelector('#hero-service',{visible:true});await wait(180);
  assert(await evalJs(()=>{
    const layer=document.querySelector('#hero-layer'),r=document.querySelector('#hero-service').getBoundingClientRect();
    return layer.scrollTop===0&&r.top>=document.querySelector('.school-head').getBoundingClientRect().bottom&&
      r.bottom<=layer.getBoundingClientRect().bottom&&layer.scrollWidth<=layer.clientWidth+1;
  }));
  assert(await page.$eval('#hero-service',e=>e.textContent.includes('Rescues 1')&&e.textContent.includes('Victories 1')));
  await checkContrast(page,[['#hero-service'],['#school-marshal-1'],['#school-marshal-2']]);
  assert.match(await page.$eval('#service-bond',e=>e.innerText),/of Ashby.*First victory with Rowan Vale/);
  await shot('service');
  console.log('Army and Command school show the correct company and officer awards.');
}
