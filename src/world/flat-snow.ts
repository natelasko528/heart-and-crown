import type { State } from '../sim/sim';
import { snowTerrain } from '../sim/snow';

type Pen=CanvasRenderingContext2D;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const ease=(v:number)=>v*v*(3-2*v);
const lerp=(a:number,b:number,f:number)=>a+(b-a)*f;

// A small tileable height field, sampled in world space. Bands stretch
// along the wind. Fine grain breaks up the line where frozen turf melts.
let field:Float32Array|undefined;
function windField(){
  if(field)return field;
  const out=new Float32Array(256*256);
  let seed=73489;
  for(const [nx,ny,weight] of [[9,16,.4],[21,30,.29],[44,70,.19],[128,128,.21],[256,256,.19]]){
    const lattice=Float32Array.from({length:nx*ny},()=>{
      seed=(Math.imul(seed,1664525)+1013904223)|0;
      return seed/2147483648;
    });
    for(let j=0;j<256;j++){
      const v=j*ny/256,a=Math.floor(v),b=(a+1)%ny,f=ease(v-a);
      for(let i=0;i<256;i++){
        const u=i*nx/256,x=Math.floor(u),y=(x+1)%nx,t=ease(u-x);
        out[j*256+i]+=weight*lerp(lerp(lattice[a*nx+x],lattice[a*nx+y],t),lerp(lattice[b*nx+x],lattice[b*nx+y],t),f);
      }
    }
  }
  return field=out;
}

// Fine crystals and small windblown ridges are drawn at game resolution,
// separately from the lower resolution depth field. Two small shared
// canvases keep the cost independent of the size of the map.
let detail:HTMLCanvasElement|undefined, stamp:Pen|undefined;
function crystalTexture(){
  if(detail)return detail;
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const g=canvas.getContext('2d')!,im=g.createImageData(512,512),d=im.data;
  const wind=windField();
  let seed=31415;
  for(let j=0,p=0;j<512;j++)for(let i=0;i<512;i++,p+=4){
    const a=wind[(j&255)*256+(i&255)];
    const b=wind[((j+1)&255)*256+(i&255)];
    const drift=wind[(i>>1)*256+(j>>1)];
    seed=Math.imul(seed,1664525)+1013904223|0;
    const grain=seed/2147483648;
    const light=clamp(.64+drift*.18+(a-b)*.81+a*.27+grain*.18);
    d[p]=134+125*light;d[p+1]=153+106*light;d[p+2]=180+77*light;d[p+3]=255;
  }
  g.putImageData(im,0,0);
  return detail=canvas;
}

const res=12;
const fractions=Float32Array.from({length:res},(_,i)=>ease(clamp(.5-(i+.5)/res)));
const sheets=new WeakMap<State,ReturnType<typeof sheet>>();
function sheet(s:State){
  const canvas=document.createElement('canvas');
  canvas.width=s.w*res;canvas.height=s.h*res;
  const pen=canvas.getContext('2d')!;
  const image=pen.createImageData(canvas.width,canvas.height);
  return {canvas,pen,image,step:-1,depth:new Uint8Array(canvas.width*canvas.height),
    cells:new Float32Array(s.w*s.h),dirty:new Uint8Array(s.w*s.h)};
}

// Use the same hill, forest and lowland depths as movement. Interpolate
// around tile centres. Unseen land cannot change the bank or reveal hills.
export function snowGround(g:Pen,s:State,step:number,k:number,ox:number,oy:number,tile:number){
  if(!step)return;
  const layer=sheets.get(s)??sheet(s);
  sheets.set(s,layer);
  const {canvas,pen,image,cells,dirty,depth}=layer;
  const w=s.w,h=s.h,pixels=image.data,wind=windField();
  let changed=false;
  for(let i=0;i<w*h;i++){
    const d=s.explored[i]?Math.fround(snowTerrain(s.terrain[i])*(s.bAt[i]?.67:1)):0;
    if(cells[i]===d)continue;
    cells[i]=d;
    changed=true;
    const x=i%w,y=Math.floor(i/w);
    for(let v=Math.max(0,y-1);v<=Math.min(h-1,y+1);v++){
      dirty.fill(1,v*w+Math.max(0,x-1),v*w+Math.min(w,x+2));
    }
  }
  if(changed){
    for(let i=0;i<dirty.length;i++){
      if(!dirty[i])continue;
      dirty[i]=0;
      const x=i%w,y=Math.floor(i/w),left=x>0?i-1:i,right=x<w-1?i+1:i;
      for(let r=0;r<res;r++){
        const v=r<res/2?fractions[r]:fractions[res-r-1];
        const row=r<res/2?(y?-w:0):(y<h-1?w:0);
        const a=lerp(cells[left],cells[left+row],v),b=lerp(cells[i],cells[i+row],v),c=lerp(cells[right],cells[right+row],v);
        const py=y*res+r;
        for(let j=0;j<res;j++){
          const px=x*res+j,p=py*canvas.width+px;
          const amount=lerp(b,j<res/2?a:c,j<res/2?fractions[j]:fractions[res-j-1]);
          const shift=(py+s.seed)&255,u=(px+(py>>2)+(s.seed>>8))&255;
          const n=wind[shift*256+u],edge=n-wind[((shift+1)&255)*256+u];
          const sun=clamp(.69+n*.32+edge*.39);
          pixels[p*4]=153+99*sun;
          pixels[p*4+1]=177+77*sun;
          pixels[p*4+2]=199+54*sun;
          depth[p]=Math.round(255*clamp((amount-.22)*1.34+n*.36));
        }
      }
    }
  }
  if(changed||layer.step!==step){
    layer.step=step;
    const pack=step/32;
    for(let p=0;p<depth.length;p++){
      const exposure=depth[p]/255;
      pixels[p*4+3]=Math.min(230,Math.max(0,(exposure+.45*pack-.51)*354)*Math.min(1,pack*1.9));
    }
    pen.putImageData(image,0,0);
  }
  // Baked once into the existing map layer, behind borders and all actors.
  g.save();
  g.setTransform(k,0,0,k,ox,oy);
  if(k<.7)g.drawImage(canvas,0,0,w*tile,h*tile);
  else{
    const src=crystalTexture(),span=8*tile;
    if(!stamp){
      const c=document.createElement('canvas');
      c.width=c.height=512;
      stamp=c.getContext('2d')!;
    }
    for(let y=0;y<h;y+=8)for(let x=0;x<w;x+=8){
      if((y+8)*tile*k+oy<=0||y*tile*k+oy>=g.canvas.height||
        (x+8)*tile*k+ox<=0||x*tile*k+ox>=g.canvas.width)continue;
      stamp.globalCompositeOperation='copy';stamp.globalAlpha=1;
      stamp.drawImage(canvas,x*res,y*res,8*res,8*res,0,0,512,512);
      stamp.globalCompositeOperation='source-atop';stamp.globalAlpha=.66;
      stamp.drawImage(src,0,0);
      g.drawImage(stamp.canvas,x*tile,y*tile,span+.25,span+.25);
    }
  }
  g.restore();
}

// Derive upward-facing edges from the specific miniature used on screen.
// Preserve flags, lit windows, dark bark, mortar and shadowed rock faces.
const coats=new Map<string,HTMLCanvasElement>();
const side=112;
function makeCoat(key:string,source:CanvasImageSource,f:number[]){
  const tile=document.createElement('canvas');
  tile.width=tile.height=side;
  const g=tile.getContext('2d',{willReadFrequently:true})!;
  g.drawImage(source,f[0],f[1],f[2],f[3],0,0,side,side);
  const im=g.getImageData(0,0,side,side),d=im.data;
  const tree=key.startsWith('forest'),rock=key.startsWith('hill');
  // Walk upward so the samples above each point are still original pixels.
  for(let y=side-1;y>=0;y--)for(let x=0;x<side;x++){
    const p=(y*side+x)*4;
    if(d[p+3]<12){d[p+3]=0;continue}
    const r=d[p],g=d[p+1],b=d[p+2],light=(r+2*g+b)/4;
    const clear=y<5?1:1-d[p-5*side*4+3]/255;
    const ridge=y<2?0:clamp((light-d[p-2*side*4+1])/75);
    const level=y/side;
    let exposure=0;
    if(tree)exposure=clamp((g-32)/59+.36*ridge+.77*clear)*clamp((.88-level)*4);
    else if(rock)exposure=clamp((light-78)/69+.55*ridge+.88*clear+.28-level*.36);
    else {
      const roof=clamp((.69-level)*5);
      const slate=b>r&&b<=g+32;
      const tile=clamp((r-b-4)/36);
      const cloth=b>r+35||r>g+90||r>172&&g>113&&b<108;
      exposure=cloth?0:clamp(.9*clear+.43*ridge+roof*(slate?.95:tile*.97))*clamp((light-20)/40);
    }
    const sun=clamp((light-35)/148+.24*clear+.18*ridge+(tree?.14:0));
    d[p]=140+114*sun;d[p+1]=165+89*sun;d[p+2]=192+62*sun;
    d[p+3]*=exposure;
  }
  g.putImageData(im,0,0);
  return tile;
}

// Warm a bounded batch between frames. Recompose the static overview once
// for the entire batch, even in a valley with many distinct tree variants.
const pending=new Map<string,{source:CanvasImageSource; f:number[]}>();
export let coatRevision=0;
export function startCoats(){
  if(!pending.size)return;
  const until=performance.now()+1.8;
  for(const [key,{source,f}] of pending){
    pending.delete(key);
    if(coats.size>=192){
      const oldest=coats.keys().next().value!;
      coats.get(oldest)!.width=1;
      coats.delete(oldest);
    }
    coats.set(key,makeCoat(key,source,f));
    if(performance.now()>until)break;
  }
  if(!pending.size)coatRevision++;
}

export function releaseSnow(s:State){
  for(const c of coats.values())c.width=c.height=1;
  coats.clear();pending.clear();
  sheets.delete(s);
}

/** The crust for one miniature, or nothing while it waits for its turn to be made. */
export function snowCoat(key:string,source:CanvasImageSource,f:number[]){
  const mask=coats.get(key);
  if(!mask&&!pending.has(key)&&pending.size<192)pending.set(key,{source,f});
  return mask;
}

export function snowSprite(g:Pen,key:string,source:CanvasImageSource,f:number[],width:number,amount:number){
  const mask=snowCoat(key,source,f);
  if(!mask)return;
  // At a crossing the tree itself is already fading for the unit behind it.
  // Fade the crust faster so it cannot obscure that unit a second time.
  g.globalAlpha*=amount*g.globalAlpha;
  g.drawImage(mask,-width/2,-width,width,width);
}
