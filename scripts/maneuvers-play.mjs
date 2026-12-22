// Stage five companies. Issue all commands through the live controls.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function routes({page,evalJs,shot,tapSel,drag,wait,viewMode}){
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:45000});
    await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    await evalJs(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true)))));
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
  await evalJs(()=>{
    const {app,center,sim}=__hc,s=app.s;
    for(let y=8;y<=21;y++)for(let x=7;x<=20;x++)s.terrain[y*s.w+x]=0;
    s.companies=[];s.camps=[];for(const realm of s.kingdoms) realm.ai.next=500;
    for(let i=0;i<5;i++)s.companies.push({id:s.nextId++,type:'militia',owner:0,
      x:12.5+i,y:16.5,hp:110,maxHp:110,order:{kind:'hold',tx:12+i,ty:16,k:-1},fight:0,path:[],repath:0});
    s.tick+=5;s.time+=1;sim.reveal(s);s.explored.fill(1);app.cam.z=.85;center(14.5,14.5,.52);app.ui++;
  });
  const act=a=>tap('[data-a="'+a+'"]');
  await tap('#nav-army');await tap('#army-banners');await act('bannerall');
  await act('rallyhero');assert(await evalJs(()=>__hc.app.s.kingdoms[0].banners.reinforce));
  await tap('#plot-route');
  const board=selector=>tap('#march-board '+selector);
  const point=async(x,y)=>page.$eval('#march-board canvas',(e,x,y)=>{
    const r=e.getBoundingClientRect(),s=__hc.app.s;
    return [r.x+r.width*(x+.5)/s.w,r.y+r.height*(y+.5)/s.h];
  },x,y);
  const place=async(x,y)=>{await page.touchscreen.tap(...await point(x,y));await wait(150)};
  const layout=async()=>{
    const [w,h]=await page.$eval('#march-board',e=>[e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight]);
    assert(w<=1&&h<=1,'Planner overflow '+[w,h]);
  };
  await layout();
  await place(10,10);await board('[data-kind="amove"]');await place(17,10);
  await board('[data-loop]');await place(17,18);await place(10,18);
  await board('[data-point="1"]');
  await drag(...await point(16,10),...await point(19,10));
  await shot('patrol');await layout();
  await board('[data-go]');
  const read=()=>evalJs(()=>__hc.app.s.companies.map(c=>c.order.trip));
  const first=await read();
  assert.equal(first.length,5);
  for(const route of first){
    assert(route?.loop);
    assert.deepEqual(route.posts.map(p=>[p.x,p.y,p.kind]),[[10,10,'move'],[16,10,'amove'],[17,18,'amove'],[10,18,'amove']]);
    assert.deepEqual(route.posts[1].line,{dx:3,dy:0,width:4});
  }
  assert.equal(await evalJs(()=>__hc.app.s.generals[0].order),'follow');
  assert.equal(await evalJs(()=>__hc.app.speed),0);
  await tap('#cmd-more');await tap('#cmd-banners');await tap('#plot-route');
  await board('[data-point="0"]');await board('[data-undo]');
  assert.equal((await page.$$('#march-board .trip-points [data-point]')).length,4);
  await board('[data-clear]');await board('[data-close]');
  assert.deepEqual(await read(),first);
  console.log('Rally to general, touch route, drag frontage, patrol, edit and cancel passed',viewMode);
}
