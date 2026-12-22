import valley from '../../art/valley.webp';
import { T } from '../sim/data';
import type { State } from '../sim/sim';
import { miniature } from './sprites';
import type { Sky } from '../sky';
import { stamp as copy } from './stamp';

type Pen=CanvasRenderingContext2D;
let landscape:HTMLImageElement|undefined,pending=false,retryAfter=0;

// Canvas and WebGL share the grass, gravel, outcrop and leaf source. The
// small starter textures remain available during a slow or offline load.
export function warmLandscape(redraw:()=>void){
  if(landscape||pending||Date.now()<retryAfter)return;
  pending=true;
  const img=new Image();
  img.decoding='async';
  img.onerror=()=>{pending=false;retryAfter=Date.now()+15000};
  img.onload=()=>{
    landscape=img;
    pending=false;
    redraw();
  };
  img.src=valley;
}

// Paint a continuous expanse in world coordinates. Reflection guards
// against seams and the second direction conceals the mirrored patches.
function meadow(g:Pen,img:HTMLImageElement,x:number,y:number,side:number,span:number,angle:number){
  const cs=Math.cos(angle),sn=Math.sin(angle);
  const u=cs*(x+side*.5)+sn*(y+side*.5),v=cs*(y+side*.5)-sn*(x+side*.5);
  const margin=.5*side*(cs+Math.abs(sn)), crop=img.width*.47;
  g.save();g.rotate(angle);
  for(let j=Math.floor((v-margin)/span);j*span<v+margin;j++){
    for(let i=Math.floor((u-margin)/span);i*span<u+margin;i++){
      g.save();
      g.translate((i+(i&1))*span,(j+(j&1))*span);
      g.scale(i&1?-1:1,j&1?-1:1);
      g.drawImage(img,12,12,crop,crop,0,0,span+.5,span+.5);
      g.restore();
    }
  }
  g.restore();
}

const patches=new Map<number,HTMLCanvasElement>();
// Ploughed ground, stone and leaf litter feather into the adjoining tile.
// Keep the patch cache independent of map seed and zoom.
function patch(img:HTMLImageElement,kind:number,v:number){
  const key=kind*4+v;
  const cached=patches.get(key);
  if(cached)return cached;
  const tile=document.createElement('canvas');
  tile.width=tile.height=224;
  const p=tile.getContext('2d')!;
  const stone=kind===T.HILL, woods=kind===T.FOREST, crops=kind===T.FERTILE;
  const base=img.width/2, width=base*.72;
  const u=(stone?0:base)+base*(.05+.16*(v%2)), y=base*((stone||woods?1:0)+.05+.16*(v>>1));
  p.drawImage(img,u,y,width,width,0,0,224,224);
  if(crops){
    // A warm stand of seed heads keeps fertile land distinct at overview.
    p.globalAlpha=.4;
    p.drawImage(img,u-base,y,width,width,0,0,224,224);
    p.globalAlpha=1;
    p.fillStyle='#e6a8365e';p.fillRect(0,0,224,224);
    p.strokeStyle='#ffd67b54';p.lineWidth=1.4;
    for(let i=0;i<125;i++){
      const x=8+(i*137)%206,h=8+(i*89)%204;
      p.beginPath();p.moveTo(x,h);p.lineTo(x+2,h-6);p.stroke();
    }
  }else if(woods){
    p.fillStyle='#281d1ac5';p.fillRect(0,0,224,224);
  }
  const edge=p.createRadialGradient(112,112,0,112,112,112);
  edge.addColorStop(0,'#000');edge.addColorStop(.46,'#000');
  edge.addColorStop(.76,'#0009');edge.addColorStop(1,'#0000');
  p.globalCompositeOperation='destination-in';
  p.fillStyle=edge;p.fillRect(0,0,224,224);
  patches.set(key,tile);
  return tile;
}

export function terrainLayer(g:Pen,s:State,x0:number,y0:number,count:number,tile:number){
  const img=landscape;
  if(!img)return false;
  const x=x0*tile,y=y0*tile,side=count*tile;
  g.save();
  meadow(g,img,x,y,side,tile*2.18,0);
  g.globalAlpha=.36;
  meadow(g,img,x,y,side,tile*1.16,-.72);
  g.globalAlpha=1;
  // Earth tones in open meadows keep small company colours legible.
  g.fillStyle='#9e794943';g.fillRect(x,y,side,side);
  for(let layer=0;layer<2;layer++){
    for(let j=Math.max(y0-1,0);j<Math.min(y0+count+1,s.h);j++){
      for(let i=Math.max(x0-1,0);i<Math.min(x0+count+1,s.w);i++){
        const idx=i+s.w*j;
        if(!s.explored[idx])continue;
        const t=s.terrain[idx];
        if(t===T.WATER||t===T.FORD)continue;
        if(layer?!s.bAt[idx]:t===T.GRASS)continue;
        const k=(Math.imul(i,3373)^Math.imul(j,7901)^s.seed)>>>0;
        const stamp=patch(img,layer?T.GRASS:t,k&3);
        const dim=tile*(layer?1.48:1.83);
        g.globalAlpha=layer?.92:t===T.HILL?.92:t===T.FOREST?.77:.95;
        g.save();g.translate((i+.5)*tile,(j+.5)*tile);
        g.rotate(.53*((k>>5)&7));g.drawImage(stamp,-dim*.5,-dim*.5,dim,dim);
        g.restore();
      }
    }
  }
  // Clear-day grade, baked with the ground: warm sunlit turf with deeper contrast.
  g.globalCompositeOperation='soft-light';
  g.fillStyle='#ffd79a80';g.fillRect(x,y,side,side);
  g.globalCompositeOperation='source-over';
  g.restore();
  return true;
}

// A compact silhouette projects onto the ground with the same solar arc
// used by the WebGL view. The existing contact shadow remains on cloudy days.
const silhouettes=new Map<string,HTMLCanvasElement>();
let strength=0,lean=.35,depth=.3;
export function lightTerrain(sky:Sky){
  const arc=Math.sin((sky.hour-12)*Math.PI/12);
  lean=.47*Math.cos(arc);
  depth=.34+.27*Math.sin(arc);
  strength=.33*sky.daylight*(1-.81*sky.cloud)*(1-.67*sky.mist);
}

export function castShadow(g:Pen,id:string,x:number,y:number,width:number,height:number){
  if(strength<.025)return;
  const sprite=miniature(id,x,y);
  if(!sprite)return;
  let stamp=silhouettes.get(sprite.key);
  if(!stamp){
    if(silhouettes.size>=180)silhouettes.delete(silhouettes.keys().next().value!);
    stamp=document.createElement('canvas');
    stamp.width=stamp.height=64;
    const p=stamp.getContext('2d')!;
    const [u,v,w,h]=sprite.rect;
    p.drawImage(sprite.img,u,v,w,h,0,0,64,64);
    p.globalCompositeOperation='source-in';
    const fade=p.createLinearGradient(0,0,0,64);
    fade.addColorStop(0,'#1a1916');fade.addColorStop(.54,'#1a1916d9');fade.addColorStop(1,'#1a191600');
    p.fillStyle=fade;p.fillRect(0,0,64,64);
    silhouettes.set(sprite.key,stamp);
  }
  // The lean follows the sun, which moves slowly: shear the silhouette once and copy it for every building that shares it.
  const c=Math.round(-lean*height*64)/64,d=Math.round(depth*height*64)/64,art=stamp;
  const left=-width*.5+Math.min(0,-c*width),w=width+Math.abs(c*width),h=d*width;
  g.save();g.globalAlpha*=strength;
  g.translate(x,y-width*.12);
  if(h<=0||!copy(g,sprite.key+'/shadow'+c+'/'+d,left,-h,w,h,(p,pw,ph)=>{
    p.setTransform(pw/w,0,0,ph/h,-left*pw/w,ph);
    p.transform(1,0,c,d,0,0);
    p.drawImage(art,-width*.5,-width,width,width);
  })){
    g.transform(1,0,-lean*height,depth*height,0,0);
    g.drawImage(art,-width*.5,-width,width,width);
  }
  g.restore();
}
