import { assetUrl } from '../app';
import type { Family, Animal } from './company-frames';
import rects from './pose-rects.json';

type Sheet='companies'|'village-motion';
type Subject=Family|Animal|'porter'|'crew';
const pages:Partial<Record<Sheet, HTMLImageElement>>={};
const retry:Partial<Record<Sheet, number>>={};
const used:Partial<Record<Sheet, number>>={};
let timer=0;

// Release the decoded pages after leaving a realm or switching to WebGL.
function expire(){
  const cutoff=Date.now()-30000;
  for(const key of Object.keys(pages) as Sheet[]){
    if((used[key]??0)<cutoff)delete pages[key];
  }
  timer=Object.keys(pages).length ? window.setTimeout(expire,15000) : 0;
}

// The two packed sheets are independent. A missing page falls back to the
// old strategic art, and can recover when the browser comes back online.
export function poseSheet(name:Sheet){
  const now=Date.now();
  used[name]=now;
  let img=pages[name];
  if(!img){
    if((retry[name]??0)>now)return;
    if(!timer)timer=window.setTimeout(expire,15000);
    pages[name]=img=new Image();
    img.decoding='async';
    img.onerror=()=>{if(pages[name]===img){delete pages[name];retry[name]=Date.now()+15000}};
    img.src=assetUrl('miniatures/'+name+'.webp');
  }
  return img.complete && img.naturalWidth ? img : undefined;
}

export function drawPose(g:CanvasRenderingContext2D,img:HTMLImageElement,key:Subject,frame:number,
                         x:number,y:number,scale=1){
  // Crops retain their original offsets from a fixed foot or axle pivot.
  const [sx,sy,w,h,dx,dy]=rects[key][frame], px=scale*.25;
  g.drawImage(img,sx,sy,w,h,x+dx*px,y+dy*px,w*px,h*px);
}
