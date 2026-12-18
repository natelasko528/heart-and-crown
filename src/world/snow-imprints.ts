import * as THREE from 'three';
import type { Track } from '../snow-tracks';

// Stamps share one quad. A compressed sole has a narrow instep, separate
// heel and toe. Horses leave an open shoe and wheels cut continuous ruts.
const stamp=/* glsl */`
  varying vec2 foot;
  varying vec3 imprint;
  uniform float light;
  void main(){
    vec2 q=foot;
    q.y*=imprint.b;
    // A wind-crumbled lip and compressed, uneven tread survive close zoom.
    float edge=sin(q.x*19.+sin(q.y*14.))*sin(q.y*23.+q.x*9.);
    float d;
    if(imprint.g>1.5){
      d=abs(q.y)-.69;
    } else if(imprint.g>.5) {
      float ring=abs(length(q*vec2(1.,.97))-.62)-.18;
      d=max(ring,min(.28-q.x,.33-abs(q.y)));
    } else {
      float toe=length((q-vec2(.23,.02))*vec2(1.54,1.24))-1.;
      float heel=length((q+vec2(.61,.07))*vec2(3.56,1.56))-1.;
      float arch=length((q+vec2(.25,.24))*vec2(2.9,2.65))-1.;
      d=min(toe,min(arch,heel));
    }
    // Fade the rim at distant zoom, leaving a legible indentation.
    float aa=clamp(fwidth(d)*.55,.075,.52);
    d+=.063*edge;
    float floorMask=1.-smoothstep(-aa,aa,d);
    float lip=(1.-smoothstep(.04,.21+aa,d))*(1.-floorMask)*(.46+.38*foot.y);
    float a=imprint.r*(floorMask*(.70+.07*edge)+lip*.61);
    if(imprint.g>1.5)a*=1.-smoothstep(.66,1.,abs(q.x));
    float bevel=smoothstep(-.52,-.03,d);
    vec3 shade=vec3(.036,.067,.111)*(.91+.25*foot.y-.43*bevel);
    vec3 tint=mix(shade,vec3(.86,.93,1.),lip/(lip+floorMask+.001));
    gl_FragColor=vec4(tint*light,a);
    #include <colorspace_fragment>
  }
`;

const limit=1800;
type Height=(x:number,z:number)=>number;
export class SnowImprints {
  private material=new THREE.ShaderMaterial({
    uniforms:{light:{value:1}},transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:`
      varying vec2 foot;
      varying vec3 imprint;
      void main(){
        foot=position.xz*2.;
        imprint=instanceColor;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:stamp,
  });
  private mesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2),this.material,limit);
  private previous?:readonly Track[];
  private surface?:Height;
  private tick=-1;
  constructor(private scene:THREE.Scene){
    this.mesh.visible=this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(limit*3),3).setUsage(THREE.DynamicDrawUsage);
    this.mesh.name='Snow tracks';
    this.scene.add(this.mesh);
  }
  hide(){this.mesh.visible=false;this.previous=undefined}
  draw(tracks:readonly Track[],tick:number,height:Height,daylight:number){
    if(!tracks.length){this.hide();return}
    this.material.uniforms.light.value=.18+.82*daylight;
    if(this.previous===tracks&&this.tick===tick&&height===this.surface)return;
    this.previous=tracks;this.tick=tick;this.surface=height;
    const mesh=this.mesh,matrix=mesh.instanceMatrix,colour=mesh.instanceColor!;
    const m=matrix.array;
    let count=0;
    for(let i=Math.max(0,tracks.length-limit);i<tracks.length;i++){
      const p=tracks[i],x=p.x,z=p.y;
      if(p.strength<.012)continue;
      const boot=p.kind==='boot',wheel=p.kind==='wheel';
      const angle=p.angle+(boot?p.side*.1:0);
      const u=Math.cos(angle),v=Math.sin(angle);
      const length=p.length*(wheel?1:1.24),width=length*(boot?.59:wheel?.31:.85);
      const dx=u*length,dz=v*length,rx=-v*width,rz=u*width;
      // Fit the plane to both terrain tangents. Only upload at a new
      // simulation sample. Camera movement and orbit reuse the same data.
      const k=count*16;
      m[k]=dx;m[k+1]=height(x+dx*.5,z+dz*.5)-height(x-dx*.5,z-dz*.5);m[k+2]=dz;
      m[k+5]=1;
      m[k+8]=rx;m[k+9]=height(x+rx*.5,z+rz*.5)-height(x-rx*.5,z-rz*.5);m[k+10]=rz;
      m[k+12]=x;m[k+13]=height(x,z)+.0017;m[k+14]=z;m[k+15]=1;
      colour.setXYZ(count++,p.strength,wheel?2:boot?0:1,p.side);
    }
    mesh.count=count;
    mesh.visible=count>0;
    for(const attr of [matrix,colour]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,count*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
  dispose(){
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();this.mesh.dispose();this.material.dispose();
  }
}
