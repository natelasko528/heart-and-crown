// One clock for the sky, sunlight, current and rain. Sampling it never consumes
// simulation randomness. A saved realm resumes mid-front, even in another view.
export const DAY_SECONDS=360;
const hours={dawn:5.9,day:12,dusk:18.3,night:0};
const conditions={
  clear: {cloud:.05,wind:.2,mist:0,rain:0},
  cloudy:{cloud:.8,wind:.46,mist:.11,rain:0},
  mist:  {cloud:.42,wind:.12,mist:.94,rain:0},
  rain:  {cloud:.84,wind:.57,mist:.28,rain:.5},
  storm: {cloud:1,wind:.94,mist:.46,rain:1},
};
type Front=keyof typeof conditions;
const routes:Front[][]=[
  ['clear','cloudy','rain','mist','clear','storm','rain','clear'],
  ['clear','mist','cloudy','storm','rain','clear','cloudy','clear'],
  ['clear','rain','cloudy','clear','mist','cloudy','storm','clear'],
];
type Preferences={light?:string;weather?:string};
function smooth(q:number){
  const t=Math.max(0,Math.min(1,q));
  return t*t*(3-2*t);
}
function front(n:number,seed:number):Front{
  const route=Math.abs(Math.imul(seed+Math.floor(n/8),2654435761))%routes.length;
  return routes[route][n%8];
}
export function skyAt(time:number,seed:number,{light,weather}:Preferences={}){
  const fixed=Object.prototype.hasOwnProperty.call(hours,light??'')?hours[light as keyof typeof hours]:undefined;
  const hour=fixed??(9+(time%DAY_SECONDS)*24/DAY_SECONDS)%24;
  const altitude=Math.cos((hour-12)*Math.PI/12);
  const daylight=smooth((altitude+.32)/.64);
  const warmth=1-smooth(Math.abs(altitude)/.58);
  const label=hour<4.5||hour>=19.5?'Night':hour<7.5?'Dawn':hour<16.5?'Day':'Dusk';
  const interval=63,n=Math.floor(time/interval),progress=smooth((time%interval-36)/(interval-36));
  const lock=Object.prototype.hasOwnProperty.call(conditions,weather??'')?weather as Front:undefined;
  const a=conditions[lock??front(n,seed)],b=conditions[lock??front(n+1,seed)];
  const blend=(k:keyof typeof a)=>a[k]+(b[k]-a[k])*progress;
  const cloud=blend('cloud'),mist=blend('mist'),rain=blend('rain');
  const wind=blend('wind')*(.93+.055*Math.sin(time*1.53+seed)+.05*Math.sin(time*.37));
  const sky=rain>.75?'Storm':rain>.1?'Rain':mist>.54?'Mist':cloud>.42?'Cloudy':'Clear';
  return {hour,daylight,warmth,cloud,mist,rain,wind,weather:sky,label};
}
export type Sky=ReturnType<typeof skyAt>;
