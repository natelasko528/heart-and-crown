// Small art is scaled once to its on-screen size and then copied pixel for pixel on whole device pixels. Scaling the
// same bitmap (worse, a rectangle of the big atlas) every frame was most of the 2D map's drawing cost.
type Pen=CanvasRenderingContext2D;
type Paint=(p:Pen,pw:number,ph:number)=>void;
const BUDGET=32*1048576;
const cache=new Map<string,HTMLCanvasElement>(), ids=new WeakMap<object,number>();
let bytes=0, scale=0, since=0, next=0;
/** The map's device pixels per world pixel, told once a frame. Drawings at any other scale are left alone. */
export function stampScale(k:number){
  if(Math.abs(k-scale)<=1e-6)return;
  scale=k;since=performance.now();cache.clear();bytes=0;
}

/** The cached copy itself, sized for a world rectangle w×h, for callers that shear or fade it. */
export function prescaled(key:string|object,w:number,h:number,paint:Paint){
  if(!scale||performance.now()-since<250)return; // pinching: nothing made now would be used twice
  const pw=Math.max(1,Math.round(w*scale)),ph=Math.max(1,Math.round(h*scale));
  if(pw>512||ph>512)return;
  let id=key as string;
  if(typeof key!=='string'){
    let n=ids.get(key);
    if(n===undefined)ids.set(key,n=next++);
    id='#'+n;
  }
  id+='|'+pw+'x'+ph;
  let c=cache.get(id);
  if(!c){
    if(bytes>BUDGET){cache.clear();bytes=0}
    c=document.createElement('canvas');c.width=pw;c.height=ph;
    const p=c.getContext('2d')!;
    p.imageSmoothingEnabled=true;p.imageSmoothingQuality='high';
    paint(p,pw,ph);
    cache.set(id,c);bytes+=pw*ph*4;
  }
  return c;
}

/** Draw at world rectangle x,y,w,h. `paint` fills a w×h-pixel canvas the first time. Returns false, drawing nothing,
 *  when the view is turned or sheared, or the zoom is still moving: the caller then draws the art itself. */
export function stamp(g:Pen,key:string|object,x:number,y:number,w:number,h:number,paint:Paint){
  const m=g.getTransform();
  if(m.b||m.c||m.d<=0||Math.abs(m.a-scale)>1e-4)return false;
  const c=prescaled(key,w,h,paint);
  if(!c)return false;
  g.drawImage(c,(Math.round(x*m.a+m.e)-m.e)/m.a,(Math.round(y*m.d+m.f)-m.f)/m.d,c.width/m.a,c.height/m.d);
  return true;
}
