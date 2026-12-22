// Touch simulation in the built game. Fast-forward training while paused.
import assert from 'node:assert/strict';
export const waitUntil='domcontentloaded';
export default async function test({page,tapSel,wait,ff,shot,viewMode}){
  async function tap(sel){
    await page.waitForSelector(sel,{visible:true,timeout:45000});
    await page.$eval(sel,el=>el.scrollIntoView({block:'nearest',behavior:'instant'}));
    assert(await tapSel(sel),sel);
  }
  const mouse=process.env.INPUT==='mouse';
  const hit=async(sel,u,v,button='left')=>{
    const [x,y]=await page.$eval(sel,(el,u,v)=>{
      const r=el.getBoundingClientRect(),x=r.left+r.width*u,y=r.top+r.height*v;
      if(document.elementFromPoint(x,y)!==el)throw Error('Covered '+sel);
      return [x,y];
    },u,v);
    if(mouse)await page.mouse.click(x,y,{button});
    else await page.touchscreen.tap(x,y);
    await wait(260);
  };
  const check=async(sel)=>{
    const issues=await page.$$eval(sel,els=>els.flatMap(el=>{
      const {left,top,width:w,height:h}=el.getBoundingClientRect();
      if(!w||!h)return [];
      return left<0||top<0||left+w>innerWidth+.5||top+h>innerHeight+.5||
        !el.contains(document.elementFromPoint(left+w/2,top+h/2))?[el.className]:[];
    }));
    assert.deepEqual(issues,[]);
  };
  const state=()=>page.evaluate(()=>{
    const {app}=__hc,s=app.s;
    return {cam:app.cam,sel:app.sel,leader:s.generals[0].field,orders:s.companies.filter(c=>!c.owner).map(c=>c.order)};
  });
  await tap('[data-s=new]');await tap('[data-s="more"]');await tap('[data-s="pace:short"]');
  await tap('#seed');await page.keyboard.down('Control');await page.keyboard.press('a');await page.keyboard.up('Control');await page.keyboard.type('1739');
  for(const step of ['tut:0','start','brief-go'])await tap('[data-s="'+step+'"]');
  await page.waitForFunction(()=>window.__hc.app.s&&!__hc.view.pending,{timeout:70000});
  assert.equal(await page.evaluate(()=>!!document.querySelector('#app.depth')),viewMode==='3d');
  await tap('#clock');await wait(550);
  const dial='.mm-dial',large='.mm-large';
  // Phones start with the map tray folded away; one tap brings it back and the choice is kept.
  if(page.viewport().width<600){
    await page.waitForSelector('.mm-restore',{visible:true});
    assert.equal(await page.$eval(dial,e=>e.getBoundingClientRect().width),0,'Folded by default on a phone');
    await tap('.mm-restore');
  }
  await page.waitForSelector(dial,{visible:true});
  await shot('start');
  const before=await state();
  await hit(dial,.33,.32);
  const after=await state();
  assert.notDeepEqual(after.cam,before.cam);
  assert.deepEqual(after.leader,before.leader);
  await tap('.mm-fold');await tap('.mm-restore');await tap('.mm-expand');
  await page.waitForSelector(large,{visible:true});
  await shot('expanded');await check('#minimap .mm-pop button,.mm-large');
  await hit(large,.58,.58);
  assert(await page.$eval('.mm-general',el=>el.disabled),'Hidden terrain cannot be probed by a general');
  assert(await page.$eval('.mm-pin',el=>el.textContent.includes('Scout first')));
  assert.deepEqual(await state(),after);
  await tap('.mm-look');await wait(300);
  await page.keyboard.press('n');await page.waitForSelector(large,{visible:true});
  await page.keyboard.press('Escape');await page.waitForSelector(large,{hidden:true});
  console.log('Pan, collapse, restore, inspect, view, keyboard and dismissal passed.');
  await tap('#home');await tap('#nav-army');await tap('#train-militia');
  await ff(16);await wait(600);await tap('#sheet .x');await wait(450);
  const [tile,other]=await page.evaluate(()=>{
    const tiles=[];
    const {app:{s},sim}=__hc,c=s.companies.find(c=>!c.owner);
    for(let y=1;y<s.h-1;y++)for(let x=1;x<s.w-1;x++){
      const i=y*s.w+x,d=Math.hypot(c.x-x-.5,c.y-y-.5);
      if(s.explored[i]&&s.terrain[i]<2&&!s.bAt[i]&&d>2.6&&d<4.8&&sim.canReach(s,c,x,y))
        tiles.push({u:(x+.5)/s.w,v:(y+.5)/s.h,x,y});
      if(tiles.length===2)return tiles;
    }
  });
  assert(tile&&other);
  await tap('.mm-expand');await hit(large,tile.u,tile.v);
  await tap('.mm-general');await wait(400);
  const lead=(await state()).leader;
  assert.deepEqual([lead.x,lead.y],[tile.x,tile.y]);
  await shot('leader');
  console.log('General dispatch passed.');
  if(mouse){
    await hit(dial,other.u,other.v,'right');
    const order=(await state()).leader;
    assert.deepEqual([order.x,order.y],[other.x,other.y]);
    await hit(dial,.58,.58,'right');
    await page.waitForSelector('.mm-pop[open] .mm-send:disabled',{visible:true});
    assert.deepEqual((await state()).leader,order);
    await page.keyboard.press('Escape');
    console.log('Right-click order and unexplored terrain guard passed.');
  }
  await tap('[data-a="field:close"]');
  await tap('.mm-expand');await hit(large,tile.u,tile.v);await tap('.mm-army');await wait(350);
  const group=await state();
  assert(group.sel.length&&group.leader?.kind==='move'&&group.orders[0]?.kind==='move');
  assert.deepEqual([group.orders[0].tx,group.orders[0].ty],[tile.x,tile.y]);
  console.log('Send army from a clear selection passed.');
  await tap('#cmd-x');await tap('#armyall');await wait(420);
  const selected=await state();
  await hit(dial,.14,.23);
  const moved=await state();
  assert.deepEqual(moved.sel,selected.sel);assert.deepEqual(moved.orders,selected.orders);
  await tap('.mm-expand');await hit(large,other.u,other.v);
  await shot('group-order');await tap('.mm-send');await wait(350);
  const sent=await state();
  assert.deepEqual([sent.leader.x,sent.leader.y],[other.x,other.y]);
  assert.deepEqual([sent.orders[0].tx,sent.orders[0].ty],[other.x,other.y]);
  assert.equal(sent.orders[0]?.kind,'move');
  await shot('march');
  console.log('Selected company and general issued joint orders.');
  if(mouse){
    // Put a bandit just across a tile boundary, within the normal screen
    // hit radius. A pin must still order a march to the tile we chose.
    await page.evaluate(({x,y})=>{
      const {s}=__hc.app,unit=s.companies.find(c=>c.owner===0);
      s.companies.push({...structuredClone(unit),owner:-1,id:s.nextId++,x:x+1.01,y:y+.5});
    },tile);
    await wait(300);await tap('.mm-expand');await hit(large,tile.u,tile.v);
    await tap('.mm-send');await wait(300);
    const [company]=(await state()).orders;
    assert.deepEqual([company.kind,company.tx,company.ty],['move',tile.x,tile.y]);
    console.log('Adjacent bandit did not intercept the minimap order.');
  }
  if(process.env.SIZES){
    for(const [width,height] of [[320,568],[844,390],[1024,768],[1280,830]]){
      await page.setViewport({...page.viewport(),width,height});await wait(670);
      await shot('hud-'+width);await check('#minimap button,.mm-dial,#cmd button,#orbit button');
      await page.keyboard.press('n');await wait(400);await shot('detail-'+width);
      await check('.mm-pop button,.mm-large');await page.keyboard.press('Escape');await wait(300);
      console.log('Minimap controls clear at',width);
    }
  }
}
