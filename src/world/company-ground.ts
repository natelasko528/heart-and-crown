import * as THREE from 'three';
import type { Pose } from './company-motion';

// Sample the actual triangles of the terrain, including the jitter added to
// break up grid lines. Only the nearest four cells can contain the point.
export function heightSampler(width:number,bases:Int32Array,detail:Uint8Array,position:THREE.BufferAttribute|THREE.InterleavedBufferAttribute){
  const p=position.array;
  function triangle(x:number,z:number,i:number,j:number,k:number){
    i*=3;j*=3;k*=3;
    const ax=p[j]-p[i],az=p[j+2]-p[i+2],bx=p[k]-p[i],bz=p[k+2]-p[i+2];
    x-=p[i];z-=p[i+2];
    const d=ax*bz-bx*az;
    if(Math.abs(d)<1e-8)return;
    const u=(x*bz-z*bx)/d,v=(ax*z-az*x)/d;
    if(u<-.0001||v<-.0001||u+v>1.0001)return;
    return p[i+1]+u*(p[j+1]-p[i+1])+v*(p[k+1]-p[i+1]);
  }
  return (x:number,z:number)=>{
    const tx=Math.floor(x),tz=Math.floor(z);
    if(x<0||tx>=width||z<0||tz*width>=bases.length)return 0;
    const tile=tx+tz*width,base=bases[tile];
    if(base<0)return 0;
    const n=detail[tile]===1?10:5,u=(x-tx)*n,v=(z-tz)*n;
    const col=Math.floor(u),row=Math.floor(v);
    for(let a=0;a<4;a++){
      const i=col+(a&1?(u-col<.5?-1:1):0),j=row+(a&2?(v-row<.5?-1:1):0);
      if(i<0||j<0||i>=n||j>=n)continue;
      const b=base+i+j*(n+1);
      const y=triangle(x,z,b,b+n+1,b+1)??triangle(x,z,b+n+1,b+n+2,b+1);
      if(y!==undefined)return y;
    }
    // On a jittered tile seam the true vertex can belong to the adjoining
    // tile. Interpolate its shared boundary rather than snapping to zero.
    const b=base+col+row*(n+1);
    return THREE.MathUtils.lerp(THREE.MathUtils.lerp(p[b*3+1],p[(b+1)*3+1],u-col),
      THREE.MathUtils.lerp(p[(b+n+1)*3+1],p[(b+n+2)*3+1],u-col),v-row);
  };
}

function shade(){
  const n=64,values=new Uint8Array(n*n*4);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const r=((x+.5)*2/n-1)**2+((y+.5)*2/n-1)**2;
    const i=(x+n*y)*4;
    values[i]=values[i+1]=values[i+2]=255;
    values[i+3]=178*Math.max(0,Math.exp(-3.8*r)-.023);
  }
  const mask=new THREE.DataTexture(values,n,n);
  mask.magFilter=mask.minFilter=THREE.LinearFilter;
  mask.needsUpdate=true;
  return mask;
}

// A single instanced pass grounds the whole formation even when real-time
// shadow maps are disabled. Close boots get individual contact patches.
export class CompanyGround {
  private mask=shade();
  private material=new THREE.MeshBasicMaterial({map:this.mask,color:0x130f0b,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  private geo=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  private mesh:THREE.InstancedMesh;
  private matrix=new THREE.Matrix4();
  private count=0;
  constructor(private scene:THREE.Scene){
    this.mesh=this.batch(96);
  }
  private batch(n:number){
    const mesh=new THREE.InstancedMesh(this.geo,this.material,n);
    mesh.frustumCulled=false;
    this.scene.add(mesh);
    return mesh;
  }
  begin(){this.count=0}
  private mark(x:number,y:number,z:number,w:number,d:number,c:number,s:number,hx:number,hz:number){
    let mesh=this.mesh;
    if(this.count===mesh.instanceMatrix.count){
      this.scene.remove(mesh);
      const next=this.batch(this.count*2);
      next.instanceMatrix.array.set(mesh.instanceMatrix.array);
      mesh.dispose();
      mesh=this.mesh=next;
    }
    this.matrix.set(w*c,0,d*s,x, w*(c*hx-s*hz),1,d*(c*hz+s*hx),y+.006,
      -w*s,0,d*c,z, 0,0,0,1);
    mesh.setMatrixAt(this.count++,this.matrix);
  }
  add(key:string,x:number,y:number,z:number,k:number,yaw:number,pose:Pose,close:boolean,sample:(x:number,z:number)=>number){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const horse=key==='knights', engine=key==='siege';
    const w=k*(engine?.68:horse?.45:.28),d=k*(engine?.81:horse?.71:.32);
    const r=.25*w;
    const hx=close?(sample(x+r,z)-sample(x-r,z))/(r*2):0;
    const hz=close?(sample(x,z+r)-sample(x,z-r))/(r*2):0;
    this.mark(x,y,z,w,d,c,s,hx,hz);
    if(!close||horse||engine)return;
    for(let i=0;i<=2;i+=2){
      const hip=pose.legs[i], shin=hip+pose.legs[i+1];
      const dx=k*(i?.036:-.036),rest=i?-.039:.015;
      const dz=k*(.019*Math.cos(hip)-.075*Math.sin(hip)+rest*Math.cos(shin)-.102*Math.sin(shin)+.012);
      const lift=.177+pose.detail[2]-.075*Math.cos(hip)-.019*Math.sin(hip)-.102*Math.cos(shin)-rest*Math.sin(shin);
      const footX=x+c*dx+s*dz,footZ=z-s*dx+c*dz,ground=sample(footX,footZ);
      if(y+k*lift-ground>.015*k)continue;
      this.mark(footX,ground,footZ,k*.105,k*.146,c,s,hx,hz);
    }
  }
  flush(){
    this.mesh.count=this.count;
    this.mesh.visible=this.count>0;
    this.mesh.instanceMatrix.needsUpdate=true;
  }
  dispose(){
    this.scene.remove(this.mesh);this.mesh.dispose();this.geo.dispose();this.material.dispose();this.mask.dispose();
  }
}
