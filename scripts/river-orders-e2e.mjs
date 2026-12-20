// Stage a charted river, two idle companies and six ships. All orders use
// actual touch events in the built client. The clock advances via step().
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function exercise({page,evalJs,wait,tapSel,tapTile,ff,shot,viewMode}) {
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:9000});
    await page.$eval(selector,e=>e.scrollIntoView({block:e.closest('h2')?'nearest':'center',behavior:'instant'}));
    await page.waitForFunction(sel=>{
      const e=document.querySelector(sel);
      if(!e || e.disabled) return false;
      const r=e.getBoundingClientRect();
      return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    },{timeout:10000},selector);
    const [hit,w,h]=await evalJs(sel=>{
      const e=document.querySelector(sel),r=e.getBoundingClientRect();
      return [e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),r.width,r.height];
    },selector);
    assert(hit && (!selector.includes('helm:') || w>=43.99 && h>=43.99),selector+' blocked or small '+[w,h,hit]);
    assert(await tapSel(selector,{wait:200}),selector);
  };
  const act=a=>tap('[data-a="helm:'+a+'"]');
  const check=async label=>{
    const size=await page.$eval('#sheet',e=>[e.clientWidth,e.scrollWidth]);
    assert(size[0]>=size[1]-1,label+' sheet width '+size);
    await shot(viewMode+'-orders-'+label);
  };
  for(const key of ['new','tut:0','start','brief-go']){
    if(key==='tut:0')await page.$eval('#seed',e=>e.value='4242');
    await tap('[data-s="'+key+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s && !__hc.view.pending);
  await wait(300);
  assert(await tapSel('#clock',{wait:250}));
  assert.equal(await evalJs(()=>__hc.app.speed),0);
  const {ships,troops}=await evalJs(()=>{
    const {app,sim,center}=__hc,s=app.s;
    s.terrain.fill(0);
    s.explored.fill(1);
    s.ships=[];s.companies=[];s.camps=[];
    for(const k of s.kingdoms)k.ai.next=500;
    for(let x=5;x<=22;x++)s.terrain[14*s.w+x]=4;
    for(let i=0;i<6;i++){
      const x=8+i,home=sim.placeBuilding(s,s.kingdoms[0],'harbor',x,14,true);
      s.ships.push({id:s.nextId++,owner:0,home:home.id,type:i && i!==5?'cutter':'barge',x:x+.5,y:14.5,hp:80,maxHp:80,
        heading:0,path:[],order:{kind:'hold',tx:x,ty:14},cargo:0});
    }
    for(let x=8;x<=9;x++)s.companies.push({id:s.nextId++,type:'militia',owner:0,x:x+.5,y:13.5,hp:100,maxHp:110,
      order:{kind:'hold',tx:x,ty:13,k:-1},path:[],repath:0,fight:0,stance:2});
    s.tick+=5;s.time+=1;sim.reveal(s);center(11.5,14.5,.43);app.ui++;
    return {ships:s.ships.map(v=>v.id),troops:s.companies.map(c=>c.id)};
  });
  const [barge,leader,...followers]=ships;
  const fleet=()=>evalJs(()=>__hc.app.s.ships);
  await tap('#nav-army');await tap('#fleet-open');await check('fleet');
  await act('open,'+leader);
  await act('turn,'+leader+',right');
  assert(Math.abs((await fleet())[1].heading+Math.PI/2)<1e-6);
  await check('cutter');
  await act('escort,'+leader+','+barge);
  assert.equal((await fleet())[1].station.lead,barge);
  await act('hold,'+leader);
  for(const id of followers)await act('join,'+leader+','+id);
  await act('formation,'+leader+',wedge');
  assert((await fleet()).slice(2).every(v=>v.station.role==='wedge'));
  await check('squadron');
  const helper=followers.at(-1);
  await act('release,'+leader+','+helper);
  assert(!(await fleet()).at(-1).station);
  await tap('#sheet h2 [data-a="tab:fleet"]');
  await act('open,'+barge);
  await page.$eval('#sheet [data-a^="helm:ferry,"]',e=>e.scrollIntoView({block:'center',behavior:'instant'}));
  await wait(240);
  await check('barge');
  const single=process.env.SINGLE_BARGE==='1';
  await act('ferry,'+barge+','+(single?'':'group,'+helper+',')+troops.join(','));
  assert.equal((await fleet())[0].passenger.id,troops[0]);
  assert.equal(await evalJs(()=>__hc.app.sail),'land');
  await evalJs(()=>__hc.center(16.5,15.5,.40));
  await wait(200);await tapTile(16,15);
  assert.equal((await fleet())[0].convoy.goal,await evalJs(()=>15*__hc.app.s.w+16));
  const sent=await fleet();
  if(single)assert(!sent.at(-1).convoy);
  else{
    assert.equal(sent.at(-1).convoy.goal,sent[0].convoy.goal);
    assert.equal(sent.at(-1).pickup,troops[1]);
    await ff(5);
    const crossing=await fleet();
    assert.equal(crossing.at(-1).passenger.id,troops[1]);
    assert(crossing.at(-1).landing && crossing[0].landing);
    assert.notDeepEqual(crossing.at(-1).landing,crossing[0].landing);
    await shot(viewMode+'-orders-crossing');
  }
  await ff(55);
  assert(!(await fleet())[0].convoy);
  const arrived=await evalJs(ids=>__hc.app.s.companies.filter(c=>ids.includes(c.id)).map(c=>Math.floor(c.y)),troops);
  assert.deepEqual(arrived,[15,15]);
  assert(!(await fleet()).at(-1).convoy);
  console.log('PASS '+(single?'single-barge round trips':'two-barge convoy on one landing order')+' with distinct destinations');
}
