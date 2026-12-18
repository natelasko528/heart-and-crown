import { app } from './app';
import { anchor, density, pan, project, view } from './world/view';

type Point = {x:number; y:number};

// Measure projected positions rather than world bounds. A diagonal column
// may span the entire width in one orbit and only the height in another.
export function frameCompanies(companies:readonly Point[], top:number, bottom:number, clamp:()=>void) {
  const width=view.width, height=bottom-top;
  if (!companies.length || width<=0 || height<=0) return;
  const points=()=>companies.map(c=>project(c.x,c.y));
  const positions=points();
  const extent=(axis:0|1)=>{
    const values=positions.map(p=>p[axis]);
    return Math.max(...values)-Math.min(...values);
  };
  const unit=density();
  // Leave space for formations and their number plates. Never pull the
  // player closer when their existing zoom already fits the selection.
  const scale=Math.min(1, (width-38)/(extent(0)+unit*.88), (height-48)/(extent(1)+unit*.96));
  if (scale<1) {
    app.cam.z*=Math.max(.01,scale);
    clamp(); // The renderer sets its own zoom floor for this map and device.
  }

  // If the floor prevents the entire formation fitting, keep the lead
  // company and nearby ranks in view rather than centering on empty terrain.
  const projected=points();
  const [x,y]=projected[0];
  const distance=([u,v]:number[])=>Math.max(Math.abs(x-u)/width,Math.abs(y-v)/height);
  let left=x,right=x,first=y,last=y;
  for (const [u,v] of projected.sort((a,b)=>distance(a)-distance(b))) {
    const l=Math.min(left,u), r=Math.max(right,u), t=Math.min(first,v), b=Math.max(last,v);
    if (r-l>width-28 || b-t>height-40) continue;
    left=l;right=r;first=t;last=b;
  }
  const roomAbove=Math.min(13,Math.max(0,(height-(last-first))/2-14));
  pan((left+right-width)/2,(first+last-top-bottom)/2-roomAbove);
  clamp();
}

// A deliberate jump to a company should reveal its formation in one tap,
// even when the whole group needed overview zoom. Preserve closer views.
export function inspectCompany(c:Point,top:number,bottom:number,clamp:()=>void){
  const detail=Math.min(60,Math.max(44,(bottom-top)*.34));
  if(density()<detail)app.cam.z*=detail/density();
  anchor(c.x,c.y,view.width/2,(top+bottom)/2+13);
  clamp();
}

// Start after the last visited ID. Prefer a missing company over another
// member already beside it on screen. When all fit, inspect each in order.
export function nextCompany<T extends Point & {id:number}>(members:T[], last:number|undefined, top:number, bottom:number) {
  const away=members.filter(c=>{
    const [x,y]=project(c.x,c.y);
    return x<10 || x>view.width-10 || y<top+10 || y>bottom-10;
  });
  const index=members.findIndex(c=>c.id===last);
  let next=members[(index+1)%members.length];
  if(away.length){
    const offscreen=new Set(away);
    for(let i=1;i<=members.length;i++){
      const c=members[(index+i)%members.length];
      if(offscreen.has(c)){next=c;break}
    }
  }
  let direction:number|undefined;
  if(next&&away.includes(next)){
    const [x,y]=project(next.x,next.y);
    const angle=Math.atan2(y-(bottom+top)/2,x-view.width/2);
    direction=((8+Math.round(angle*4/Math.PI))%8)*45;
  }
  return {next,direction,count:away.length};
}
