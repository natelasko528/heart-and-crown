// VIEW=2d HERO_GL=1 DPR=1 node scripts/qa.mjs scripts/gamepad-e2e.mjs
// With WebGL disabled this runs the configuration and 2D strategy sections.
// Only the readings exposed by the browser are simulated. The real game polls
// them, routes commands and updates the same match as the touchscreen.
import assert from 'node:assert/strict';

export const waitUntil='load';
export default async function gamepad({page,evalJs,tapSel,state,rect,viewMode,shot}){
  const until=(fn,...args)=>page.waitForFunction(fn,{timeout:60000},...args);
  const tap=async sel=>{
    await page.waitForSelector(sel,{visible:true,timeout:45000});
    await page.$eval(sel,el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await until(selector=>{
      const el=document.querySelector(selector),r=el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
    },sel);
    assert.ok(await tapSel(sel),sel);
  };
  const connect=async id=>{
    await evalJs(id=>{
      const pad={id,index:0,mapping:'standard',connected:true,axes:[0,0,0,0],
        buttons:Array.from({length:17},()=>({pressed:false,touched:false,value:0}))};
      Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>{
        pad.timestamp=performance.now();
        return [pad.connected?pad:null,null,null,null];
      }});
      window.padSample=async (key,axes,frames,connected)=>{
        pad.connected=connected;
        pad.axes=axes;
        pad.buttons.forEach((b,i)=>{
          b.pressed=b.touched=i===key;
          b.value=Number(b.pressed);
        });
        for(let i=0;i<frames;i++)await new Promise(r=>requestAnimationFrame(r));
      };
    },id);
    await sample();
  };
  const sample=(key=-1,axes=[0,0,0,0],frames=2,connected=true)=>
    evalJs((...args)=>window.padSample(...args),key,axes,frames,connected);
  const press=async (key,frames=1)=>{
    await sample(key,undefined,frames);
    await sample();
  };
  const label=sel=>page.$eval(sel,el=>el.textContent.trim());
  const options=()=>evalJs(()=>JSON.parse(localStorage.getItem('hc_controller_v1')));
  const setup=async family=>{
    await tap('#title-settings');
    await tap('[data-s="controller"]');
    await until(name=>document.querySelector('#pad-connected')?.textContent.includes(name),family);
  };
  const bind='[data-pad-action="strike"]',cap=bind+' kbd';
  await connect('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 02fd)');
  await setup('Xbox');
  await tap('[data-pad-tab="field"]');
  assert.equal(await label(cap),'RT');
  await tap(bind);
  await press(4);
  assert.equal(await label(cap),'LB');
  const saved=await options();
  assert.equal(saved.bindings.field.strike,4);
  assert.equal(saved.bindings.map.rotateLeft,4,'Field changes do not move map bindings');
  await tap('[data-pad-tab="sticks"]');
  await tap('[data-pad-option="invertY"]');
  assert.equal((await options()).invertY,true);
  await tap('#pad-close');
  await page.waitForNetworkIdle({idleTime:250,timeout:45000});
  await page.reload({waitUntil:'load',timeout:60000});

  await connect('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
  await setup('PlayStation');
  await tap('[data-pad-tab="field"]');
  assert.equal(await label(cap),'L1','Saved remap with PlayStation labels after reload');
  await shot('pad-remapped');
  await tap('[data-pad-tab="sticks"]');
  assert.ok(await page.$eval('[data-pad-option="invertY"]',el=>el.checked));
  await tap('#pad-reset');
  await tap('#pad-confirm-reset');
  await tap('[data-pad-tab="field"]');
  assert.equal(await label(cap),'R2');
  assert.equal((await options()).invertY,false);
  // Play the match on the same custom binding after exercising reset.
  await tap(bind);
  await press(4);
  assert.equal(await label(cap),'L1');
  await press(1);
  assert.ok(!await evalJs(()=>document.querySelector('#pad-settings')?.open));
  await tap('[data-s="set-close"]');
  console.log('PASS Xbox remap, reload, PlayStation labels, stick inversion and reset');

  for(const k of ['new','more','pace:short'])await tap('[data-s="'+k+'"]');
  await page.$eval('#seed',el=>{el.value='1739';el.dispatchEvent(new Event('input',{bubbles:true}))});
  for(const k of ['tut:0','start','brief-go'])await tap('[data-s="'+k+'"]');
  await until(()=>window.__hc?.app.s&&!__hc.view.pending&&document.querySelector('#clock'));
  await sample();
  await press(9,4);
  assert.equal((await state()).speed,0,'Holding Options only pauses once');
  // Release each stick before the browser round trip to read the cursor.
  // Otherwise extra rightward frames can mask the next leftward step.
  await sample(-1,[.65,0,0,0]);
  await sample();
  const cursor=await rect('#pad-pointer');
  assert.ok(cursor,'Left stick reveals cursor');
  await sample(-1,[-.65,0,0,0]);
  await sample();
  assert.ok((await rect('#pad-pointer')).x<cursor.x,'Left stick moves cursor');
  const cam=(await state()).cam;
  await sample(-1,[0,0,.8,0],4);
  await sample();
  assert.notDeepEqual((await state()).cam,cam,'Right stick pans');
  await press(6,3);
  assert.ok((await state()).cam.z<cam.z,'L2 zooms out');
  await shot('pad-map');
  if(await page.$('.mm-restore:not([hidden])'))await tap('.mm-restore');
  await tap('.mm-expand');
  await sample(-1,[.3,0,0,0]);
  await press(0);
  assert.ok(await evalJs(()=>document.querySelector('.mm-pop[open] .mm-look:enabled')!==null),'Controller can pin a map destination');
  await press(1);
  assert.equal(await rect('.mm-large'),null,'Controller closes the minimap');
  console.log('PASS controller map pin and back');
  await press(2);
  assert.equal((await state()).tab,'build');
  await press(1);
  assert.equal((await state()).tab,'');

  // Frame the general under the freshly centred pointer, then use Cross.
  await evalJs(()=>{
    const {app,center}=__hc,h=app.s.generals[0];
    app.cam.z=2;
    center(h.x-.5,h.y-.5,.5);
    app.ui++;
  });
  await sample();
  await press(0);
  assert.ok(await rect('#field-focus'),'Cross selects a map unit');
  await press(1);
  assert.equal(await rect('#field-focus'),null,'Circle cancels selection');
  await press(8);
  assert.ok(await rect('#hero-card'),'View/Share opens the general');
  console.log('PASS map cursor, movement, zoom, pause, build, selection, back and general');
  if(viewMode!=='3d'&&process.env.HERO_GL!=='1')return;

  // From the map through the council, only controller readings enter play.
  for(let i=0;i<10&&!await rect('#hero-enter.pad-target');i++)await press(13);
  assert.ok(await rect('#hero-enter.pad-target'),'D-pad can focus Take control');
  await press(0);
  await page.waitForSelector('#hero-layer.field',{visible:true,timeout:60000});
  await sample();
  const hero=()=>evalJs(()=>{
    const {s,speed}=__hc.app,{x,y,yaw,strikeAt,shieldReady}=s.generals[0];
    return {x,y,yaw,strikeAt,shieldReady,speed};
  });
  const start=await hero();
  assert.equal(start.speed,1);
  await sample(-1,[0,-1,0,0],3);
  await until(({x,y})=>{const h=__hc.app.s.generals[0];return Math.hypot(h.x-x,h.y-y)>.05},start);
  await sample(-1,[0,0,.8,0],3);
  await sample();
  const moved=await hero();
  assert.ok(Math.abs(moved.yaw-start.yaw)>.005,'Right stick turns the general');
  await evalJs(()=>{
    const {s}=__hc.app,h=s.generals[0];
    s.war[0][1]=s.war[1][0]=1;
    s.kingdoms[1].ai.next=s.time+300;
    const x=h.x+Math.sin(h.yaw)*.65,y=h.y-Math.cos(h.yaw)*.65;
    s.companies.push({id:s.nextId++,owner:1,type:'militia',x,y,hp:200,maxHp:200,
      order:{kind:'hold',tx:Math.floor(x),ty:Math.floor(y),k:-1},
      stance:2,ab:1000,path:[],repath:0,fight:0});
  });
  await until(()=>document.querySelector('#hero-aim.ready'));
  await press(7);
  assert.equal((await hero()).strikeAt,start.strikeAt,'Old trigger is unbound');
  await press(6);
  assert.ok((await hero()).shieldReady>0,'L2 raises shield');
  await press(4);
  await until(at=>__hc.app.s.generals[0].strikeAt>at,start.strikeAt);
  await shot('pad-field');
  await press(9,3);
  assert.equal((await hero()).speed,0);
  const paused=await hero();
  await sample(4,[0,-1,1,0],2);
  await sample();
  assert.deepEqual(await hero(),paused,'Paused commands do not change the match');
  await press(9);
  await sample(4,[0,-1,0,0],2);
  await sample(-1,undefined,2,false);
  const stopped=await hero();
  await sample(4,[0,-1,0,0],4);
  const reconnected=await hero();
  assert.deepEqual([reconnected.x,reconnected.y],[stopped.x,stopped.y],'Reconnect needs neutral sticks');
  await sample();
  await press(12);
  await until(()=>document.querySelector('#armory'));
  for(let i=0;i<3;i++)await press(15);
  await press(4);
  await until(()=>__hc.app.s.generals[0].armory?.equipped==='bow');
  await press(1);
  await until(()=>document.querySelector('#hero-strike')?.textContent==='Draw');
  await sample(4);
  await until(()=>document.querySelector('#hero-strike')?.textContent==='Release');
  await sample();
  await until(()=>document.querySelector('#hero-strike')?.textContent==='Draw');
  console.log('PASS gamepad armory, equipment, longbow draw and release with a remapped trigger');
  await press(1);
  assert.equal(await rect('#hero-layer.field'),null);
  assert.equal((await state()).speed,0,'Exit restores tactical pause');
  console.log('PASS first person walk, look, shield, remapped strike, pause, disconnect and return');
}
