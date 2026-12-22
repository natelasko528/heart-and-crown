// Run with node_modules/.bin/tsx scripts/pad-state-check.ts. No device required.
import assert from 'node:assert/strict';

const win=new EventTarget(), doc=Object.assign(new EventTarget(),{hidden:false});
let disk:string|null=null, readOnly=false, denied=false;
const storage={
  getItem(key:string){assert.equal(key,'hc_controller_v1');return disk},
  setItem(key:string,data:string){
    assert.equal(key,'hc_controller_v1');
    if(readOnly)throw new Error('Storage full');
    disk=data;
  },
};
function controller(index:number,id:string){
  return {id,index,mapping:'standard',connected:true,axes:[0,0,0,0],
    buttons:Array.from({length:18},()=>({pressed:false,value:0}))};
}
const xbox=controller(1,'Xbox Wireless Controller'), ps=controller(2,'DualSense Wireless Controller');
const pads:(typeof xbox|null)[]=[null,xbox,null];
const browser={getGamepads(){
  if(denied)throw new Error('Access denied');
  return pads;
}};
Object.defineProperties(globalThis,{
  window:{value:win,configurable:true},document:{value:doc,configurable:true},
  localStorage:{value:storage,configurable:true},navigator:{value:browser,configurable:true},
});

const pad=await import('../src/pad-state');
const {pollPad,bind,getConfig,setOption,defaults,resetBindings,clearPadConfig,isPadSaved}=pad;
function read(){
  const f=pollPad();
  assert(f);
  return f;
}
const close=(got:number,want:number)=>assert(Math.abs(got-want)<1e-8,got+' vs '+want);
const original=structuredClone(getConfig());
assert.equal(pad.buttonLabel(defaults.map.zoomIn,'xbox'),'RT');
assert.equal(pad.buttonLabel(defaults.field.shield,'ps'),'L2');
assert.equal(pad.buttonLabel(23,'generic'),'Button 24');
assert.equal(read().style,'xbox');

// Hold and release, including analog trigger chatter.
xbox.buttons[0].pressed=true;
assert.deepEqual([...read().pressed],[0]);
assert.deepEqual([...read().down],[0]);
assert.equal(read().pressed.size,0);
xbox.buttons[0].pressed=false;
assert.deepEqual([...read().released],[0]);
assert.equal(read().released.size,0);
xbox.buttons[7].value=.8;
assert(read().pressed.has(7));
xbox.buttons[7].value=.43;
assert(read().down.has(7));
xbox.buttons[7].value=.1;
assert(read().released.has(7));
xbox.axes=[.03,-.1,1,1];
const diagonal=read();
assert.equal(diagonal.axes[0],0);
assert(diagonal.axes[1]===0);
close(Math.hypot(diagonal.axes[2],diagonal.axes[3]),1);
xbox.axes=[.58,0,NaN,0];
const half=read();
close(half.axes[0],.5);
assert.equal(half.axes[2],0);

// No input replay after backgrounding, policy changes or unplugging.
xbox.buttons[1].pressed=true;
assert(read().pressed.has(1));
for(const interrupt of [
  ()=>{win.dispatchEvent(new Event('blur'));assert.equal(pollPad(),null);win.dispatchEvent(new Event('focus'))},
  ()=>{doc.hidden=true;assert.equal(pollPad(),null);doc.hidden=false},
  ()=>{denied=true;assert.equal(pollPad(),null);denied=false},
  ()=>{xbox.connected=false;assert.equal(pollPad(),null);xbox.connected=true},
  ()=>{win.dispatchEvent(Object.assign(new Event('gamepaddisconnected'),{gamepad:xbox}))},
  ()=>pad.suspendPad(),
]){
  interrupt();
  assert.equal(read().down.size,0);
  assert.equal(read().axes[0],0);
  xbox.axes[0]=0;xbox.buttons[1].pressed=false;
  assert.equal(read().released.size,0);
  xbox.axes[0]=1;xbox.buttons[1].pressed=true;
  const resumed=read();
  assert.equal(resumed.axes[0],1);
  assert(resumed.pressed.has(1));
}

// An idle controller must not keep the player from using a second one.
xbox.buttons[1].pressed=false;xbox.axes.fill(0);
pads[2]=ps;
assert.equal(read().index,1);
ps.buttons[2].pressed=true;
const other=read();
assert.equal(other.index,2);assert.equal(other.style,'ps');assert(other.pressed.has(2));
ps.buttons[2].pressed=false;
assert(read().released.has(2));
pad.suspendPad();
assert.equal(read().index,2);
ps.axes[0]=1;
assert.equal(read().axes[0],1);
ps.axes[0]=0;
pads[1]=null;
ps.mapping='';ps.id='8-way USB pad';ps.buttons[17].pressed=true;
const unknown=read();
assert.equal(unknown.style,'generic');
assert.equal(unknown.standard,false);
assert.equal(unknown.down.size,0);
ps.buttons[17].pressed=false;
read();
ps.buttons[17].pressed=true;
assert(read().pressed.has(17));

// Swaps preserve every command and the two modes are independent.
assert(bind('field','strike',6));
assert.equal(getConfig().bindings.field.shield,7);
assert.equal(getConfig().bindings.field.strike,6);
assert.deepEqual(getConfig().bindings.map,defaults.map);
assert(bind('map','select',17));
assert(!bind('map','__proto__',0));
for(const index of [-1,64,NaN,.2])assert(!bind('field','map',index));
assert(!setOption('sensitivity',10));
assert(!setOption('deadzone',0));
assert(!setOption('style','other'));
assert(!setOption('invertY','false'));
assert(!setOption('leftX',-1));
assert(setOption('leftX',2));assert(setOption('leftY',3));
assert.equal(getConfig().rightX,0);assert.equal(getConfig().rightY,1);
assert(setOption('style','xbox'));assert(setOption('invertY',true));
assert(setOption('deadzone',.2));assert(setOption('sensitivity',1.7));
const armed=read();
assert.equal(armed.style,'xbox');
assert.equal(armed.down.size,0);
ps.axes=[0,-1,.6,0];
const swapped=read();
close(swapped.axes[0],.5);
assert.equal(swapped.axes[3],-1);
assert(!String(disk).includes(ps.id));
assert(isPadSaved());
const expected=structuredClone(getConfig());
const reload=async (name:string)=>{
  const url=new URL('../src/pad-state.ts',import.meta.url);
  url.searchParams.set('test',name);
  const module=await import(url.href) as typeof pad;
  return module.getConfig();
};
assert.deepEqual(await reload('custom'),expected);
// Old presets can already own buttons now used by the armory.
const legacy=structuredClone(expected);
for(const id of ['cycle','armory','sprint'])delete legacy.bindings.field[id];
legacy.bindings.field.strike=15;
disk=JSON.stringify(legacy);
const extended=(await reload('legacy')).bindings.field;
assert.equal(extended.strike,15);
assert.equal(Object.keys(extended).length,Object.keys(defaults.field).length);
assert.equal(new Set(Object.values(extended)).size,Object.keys(extended).length);
const damaged=structuredClone(expected);
damaged.rightX=damaged.leftX;
damaged.bindings.field.strike=damaged.bindings.field.shield;
damaged.sensitivity=-5;
disk=JSON.stringify(damaged);
const restored=await reload('corrupt');
assert.deepEqual(restored.bindings.field,defaults.field);
assert.deepEqual(restored.bindings.map,expected.bindings.map);
assert.equal(restored.sensitivity,1);
assert.equal(restored.leftX,0);
disk='{';
assert.deepEqual(await reload('invalid'),original);
readOnly=true;
assert(bind('map','build',18));
assert.equal(getConfig().bindings.map.build,18);
assert(!isPadSaved());
readOnly=false;
resetBindings('map');
assert.deepEqual(getConfig().bindings.map,defaults.map);
assert.deepEqual(getConfig().bindings.field,expected.bindings.field);
assert(isPadSaved());
resetBindings();
assert.deepEqual(getConfig(),original);
disk=null;
clearPadConfig();
assert.equal(disk,null);
assert.deepEqual(getConfig(),original);
console.log('Controller input, reconnection, stick swaps, independent layouts and storage checks passed.');
