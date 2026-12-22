import * as THREE from 'three';

const maxWindows=64;
const minOpacity=.235;
type Target = { x:number; z:number; y:number; radius:number; height:number };

// With an orthographic lens each line of sight has the same slope. In plan
// view, the rays from a formation through a prop's height span a capsule.
// Fade over distance from that capsule so even a paused orbit is reversible.
export class SightLines {
  private targets:Target[]=[];
  private sin=0;
  private cos=1;
  private slope=1;
  readonly windows={value:new Float32Array(maxWindows*4)};
  readonly count={value:0};
  reset(yaw:number,pitch:number){
    this.targets.length=0;
    this.sin=Math.sin(yaw);this.cos=Math.cos(yaw);
    this.slope=1/Math.tan(pitch);
  }
  watch(x:number,z:number,y:number,radius:number,height:number){
    this.targets.push({x,z,y,radius,height});
  }
  // Project the formation to view space so the outer branches and the base
  // of a tall keep retain their shape away from the troops. For a crowded
  // overview the instance fade still works without a costly fragment loop.
  project(camera:THREE.Camera){
    const count=this.targets.length;
    this.count.value=count>maxWindows?0:count;
    const m=camera.matrixWorldInverse.elements;
    for(let i=0;i<this.count.value;i++){
      const t=this.targets[i], y=t.y+t.height*.41;
      const out=this.windows.value;
      out[4*i]=m[0]*t.x+m[4]*y+m[8]*t.z+m[12];
      out[4*i+1]=m[1]*t.x+m[5]*y+m[9]*t.z+m[13];
      out[4*i+2]=1/(t.radius+.05);
      out[4*i+3]=1/(t.radius+Math.abs(m[5])*.13+.04);
    }
  }
  // A tap between models can otherwise land on the faded keep behind
  // their silhouettes. Test the visible formation in the same projection.
  pick(x:number,z:number):[number,number]|undefined{
    let best=Infinity,hit:[number,number]|undefined;
    for(const t of this.targets){
      const dx=x-t.x,dz=z-t.z;
      const across=dx*this.cos-dz*this.sin;
      const depth=dx*this.sin+dz*this.cos+t.y*this.slope;
      const gap=Math.max(0,depth,-t.height*.62*this.slope-depth);
      const d2=across*across+gap*gap;
      if(d2<best&&d2<t.radius*t.radius){best=d2;hit=[t.x,t.z]}
    }
    return hit;
  }
  opacity(x:number,z:number,y:number,radius:number,height:number,vesselsOnly=false){
    let cover=0;
    for(const t of this.targets){
      // At a ford the deck supports the army. Only the hull of a
      // vessel sits below the deck and needs to see through the planks.
      if(vesselsOnly&&t.y>=0)continue;
      const top=y+height-t.y;
      if(top<=0)continue;
      const dx=x-t.x,dz=z-t.z;
      const range=t.radius+radius+.32;
      const across=dx*this.cos-dz*this.sin;
      if(Math.abs(across)>=range)continue;
      const depth=dx*this.sin+dz*this.cos;
      const near=Math.max(0,(y-t.y-t.height)*this.slope);
      const far=top*this.slope;
      const gap=Math.max(near-depth,depth-far,0);
      const d2=across*across+gap*gap;
      if(d2>=range*range)continue;
      cover=Math.max(cover,Math.min((range-Math.sqrt(d2))/.42,top/.12));
      if(cover>=1)return minOpacity;
    }
    return 1-(1-minOpacity)*cover*cover*(3-2*cover);
  }
}

// Opaque models (including troops) draw first. In a dense wood a dozen
// translucent leaves can hide the same soldier. Find the nearest surface
// across ALL faded instances, then blend that surface exactly once.
export class CoverPass {
  private depth=new THREE.MeshBasicMaterial({
    transparent:true,side:THREE.DoubleSide,forceSinglePass:true,
    depthWrite:true,colorWrite:false,blending:THREE.NoBlending,
  });
  constructor(readonly surface:THREE.MeshLambertMaterial,sight:SightLines,preserveColor=false){
    surface.transparent=true;
    surface.depthWrite=false;
    surface.depthFunc=THREE.EqualDepth;
    surface.forceSinglePass=true;
    // The monochrome tint needs one channel. The others carry opacity
    // above and below rail height without copying any textured geometry.
    const paint=surface.onBeforeCompile.bind(surface);
    surface.onBeforeCompile=(shader,renderer)=>{
      paint(shader,renderer);
      shader.uniforms.coverWindows=sight.windows;
      shader.uniforms.coverCount=sight.count;
      const varying='varying vec2 coverView;\n';
      shader.vertexShader=varying+shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\ncoverView=mvPosition.xy;');
      if(!preserveColor)shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
        #include <color_vertex>
        vColor.rgb = color.rgb * instanceColor.r;
        vColor.a *= mix(instanceColor.b,instanceColor.g,smoothstep(.076,.16,position.y));
      `);
      shader.fragmentShader=varying+`
        uniform vec4 coverWindows[${maxWindows}];
        uniform int coverCount;
      `+shader.fragmentShader.replace('#include <opaque_fragment>',`
        if(coverCount>0){
          float d2=4.;
          for(int i=0;i<coverCount;i++){
            vec4 window=coverWindows[i];
            vec2 delta=(coverView-window.xy)*window.zw;
            d2=min(d2,dot(delta,delta));
          }
          diffuseColor.a=mix(diffuseColor.a,1.,smoothstep(.77,1.82,sqrt(d2)));
        }
        #include <opaque_fragment>
      `);
    };
    // The dock shader uses instance tint for heraldry and applies opacity
    // through its material. Keep its compiled program separate from trees.
    surface.customProgramCacheKey=()=>preserveColor?'cover-heraldry':'cover';
  }
  front(mesh:THREE.InstancedMesh){
    const pre=new THREE.InstancedMesh(mesh.geometry,this.depth,0);
    pre.instanceMatrix=mesh.instanceMatrix;
    pre.frustumCulled=false;
    pre.renderOrder=-3;
    mesh.renderOrder=-2;
    return pre;
  }
  dispose(){this.depth.dispose();this.surface.dispose()}
}


// Bend a rank's path around nearby trunks. Work in the rank's own frame
// so the choice of side is independent of the camera and simulation path.
export function trunkOffset(trees:{x:number;z:number;size:number}[],x:number,z:number,
  sin:number,cos:number,flank:number,mounted:boolean){
  let shift=0;
  for(const tree of trees){
    const dx=x-tree.x,dz=z-tree.z;
    if(Math.abs(dx)>.51||Math.abs(dz)>.51)continue;
    const across=dx*cos-dz*sin;
    const clearance=(mounted?.088:.061)+.062*tree.size;
    if(Math.abs(across)>=clearance)continue;
    const ahead=-(dx*sin+dz*cos);
    const t=Math.min(1,Math.max(0,1-(Math.abs(ahead)-.06)/(ahead>0?.37:.23)));
    const side=across===0?Math.sign(flank)||1:Math.sign(across);
    shift+=side*(clearance-Math.abs(across))*t*t*(3-2*t);
  }
  // Keep the inner files from stepping across the neighbouring soldier.
  const limit=Math.abs(flank)<.1?.058:shift*flank<0?.069:mounted?.139:.117;
  return Math.max(-limit,Math.min(limit,shift));
}


// A free-aim shot can pass through foliage without a target lock.
// Feather at both sides and at the far end of the sight line so moving
// through the branches doesn't make the whole tree blink in and out.
export function fieldFoliage(eye:THREE.Vector3,target:{x:number;z:number;y:number;strength?:number},
  x:number,z:number,base:number,radius:number,height:number){
  const dx=target.x-eye.x,dz=target.z-eye.z;
  const length=Math.max(.01,Math.hypot(dx,dz));
  const along=((x-eye.x)*dx+(z-eye.z)*dz)/length;
  if(along< -radius||along>length+radius)return 1;
  const ray=eye.y+(target.y-eye.y)*Math.min(1,along/length);
  const side=Math.abs((x-eye.x)*dz-(z-eye.z)*dx)/length;
  const fade=Math.max(THREE.MathUtils.smoothstep(side,radius+.045,radius+.23),
    THREE.MathUtils.smoothstep(Math.max(-along,along-length),0,Math.max(.01,radius)),
    THREE.MathUtils.smoothstep(Math.max(base-ray,ray-base-height),.09,.23));
  return 1-.9*(1-fade)*(target.strength??1);
}
