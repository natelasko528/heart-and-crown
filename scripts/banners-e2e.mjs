// Stage five companies. Issue all commands through the live controls.
import assert from 'node:assert/strict';
export const waitUntil='load';
export default async function banners({page,evalJs,shot,tapSel,tapTile,ff,wait,viewMode}){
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
    s.tick+=5;s.time+=1;sim.reveal(s);app.cam.z=.85;center(14.5,14.5,.52);app.ui++;
  });
  const read=()=>evalJs(()=>__hc.app.s.kingdoms[0].banners);
  const selected=()=>evalJs(()=>__hc.app.sel);
  const act=a=>tap('[data-a="'+a+'"]');
  await tap('#nav-army');await tap('#army-banners');await shot('groups');
  await act('bannerall');
  const five=await selected();
  assert.equal(five.length,5);
  await act('bannersave:0');
  assert.deepEqual((await read()).groups[0],five);
  await act('bannerjoin:1');await act('bannerjoin:0');
  assert.equal((await read()).join,0);
  await act('shape:Wedge');await shot('wedge');
  assert.equal((await read()).shape,'Wedge');
  assert(await page.$eval('#sheet',el=>el.scrollWidth<=el.clientWidth+1));
  await act('bannerpick:0');
  assert.deepEqual(await selected(),five);
  assert(await evalJs(()=>__hc.app.s.companies.every(c=>c.order.kind==='hold')));
  await evalJs(()=>__hc.center(14.5,14.5,.52));await wait(250);
  await tapTile(14,14);
  const slots=await evalJs(()=>__hc.app.s.companies.map(c=>[c.order.tx,c.order.ty]));
  assert.equal(new Set(slots.map(String)).size,5);
  assert.deepEqual(slots.map(t=>t[1]).sort(),[14,15,15,16,16]);
  await shot('orders');
  await tap('#cmd-more');await tap('#cmd-banners');
  await act('shape:Column');
  await act('bannerjoin:0');assert.equal((await read()).join,undefined);
  await act('bannerrally');
  await evalJs(()=>__hc.center(14.5,14.5,.52));await wait(250);
  await tapTile(14,14);
  assert.deepEqual(await evalJs(()=>__hc.app.s.kingdoms[0].rally),{x:14,y:14});
  assert.equal((await selected()).length,0);
  await page.keyboard.press('Digit4');
  assert.deepEqual(await selected(),five);
  await page.keyboard.down('Shift');await page.keyboard.press('Digit6');await page.keyboard.up('Shift');
  assert.deepEqual((await read()).groups[2],five);
  await tap('#cmd-x');
  await page.keyboard.press('Digit6');
  assert.deepEqual(await selected(),five);
  await evalJs(()=>__hc.center(14.5,14.5,.52));await wait(250);
  await tapTile(14,14);await ff(18);await wait(300);await shot('column');
  assert(await evalJs(()=>__hc.app.s.companies.filter(c=>c.owner===0).every(c=>Math.floor(c.x)===14)));
  console.log('Banners, formation orders, new recruits toggle, keyboard recall and rally placement passed',viewMode);
}
