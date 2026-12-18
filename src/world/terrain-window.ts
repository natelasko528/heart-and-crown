import * as THREE from 'three';

export type GroundWindow={left:number;top:number;right:number;bottom:number};

// Orthographic projection of the viewport down onto the ground plane. A
// 1.25-tile margin covers jittered bank vertices and the full terrain height span
// at the lowest supported tilt. The front and back edges are exclusive.
export function groundWindow(x:number,z:number,dx:number,dz:number,yaw:number,width:number,height:number):GroundWindow {
  const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
  const rx=dx*c+dz*s+1.25,rz=dx*s+dz*c+1.25;
  return {left:Math.min(width,Math.max(0,Math.floor(x-rx))),right:Math.max(0,Math.min(width,Math.ceil(x+rx))),
    top:Math.min(height,Math.max(0,Math.floor(z-rz))),bottom:Math.max(0,Math.min(height,Math.ceil(z+rz)))};
}

// One draw per surface. Use complete vertices and normals for identical
// shoreline seams, but submit just the index spans for the camera window.
// A camera motion within the same bounds requires no buffer transfer.
export function surfaceWindow(geometry:THREE.BufferGeometry,starts:Uint32Array,width:number){
  const index=geometry.index!;
  const full=index.array.slice();
  index.setUsage(THREE.DynamicDrawUsage);
  let previous:GroundWindow|undefined;
  return (area:GroundWindow|undefined)=>{
    if(!area&&!previous)return;
    if(area&&previous&&area.top===previous.top&&area.left===previous.left&&
        area.bottom===previous.bottom&&area.right===previous.right)return;
    previous=area;
    let n=0;
    if(area){
      for(let row=area.top;row<area.bottom;row++){
        const lo=starts[row*width+area.left],hi=starts[row*width+area.right];
        if(hi===lo)continue;
        index.array.set(full.subarray(lo,hi),n);
        n+=hi-lo;
      }
    }else{
      index.array.set(full);n=full.length;
    }
    geometry.setDrawRange(0,n);
    index.clearUpdateRanges();
    if(n){index.addUpdateRange(0,n);index.needsUpdate=true}
  };
}

// Cache only the static footprint. Sight, opacity, wind and snow continue
// to be evaluated every frame, including when the camera is stationary.
export class SceneryWindow<T extends {x:number;z:number;id:string;size:number}>{
  private source?:T[];
  private key='';
  private candidates:T[]=[];
  clear(){this.source=undefined;this.candidates.length=0}
  select(items:T[],cx:number,cz:number,scale:number,yaw:number,pitch:number,w:number,h:number){
    const key=[cx,cz,scale,yaw,pitch,w,h].join('/');
    if(items===this.source&&key===this.key)return this.candidates;
    this.source=items;this.key=key;this.candidates.length=0;
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const dx=w/scale*.5+1.3,dz=h/scale*.5/Math.sin(pitch)+1.68;
    for(const t of items){
      const x=t.x-cx,z=t.z-cz;
      if(Math.abs(c*x-s*z)>dx||Math.abs(s*x+c*z)>dz)continue;
      if(scale<62&&(t.id==='tuft'||t.size<.49))continue;
      this.candidates.push(t);
    }
    return this.candidates;
  }
}
