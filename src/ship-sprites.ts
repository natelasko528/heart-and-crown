import { assetUrl } from './app';

type Vessel='harbor'|'cutter'|'barge';
type Sheet={image:HTMLImageElement;retryAt:number;colors:Map<number,HTMLCanvasElement>};
const sheets=new Map<Vessel,Sheet>();
const cloth=[[0,0,0],[1,.21,.155],[.26,.78,.37],[.68,.35,.97]];

// Only house cloth carries saturated blue in the baked art. Remap its dye
// once per sheet while retaining shadows, white canvas and brass trim.
function dyed(sheet:Sheet,owner:number){
  const image=sheet.image;
  if(!owner||!cloth[owner])return image;
  const cached=sheet.colors.get(owner);
  if(cached)return cached;
  const c=document.createElement('canvas');
  c.width=image.naturalWidth;c.height=image.naturalHeight;
  const ctx=c.getContext('2d')!;
  ctx.drawImage(image,0,0);
  const pixels=ctx.getImageData(0,0,c.width,c.height), d=pixels.data, dye=cloth[owner];
  for(let i=0;i<d.length;i+=4){
    if(!d[i+3]||d[i+2]-d[i]<20||d[i+2]-d[i+1]<9)continue;
    const depth=d[i+2]-d[i], neutral=d[i]*.82;
    for(let k=0;k<3;k++)d[i+k]=neutral+depth*dye[k];
  }
  ctx.putImageData(pixels,0,0);sheet.colors.set(owner,c);
  return c;
}

/** The sprite's registration point is its waterline centre. Heading zero
 * points down the map for ships, and towards the bank for a harbour. */
export function drawVessel(g:CanvasRenderingContext2D,type:Vessel,x:number,y:number,heading:number,size:number,owner:number):boolean{
  let sheet=sheets.get(type);
  if(!sheet||sheet.retryAt && performance.now()>sheet.retryAt){
    const image=new Image();
    const entry:Sheet={image,retryAt:0,colors:new Map()};
    image.onerror=()=>{entry.retryAt=performance.now()+10000};
    image.src=assetUrl('ships/'+type+'-atlas.webp');
    sheets.set(type,entry);sheet=entry;
  }
  if(!sheet.image.complete||!sheet.image.naturalWidth)return false;
  const src=dyed(sheet,owner);
  const n=type==='harbor'?2:4, count=n*n;
  const angle=Math.round(heading*count/(2*Math.PI));
  const frame=(angle%count+count)%count;
  const pixels=sheet.image.naturalWidth/n, span=size*1.5;
  g.drawImage(src,frame%n*pixels,Math.floor(frame/n)*pixels,pixels,pixels,x-.5*span,y-.65*span,span,span);
  return true;
}
