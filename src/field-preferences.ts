export const options = {
  hud:{normal:'Standard',large:'Large',largest:'Extra large'},
  palette:{classic:'Classic',contrast:'High contrast',accessible:'Blue and orange'},
  panSpeed:{slow:'Precise',normal:'Standard',fast:'Fast'},
  turnSpeed:{slow:'Precise',normal:'Standard',fast:'Fast'},
  zoomSpeed:{slow:'Precise',normal:'Standard',fast:'Fast'},
  rendering:{battery:'Battery',balanced:'Balanced',quality:'Quality'},
  diagnostics:{off:'Off',on:'Live frame times'},
  weatherMix:{mute:'Muted',soft:'25%',half:'50%',normal:'100%'},
  spatial:{stereo:'Directional',center:'Center'}
} as const;
type Key=keyof typeof options;
type Values={[K in Key]:keyof typeof options[K]};
export const fieldDefaults:Values={
  hud:'normal',palette:'classic',panSpeed:'normal',turnSpeed:'normal',zoomSpeed:'normal',
  rendering:'balanced',diagnostics:'off',weatherMix:'normal',spatial:'stereo'
};
export const sensitivity={slow:.7,normal:1,fast:1.45};
export const weatherGain={mute:0,soft:.25,half:.5,normal:1};
const keys=Object.keys(options) as Key[];
const names:Record<Key,string>={
  hud:'Command size',palette:'Tactical colors',panSpeed:'Pan',turnSpeed:'Rotation',
  zoomSpeed:'Zoom',rendering:'Graphics',diagnostics:'Performance',weatherMix:'Weather volume',spatial:'Battle sounds'
};
export function readFieldSettings(s:Record<string,unknown>){
  const data={...fieldDefaults};
  for(const k of keys){
    const v=s[k];
    if(typeof v==='string'&&Object.prototype.hasOwnProperty.call(options[k],v))Object.assign(data,{[k]:v});
  }
  return data;
}
export function preference(k:Key,st:Values){
  return '<label>'+names[k]+'<select id="set-'+k+'" data-field="'+k+'">'+Object.entries(options[k]).map(
    ([value,name])=>'<option value="'+value+'"'+(value===st[k]?' selected':'')+'>'+name+'</option>').join('')+'</select></label>';
}
export function applyFieldSettings(st:Values){
  document.documentElement.dataset.commands=st.hud;
  document.documentElement.dataset.tactical=st.palette;
}
export function frameSummary(dt:number[]){
  const sorted=dt.slice().sort((a,b)=>a-b);
  const total=dt.reduce((a,b)=>a+b,0);
  return {fps:total?Math.round(dt.length*1000/total):0,p95:sorted[Math.ceil(sorted.length*.95)-1]??0};
}
// Short rolling window of actual animation frame intervals. Avoid tracking
// anything or allocating a new HUD node when the player turns this off.
let overlay:HTMLElement|undefined,last=0,refresh=0;
const samples:number[]=[];
export function frameMeter(t:number,enabled:boolean,mode:string){
  if(!enabled||document.hidden){
    if(overlay){overlay.remove();overlay=undefined;samples.length=0;last=refresh=0}
    return;
  }
  if(!overlay){
    overlay=document.createElement('div');overlay.id='frame-meter';
    overlay.setAttribute('aria-hidden','true');document.body.append(overlay);
  }
  if(last&&t>last&&t-last<3000){
    samples.push(t-last);
    if(samples.length>180)samples.shift();
  }else samples.length=0;
  last=t;
  if(t>=refresh&&samples.length){
    const {fps,p95}=frameSummary(samples);
    overlay.textContent=mode+' · '+fps+' FPS · p95 '+p95.toFixed(1)+' ms';
    refresh=t+700;
  }
}
