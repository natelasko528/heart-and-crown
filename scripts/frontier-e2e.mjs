import assert from 'node:assert/strict';
export const waitUntil='load';
// Use ordinary resources and construction, advance to the first theft, then play at real speed.
export default async function game({page,evalJs,shot,tapSel,wait}){
  const wardens=process.env.WARDENS==='1';
  const tap=async selector=>{
    await page.waitForSelector(selector,{visible:true,timeout:15000});
    await page.$eval(selector,e=>e.scrollIntoView({block:'nearest',behavior:'instant'}));
    if(wardens)await wait(240);
    assert(await tapSel(selector),selector);
  };
  for(const key of ['new','tut:0'])await tap('[data-s="'+key+'"]');
  await page.$eval('#seed',e=>{e.value='1739';e.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const key of ['start','brief-go'])await tap('[data-s="'+key+'"]');
  await tap("#clock");
  if(process.env.FARM_WATCH==='1'){
    await evalJs(()=>{
      const {app,step,sim}=__hc,s=app.s,k=s.kingdoms[0];
      const cell=s.explored.map((_,i)=>({x:i%s.w,y:Math.floor(i/s.w)}))
        .filter(t=>!sim.canPlace(s,k,'farm',t.x,t.y)).sort((a,b)=>Math.hypot(a.x-k.hx,a.y-k.hy)-Math.hypot(b.x-k.hx,b.y-k.hy))[0];
      const farm=sim.placeBuilding(s,k,'farm',cell.x,cell.y);
      while(farm.prog<1&&s.time<80)step(s);
      app.ui++;
    });
    await tap('#nav-army');await tap('#house-skill');
    const id=await evalJs(()=>__hc.app.s.companies.find(c=>c.owner===0).id);
    await tap('#co-'+id);await tap('[data-a="swear:rescues,'+id+'"]');
    await page.waitForSelector('#watch-farm',{visible:true,timeout:5000});
    await wait(300);await shot('farm-order');await tap('#watch-farm');
    const data=await evalJs(()=>{
      const {app,step}=__hc,s=app.s;
      while(!s.swornDeeds&&s.time<150)step(s);
      app.ui++;
      const company=s.companies.find(c=>c.honors?.oath);
      return [s.time,company.honors,company.xp];
    });
    console.log('Farm watch from a fresh game',data);
    assert(data[1].oath.kept===1&&data[2]===80&&!data[1].defended&&!data[1].rescues);
    await wait(500);await shot('watch-earned');return;
  }
  if(process.env.OATH_SCOUT==='1'){
    await tap('#nav-army');await tap('#house-skill');
    const id=await evalJs(()=>__hc.app.s.companies.find(c=>c.owner===0).id);
    await tap('#co-'+id);await tap('[data-a="swear:away,'+id+'"]');
    await page.waitForSelector('#oath-scout',{visible:true,timeout:5000});
    await wait(350);await shot('vanguard');await tap('#oath-scout');
    await page.waitForFunction(()=>__hc.app.s.generals[0].field?.kind==='explore');
    assert(!await evalJs(()=>__hc.app.tab));await shot('exploring');
    console.log('Vanguard oath to general exploration passed from a new game.');
    return;
  }
  const status=await evalJs(defend=>{
    const {app,sim,step}=__hc,s=app.s,k=s.kingdoms[0];
    app.speed=0;
    const farms=[];
    while(s.time<605&&!s.over){
      step(s);
      if(s.event){
        const e=s.event,pick=sim.EVENTS[e.id].choices.findIndex(c=>{
          const cost=c.costFn?.(e.data)??c.cost;
          return !c.why?.(s,k,e.data)&&(!cost||sim.canAfford(k,cost));
        });
        if(pick>=0)sim.resolveEvent(s,pick);
      }
      if(s.tick%100===1&&farms.length<4){
        const options=s.explored.map((_,i)=>({x:i%s.w,y:Math.floor(i/s.w)})).filter(t=>!sim.canPlace(s,k,'farm',t.x,t.y));
        const d=t=>Math.hypot(t.x-k.hx,t.y-k.hy);
        const site=options.sort((a,b)=>d(b)-d(a))[0];
        if(site&&sim.placeBuilding(s,k,'farm',site.x,site.y))farms.push(site);
      }
      const warning=defend&&s.toasts.find(t=>t.text.includes('riding for your')&&t.x!==undefined);
      if(warning&&s.time-warning.t>=3-1e-6){
        app.ui++;
        return {id:s.bAt[warning.y*s.w+warning.x],farms,warning,clock:sim.fmtTime(s.time)};
      }
      const thief=s.companies.find(c=>c.stolen);
      if(thief){
        app.ui++;
        return {id:thief.id,seed:s.seed,farms,clock:sim.fmtTime(s.time),last:s.toasts.slice(-1)};
      }
    }
    return {noLoot:true,seed:s.seed,farms};
  },wardens);
  console.log(status);assert(status.id);
  if(wardens){
    await wait(500);
    await tap('#nav-army');await tap('#house-skill');
    const id=await evalJs(()=>__hc.app.s.companies.find(c=>c.owner===0).id);
    await tap('#co-'+id);await tap('[data-a="swear:rescues,'+id+'"]');
    await wait(300);await shot('new-wardens');
    await tap('#sheet .x');
    if(await evalJs(()=>!!document.querySelector('#cmd-x')?.offsetWidth))await tap('#cmd-x');
    await page.waitForSelector('[data-a^="defend-site:"]',{visible:true,timeout:11000});
    await shot('threat');
    await tap('[data-a^="defend-site:"]');
    assert.equal(await evalJs(id=>__hc.app.s.companies.find(c=>c.id===id).order.id,id),status.id);
    const earned=await evalJs(()=>{
      const {app,sim,step}=__hc,s=app.s;
      while(s.time<310&&!s.over&&!s.swornDeeds?.rescues)step(s);
      app.ui++;
      return {clock:sim.fmtTime(s.time),result:s.swornDeeds?.rescues,xp:s.companies.find(c=>c.honors?.oath)?.xp};
    });
    console.log(earned);
    assert(earned.result&&earned.xp>=80);
    await page.waitForFunction(()=>document.querySelector('#toasts').innerText.includes('Oath kept'),{timeout:6000});
    await wait(400);await shot('earned');return;
  }
  await wait(450);
  await shot('theft');await tap('#clock');await tap('[data-a="supplies:'+status.id+'"]');
  await page.waitForFunction(()=>document.querySelector("#speed .on")?.textContent==="¼×",{timeout:5000});
  await wait(250);await shot('respond');await tap('[data-a="intercept:'+status.id+'"]');
  if(!await evalJs(()=>__hc.app.speed))await tap('#field-clock');
  await page.waitForSelector('#toasts .recovered',{visible:true,timeout:20000});
  const receipt=await page.$eval('#toasts .recovered',e=>e.innerText);
  assert.match(receipt,/Recovered 25 food and 15 gold/);
  assert.match(receipt,/\+1 training point/);
  console.log(receipt);await shot('saved');
}
