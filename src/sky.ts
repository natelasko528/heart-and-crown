// Sample the whole sky from the saved simulation clock. No calls to the
// simulation RNG, even when switching views or restoring a suspended game.
export const DAY_SECONDS=360;
const hours={dawn:5.9,day:12,dusk:18.3,night:0};
const conditions={
  clear: {cloud:.05,wind:.2,mist:0,rain:0},
  cloudy:{cloud:.8,wind:.46,mist:.11,rain:0},
  mist:  {cloud:.42,wind:.12,mist:.94,rain:0},
  rain:  {cloud:.84,wind:.57,mist:.28,rain:.5},
  snow:  {cloud:.94,wind:.68,mist:.34,rain:0},
  storm: {cloud:1,wind:.94,mist:.46,rain:1},
};
type Front=keyof typeof conditions;
const routes:Front[][]=[
  ['clear','cloudy','rain','mist','clear','storm','rain','clear'],
  ['clear','mist','cloudy','storm','rain','clear','cloudy','clear'],
  ['clear','rain','cloudy','clear','mist','cloudy','storm','clear'],
  ['clear','cloudy','mist','clear','rain','storm','cloudy','clear'],
  ['clear','mist','rain','storm','cloudy','clear','mist','cloudy'],
  ['clear','rain','storm','rain','cloudy','mist','cloudy','clear'],
];
type Preferences={light?:string;weather?:string};
function smooth(q:number){
  const t=Math.max(0,Math.min(1,q));
  return t*t*(3-2*t);
}
export function hash(n:number){
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  n=Math.imul(n^(n>>>16),0x45d9f3b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
function gust(t:number,seed:number){
  const k=Math.floor(t),a=hash(k+seed);
  return a+(hash(k+1+seed)-a)*smooth(t-k);
}
const interval=63;
const winterSlot=(cycle:number,seed:number)=>3+Math.floor(4*hash(seed+Math.imul(cycle,1237)+7301));
function front(n:number,seed:number):Front{
  const cycle=Math.floor(n/9),slot=n%9,snow=winterSlot(cycle,seed);
  if(slot===snow)return 'snow';
  const route=Math.floor(hash(seed+Math.imul(cycle,3671))*routes.length);
  return routes[route][slot>snow?slot-1:slot];
}
// A snow front starts before its hour. It takes a little longer to settle
// on the roads, and drifts outlast the last falling flakes.
export function snowBank(time:number,seed:number){
  if(!(time>0))return 0;
  const cycle=Math.floor(time/(interval*9));
  const elapsed=time-(cycle*9+winterSlot(cycle,seed))*interval;
  if(elapsed<=-15||elapsed>=139)return 0;
  return smooth((elapsed+15)/49)*(1-smooth((elapsed-58)/81));
}
// Jitter strike times within separate windows. The five-second tail gives the
// sound mixer an opportunity to respond even when rendering misses a frame.
function lightning(time:number,seed:number){
  const slot=Math.floor(time/12);
  for(let n=slot;n>=Math.max(0,slot-1);n--){
    const id=Math.imul(seed,1664525)+n,k=Math.imul(id,7919);
    const age=time-(12*n+2+6.9*hash(k));
    if(age<0||age>=5)continue;
    const distance=hash(k+1);
    return {id,age,distance,strength:(.68+.32*hash(k+2))*(1-.44*distance),
      x:.12+.76*hash(k+3),y:.68-.29*distance+.085*(hash(k+4)-.5)};
  }
  return null;
}
export function skyAt(time:number,seed:number,{light,weather}:Preferences={},winter=false){
  const fixed=Object.prototype.hasOwnProperty.call(hours,light??'')?hours[light as keyof typeof hours]:undefined;
  const hour=fixed??(9+(time%DAY_SECONDS)*24/DAY_SECONDS)%24;
  const altitude=Math.cos((hour-12)*Math.PI/12);
  const daylight=smooth((altitude+.32)/.64);
  const warmth=1-smooth(Math.abs(altitude)/.58);
  const label=hour<4.5||hour>=19.5?'Night':hour<7.5?'Dawn':hour<16.5?'Day':'Dusk';
  const n=Math.floor(time/interval),transition=19+hash(seed+n+452)*19;
  const progress=smooth(1+(time%interval-interval)/transition);
  const lock=Object.prototype.hasOwnProperty.call(conditions,weather??'')?weather as Front:undefined;
  const a=conditions[lock??front(n,seed)],b=conditions[lock??front(n+1,seed)];
  const blend=(k:keyof typeof a)=>a[k]+(b[k]-a[k])*progress;
  const cloud=blend('cloud'),mist=blend('mist'),wet=blend('rain');
  const squall=gust(time*.19,seed+101),pulse=gust(time*.93,seed-962);
  const snow=winter ? 1 : (a===conditions.snow?1-progress:b===conditions.snow?progress:0);
  const precipitation=winter ? 0 : wet*(1-snow);
  const rain=precipitation*(.68+.25*squall+.07*pulse);
  // Keep the storm front visible between gusts and lightning strikes. Ease
  // it in over the wettest half of the weather transition, including in 2D.
  const storm=winter ? 0 : smooth(2*wet-1);
  const wind=blend('wind')*(.61+.36*squall+.13*pulse);
  const direction=gust(time*.088,seed+266)*2-1;
  const sky=snow>.12?'Snow':wet>.75?'Storm':wet>.1?'Rain':mist>.54?'Mist':cloud>.42?'Cloudy':'Clear';
  const strike=sky==='Storm'?lightning(time,seed):null;
  const flash=strike?strike.strength*Math.exp(-5.6*strike.age):0;
  return {hour,snow,daylight,warmth,cloud,mist,rain,precipitation,storm,wind,weather:sky,label,seed,direction,strike,flash};
}
export type Sky=ReturnType<typeof skyAt>;
