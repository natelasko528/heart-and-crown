// Run with VIEW=2d or 3d, DPR=1 VW=390 VH=844 node scripts/qa.mjs scripts/box-play.mjs.
// The room journey uses the same physical contacts against the guest's map.
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';

export const waitUntil='load';
const armed='#touch-box[data-state="armed"]';

export async function press(page,selector){
  await page.waitForSelector(selector,{visible:true,timeout:15000});
  // HUD timers may repaint a button between locating it and tapping it.
  const at=await page.waitForFunction(sel=>{
    const e=document.querySelector(sel);
    if(!e||e.disabled)return;
    e.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
    const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
    if(r.width&&e.contains(document.elementFromPoint(x,y)))return [x,y];
  },{timeout:15000},selector);
  await page.touchscreen.tap(...await at.jsonValue());
  await at.dispose();
  await wait(280);
}

// Touch paths are in viewport CSS pixels, even on a high-DPI display.
async function finger(page){
  const wire=await page.createCDPSession();
  const send=(type,...fingers)=>wire.send('Input.dispatchTouchEvent',{type,
    touchPoints:fingers.map(([x,y,id],i)=>({id:id??i+1,x,y}))});
  return {
    down:xy=>send('touchStart',xy),
    move:xy=>send('touchMove',xy),
    lift:()=>send('touchEnd'),
    cancel:()=>send('touchCancel'),
    async pinch([x,y]){
      const a=[x,y],b=[x+48,y];
      await send('touchStart',a,b);
      await send('touchMove',a,[x+75,y]);
      await send('touchEnd',[x+75,y,2]);
      await send('touchMove',[x+43,y+25]);
      await send('touchEnd');
    },
    detach:()=>wire.detach(),
  };
}

const camera=page=>page.evaluate(()=>{
  const {app:{cam},view}=__hc;
  return [cam.x,cam.y,cam.z,view.yaw,view.pitch].map(x=>Math.round(x*1e3));
});
export const orders=(page,seat)=>page.evaluate(owner=>{
  const {s}=__hc.app,h=s.generals[owner];
  return [h.order,h.field??null,...s.companies.filter(c=>c.owner===owner).map(c=>[c.id,c.order])];
},seat);

// Only frame the opening army. Orders, troop positions and selections are all
// untouched. Both the preview and the final roster must match the projected army.
async function frame(page,seat,depth){
  await page.evaluate((seat,depth)=>{
    const {app,view,center}=__hc;
    const {s}=app, c=s.companies.find(c=>c.owner===seat),h=s.generals[seat];
    if(depth)view.yaw=view.target=1.13;
    const span=Math.max(1,Math.hypot(h.x-c.x,h.y-c.y));
    app.cam.z=Math.min(1.18,Math.min(innerWidth*.54,innerHeight*.3)/(span*(depth?78:64)));
    center((h.x+c.x)/2-.5,(h.y+c.y)/2-.5,.48);
  },seat,depth);
  await wait(440);
  const data=await page.evaluate(seat=>{
    const {app:{s},project}=__hc,c=s.companies.find(c=>c.owner===seat),h=s.generals[seat];
    const map=document.querySelector(s.multiplayer?'.mh-map':'#c'),r=map.getBoundingClientRect();
    const at=u=>{
      const [x,y]=project(u.x,u.y);
      return [Math.round(r.left+x),Math.round(r.top+y)];
    };
    const a=at(c), b=at(h);
    return {id:c.id,a,b,visible:[a,b].every(([x,y])=>document.elementFromPoint(x,y)===map)};
  },seat);
  assert(data.visible,'Uncovered troop anchors required '+JSON.stringify(data));
  const {a,b}=data;
  const lo=a.map((n,i)=>Math.min(n,b[i])-27);
  const hi=a.map((n,i)=>Math.max(n,b[i])+27);
  return {...data,lo,hi};
}

async function preview(page,count){
  await page.waitForSelector(armed+'[data-count="'+count+'"] .box-count',{visible:true,timeout:15000});
  const visible=await page.$eval(armed,el=>{
    const badge=el.querySelector('.box-count'),r=badge.getBoundingClientRect();
    const marks=[...el.querySelectorAll('.box-mark')].filter(m=>m.getBoundingClientRect().width>0);
    const clear=marks.every(m=>{
      const p=m.getBoundingClientRect();
      return r.left>=p.right||r.top>=p.bottom||r.right<=p.left||r.bottom<=p.top;
    });
    return {text:badge.innerText,visible:r.left>=-1&&r.top>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1,
      clear,marks:marks.map(m=>m.dataset.unit)};
  });
  assert(visible.visible&&visible.text.trim(),'Count visible within viewport '+JSON.stringify(visible));
  assert(visible.clear,'Count covers a unit highlight '+JSON.stringify(visible));
  return visible.marks;
}

export async function exercise(page,shot,renderer){
  const {seat,room,depth}=await page.evaluate(()=>({seat:__hc.app.onlineSeat,room:!!__hc.app.s.multiplayer,
    depth:document.querySelector('#app').classList.contains('depth')}));
  assert.equal(depth,renderer==='3d','Requested renderer active');
  const selected=()=>page.evaluate(()=>__hc.app.sel);
  const mixed=()=>page.evaluate(()=>/^General/.test(document.querySelector('#cmd-info b, .mh-command-label [data-stat=squad]')?.textContent??''));
  const touch=await finger(page);
  const gone=()=>page.waitForSelector('#touch-box',{hidden:true,timeout:15000});
  const hold=async ([x,y],jitter=false)=>{
    await touch.down([x,y]);
    // Cumulative drift exceeds 12 px but the finger stays within five pixels.
    if(jitter)for(const d of [4,-3,3,-4])await touch.move([x+d,y+1]);
    await page.waitForSelector(armed,{visible:true,timeout:15000});
  };
  try{
    const baseline=await orders(page,seat);
    if(room){
      const other=await frame(page,0,depth);
      await hold(other.lo);await touch.move(other.hi);
      assert.deepEqual(await preview(page,0),[],'Do not highlight an ally');
      await touch.lift();await gone();
      assert.deepEqual(await selected(),[],'Ally cannot be selected');
    }
    const {id,a,b,lo,hi}=await frame(page,seat,depth);
    const firstCam=await camera(page);
    await hold(lo,true);await touch.move(hi);
    const markers=await preview(page,2);
    assert.deepEqual(markers.sort(),[String(id),'general'].sort());
    assert.deepEqual(await selected(),[],'Preview must not commit');
    assert.deepEqual(await camera(page),firstCam,'A hold or box must not pan');
    await shot('preview-'+renderer);
    await touch.lift();await gone();await wait(330);
    assert.deepEqual(await selected(),[id]);
    assert(await mixed(),'Joint orders include the general');
    assert.deepEqual(await camera(page),firstCam,'Box release must not recenter');
    assert.deepEqual(await orders(page,seat),baseline,'Selection issued an order');
    await shot('mixed-'+renderer);
    // A small release would send the company to the finger if it fell through.
    const origin=[lo[0],hi[1]+20];
    await hold(origin);await touch.move([origin[0]+6,origin[1]+5]);await touch.lift();await gone();
    await hold(origin);await touch.move([origin[0],origin[1]+34]);await touch.lift();await gone();
    await hold(origin);await touch.move(hi);await touch.cancel();await gone();
    assert.deepEqual(await selected(),[id]);
    assert(await mixed(),'Tiny, empty and cancelled boxes preserve selection');
    assert.deepEqual(await orders(page,seat),baseline,'No stray order on cancellation');
    assert.deepEqual(await camera(page),firstCam,'No stray pan on cancellation');
    if(!room){
      await hold(origin);await touch.move(hi);
      await page.evaluate(()=>window.dispatchEvent(new Event('hc-camera')));
      await touch.lift();await gone();
      assert.deepEqual(await selected(),[id]);
      assert(await mixed(),'A camera change must cancel the drag');
      assert.deepEqual(await orders(page,seat),baseline,'Camera interruption must not order');
    }
    // Back must consume the whole contact, even before a box is visible.
    for(const armedAlready of [false,true]){
      if(armedAlready)await hold(lo);else await touch.down(lo);
      await page.keyboard.press('Escape');
      assert.deepEqual(await selected(),[id],'Back must consume the pending touch');
      assert(await mixed(),'Back must preserve the general before release');
      await wait(410);
      assert(!await page.$(armed),'Interrupted contact rearmed');
      await touch.move(hi);await touch.lift();await gone();
      assert.deepEqual(await selected(),[id],'Back changed the previous selection');
      assert(await mixed(),'Back dropped the general during a hold');
      assert.deepEqual(await orders(page,seat),baseline,'Interrupted touch issued an order');
    }
    const gap=Math.max(...a.map((n,i)=>Math.abs(n-b[i])));
    assert(gap>18,'Opening units must be individually targetable');
    const pad=Math.min(25,Math.floor(gap*.55));
    const group=async (solo,online)=>{
      await press(page,room?'[data-match=group]':'#cmd-info');
      await press(page,room?'[data-match="'+online+'"]':'#'+solo);
    };
    for(const [mode,count] of [['remove',1],['add',2]]){
      await group('selbox-'+mode,'box:'+mode);
      await touch.down(b.map(t=>t+pad));
      await touch.move(b.map(t=>t-pad));
      await preview(page,count);
      await touch.lift();await gone();await wait(300);
      assert.deepEqual(await selected(),[id]);
      assert.equal(await mixed(),mode==='add','One-shot '+mode+' general');
      if(room&&mode==='remove'){
        await page.keyboard.down('Shift');await page.keyboard.press('Digit1');await page.keyboard.up('Shift');
        await page.waitForSelector('.mh-fieldslots [data-match="slot:1"]',{visible:true,timeout:5000});
      }
    }
    if(room){
      // A pending ground tap must not order a squad recalled under it.
      await touch.down(origin);
      await page.keyboard.press('Digit1');
      await touch.lift();await gone();await wait(300);
      assert.deepEqual(await selected(),[id]);
      assert(await mixed(),'Squad recall changed selection during a touch');
      assert.deepEqual(await orders(page,seat),baseline,'Shortcut allowed a ground order');
    }
    console.log('Back before and after hold'+(room?' and interrupted squad recall':'')+' passed');
    await group('sel-previous','previous');
    assert.deepEqual(await selected(),[id]);assert(!await mixed(),'Previous removes the general');
    await group('sel-previous','previous');
    assert(await mixed(),'Recall mixed selection');
    await group('selection-only','select-only');
    await page.touchscreen.tap(...origin);await wait(310);
    assert.deepEqual(await orders(page,seat),baseline,'Select only prevents ground orders');
    assert(await mixed(),'Select only keeps selection on empty ground');
    if(room)await press(page,'[data-match=selection-done]');
    else await group('selection-only');
    console.log('Previous selection and selection-only mode passed');
    await hold(lo);await touch.move(hi);await touch.pinch(lo);await gone();await wait(360);
    assert.deepEqual(await selected(),[id]);
    assert(await mixed(),'Pinch takeover must not drop the general');
    assert.notEqual((await camera(page))[2],firstCam[2],'Second finger must zoom');
    assert.deepEqual(await orders(page,seat),baseline,'Pinch must not issue a command');
    // Dispatch together to preserve a short swipe on software-rendered 3D.
    const prePan=await camera(page);
    await Promise.all([touch.down(a),touch.move([a[0]+44,a[1]+21])]);
    await touch.lift();await gone();
    assert.notDeepEqual((await camera(page)).slice(0,2),prePan.slice(0,2),'An ordinary swipe must pan');
    assert.deepEqual(await selected(),[id]);
    assert(await mixed(),'Quick pan must preserve selection');
    assert.deepEqual(await orders(page,seat),baseline,'Quick pan issued an order');
    console.log('PASS',renderer,'seat',seat,'jitter, preview, joint selection, no jump, tiny/empty/cancel, remove/add, pinch and pan');
  }finally{await touch.detach()}
}

export default async function box({page,ff,wait,shot,viewMode}){
  for(const step of ['new','more','pace:short','tut:0','start','brief-go']){
    if(step==='tut:0')await page.$eval('#seed',el=>el.value='1739');
    await press(page,'[data-s="'+step+'"]');
  }
  await page.waitForFunction(()=>window.__hc?.app.s&&!__hc.view.pending&&!document.querySelector('#screen.on'),{timeout:70000});
  await press(page,'#clock');await press(page,'#nav-army');await press(page,'#train-militia');
  await ff(16);await wait(520);await press(page,'#sheet h2 .x');
  await exercise(page,shot,viewMode);
}
