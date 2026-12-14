import * as T from 'three';
import type { State } from '../sim/sim';
import { pov } from '../hero-view';
import { battleTime } from './time';
import { finishes } from './generals-art';

type Point = [number,number,number];
type Band = [number,number,number];
const leather=0x512c1c, seam=0x251819, wood=0x854927, bronze=0x8b4f1c, gold=0xe5a738, gilt=0xffdf89;
const iron=0x34404e, plate=0x8397aa, silver=0xcad6d9, blue=0x28457a, enamel=0x417ddd;
const wool=0x224076, fold=0x151d2b;
const turn=Math.PI*2;

// A single vertex-coloured mesh per moving part. Profiles give distance along the axis,
// radius and colour, so each rolled edge gets its own bevel and highlights.
function metalwork(){
  const points:number[]=[], colors:number[]=[], faces:number[]=[], polish:number[]=[];
  const paint=new T.Color();
  function vertex([x,y,z]:Point,c:number){
    paint.setHex(c);
    polish.push(c===silver||c===plate?1:c===gold||c===bronze||c===gilt?.8:
      c===enamel||c===iron||c===blue?.55:.04);
    colors.push(paint.r,paint.g,paint.b);
    return points.push(x,y,z)/3-1;
  }
  function mould(a:Point,along:Point,bands:Band[],n=12){
    const axis=new T.Vector3(...along).normalize();
    const v=axis.clone().cross(new T.Vector3(Math.abs(axis.x)<.9?1:0,0,Math.abs(axis.x)<.9?0:1)).normalize();
    const u=v.clone().cross(axis);
    const start=points.length/3;
    for(const [t,r,c] of bands){
      for(let i=0;i<n;i++){
        const x=r*Math.cos(turn*i/n),y=r*Math.sin(turn*i/n);
        vertex([a[0]+t*axis.x+x*u.x+y*v.x,a[1]+t*axis.y+x*u.y+y*v.y,a[2]+t*axis.z+x*u.z+y*v.z],c);
      }
    }
    const last=start+(bands.length-1)*n;
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      for(let k=start;k<last;k+=n)faces.push(k+i,k+j,k+j+n,k+i,k+j+n,k+i+n);
      if(i>0&&j!==0)faces.push(start,start+j,start+i,last,last+i,last+j);
    }
  }
  function rod(a:Point,b:Point,r:number,c:number,end=r,n=7){
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
    mould(a,[x,y,z],[[0,r,c],[Math.hypot(x,y,z),end,c]],n);
  }
  function stud(x:number,y:number,z:number,r:number,c=gold){
    mould([x,y,z],[0,0,1],[[-r*.4,r,c],[r*.3,r,c],[r*.78,r*.56,c]],7);
  }
  function finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));
    g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    g.setAttribute('polish',new T.Float32BufferAttribute(polish,1));
    g.setIndex(faces);
    g.computeVertexNormals();
    return g;
  }
  return {mould,rod,stud,finish};
}

function commandStaff(){
  const {mould,rod,stud,finish}=metalwork();
  // Leather binding, etched blue barrel and a pierced crown of gold leaves.
  mould([0,0,0],[0,1,0],[
    [-96,13,bronze],[-86,23,gold],[-80,23,gilt],[-74,17,bronze],
    [-72,15,seam],[56,16,wood],[58,19,bronze],[61,22,gilt],[66,22,gold],[68,17,bronze],
    [70,15,blue],[77,14,enamel],[295,13,blue],[299,17,bronze],[302,19,gold],[305,19,gilt],
    [307,16,bronze],[314,16,gold],[318,24,gilt],[323,25,gold],[328,26,bronze],
    [331,26,blue],[352,27,enamel],[354,30,bronze],[359,31,gold],[362,29,gilt],[365,23,bronze],
    [371,18,blue],[391,14,enamel],[401,5,gilt],
  ],16);
  for(const y of [82,94,280,292]){
    mould([0,y,0],[0,1,0],[[-3,14,bronze],[-2,16,gold],[1,16,gilt],[3,14,bronze]]);
  }
  for(let i=0;i<8;i++){
    const a=turn*i/8,x=Math.cos(a),z=Math.sin(a);
    const at=(r:number,y:number):Point=>[x*r,y,z*r];
    rod(at(14,98),at(13,279),1.3,gold,1,5);
    rod(at(26,359),at(31,383),4.5,bronze,8);
    rod(at(31,383),at(26,398),8,gilt,1.3);
    stud(...at(27,342),4.5);
  }
  for(const y of [119,188,257]){
    for(const side of [-1,1]){
      rod([0,y-17,15],[side*8,y,12],1.7,gilt);
      rod([side*8,y,12],[0,y+17,15],1.7,gold);
    }
    stud(0,y,15,3,gilt);
  }
  // The curled fingertips disappear into the grip. A thumb plate crosses
  // their inner joints and brass pins catch light on the knuckles.
  mould([18,-47,0],[0,1,0],[[0,22,seam],[19,30,leather],[78,29,leather],[94,24,seam]],10);
  for(let i=0;i<4;i++){
    const y=34-22*i, x=i===3?-20:-25, z=i===3?13:16;
    rod([x,y,-9],[x,y,z],10,seam,10);
    rod([x,y,z],[39,y,18],8,leather,8);
    for(const [a,b] of [[x,-6],[-5,19],[20,41]]){
      const r=i===3?9:10;
      const base=a===x?z:20;
      mould([a,y,base],[1,0,a===x?.22:-.1],[
        [0,r-2,iron],[2,r,plate],[b-a-4,r+1,plate],[b-a-2,r+1,silver],[b-a,r-2,iron],
      ],8);
      if(a===20)stud(a+9,y,base+10,2.7);
    }
  }
  mould([43,-10,37],[-1,.8,.09],[
    [0,14,seam],[7,17,leather],[18,15,iron],[21,16,plate],[35,14,silver],
    [36,13,iron],[40,13,plate],[55,12,plate],[61,9,silver],[64,4,iron],
  ],9);
  stud(26,4,53,3);
  return finish();
}

function vambrace(){
  const {mould,rod,stud,finish}=metalwork();
  // Tapering steel vambrace and articulated cuffs.
  const arm:Point=[0,0,1];
  mould([0,0,0],arm,[
    [0,27,seam],[41,33,leather],[47,36,iron],[59,40,plate],[65,40,silver],
    [67,42,bronze],[71,43,gilt],[75,43,gold],[77,42,iron],[175,56,plate],
    [220,59,iron],[222,61,gold],[226,62,gilt],[235,62,bronze],[237,60,leather],
    [243,61,seam],[262,72,wool],[268,72,wool],[275,62,fold],[294,74,wool],
    [316,78,wool],[324,68,fold],[329,70,wool],[346,76,fold],[365,81,wool],
    [394,82,wool],[406,73,fold],[420,77,wool],[445,80,fold],[900,85,wool],
  ],14);
  for(let i=0;i<3;i++){
    const y=22+13*i;
    mould([0,0,0],arm,[[y,35+i,iron],[y+8,37+i,plate],[y+11,38+i,silver],[y+13,38+i,iron]]);
  }
  for(let i=0;i<8;i++){
    const a=i*turn/8,x=Math.cos(a),y=Math.sin(a);
    rod([x*42,y*42,78],[x*56,y*56,175],1.5,i%2===0?gold:silver,1.7);
    rod([x*56,y*56,175],[x*59,y*59,220],1.7,i%2===0?gold:silver);
    stud(x*41,y*41,77,3,gilt);
  }
  return finish();
}

function shield(){
  const {mould,rod,stud,finish}=metalwork();
  // The raised border, pins and eight-point star echo the royal heater.
  mould([0,0,0],[0,0,1],[
    [-20,166,leather],[-8,170,bronze],[2,170,gold],[7,167,gilt],[9,162,bronze],
    [11,153,gold],[13,150,gilt],[13,147,bronze],[10,145,blue],[15,132,enamel],
    [16,130,gold],[16,127,bronze],[16,126,blue],[27,36,blue],[28,30,bronze],[33,25,gold],
  ],32);
  for(let i=0;i<32;i++){
    const a=i*turn/32,x=Math.cos(a),y=Math.sin(a);
    stud(157*x,157*y,11,4,gilt);
    if(i%4===0){
      const reach=i%8===0?114:78;
      rod([x*18,y*18,32],[x*reach,y*reach,24],14,gilt,1.5);
    }
  }
  stud(0,0,35,21);
  stud(0,0,46,12,enamel);
  return finish();
}

const smooth=(t:number)=>T.MathUtils.smoothstep(t,0,1);
export class HeroHands {
  private finish=finishes();
  private material=this.finish.material;
  private right=new T.Mesh(commandStaff(),this.material);
  private arm=new T.Mesh(vambrace(),this.material);
  private anchor=new T.Vector3();
  private axis=new T.Vector3(0,0,1);
  private left=new T.Mesh(shield(),this.material);
  private time=-1;
  private stride=0;
  private gait=0;
  private session=-1;
  private brightness={value:1};
  constructor(private camera:T.PerspectiveCamera,software=false){
    // The last three draws occupy a narrow depth interval at the eye. This
    // keeps all overlapping fingers depth-tested without clearing the map.
    this.material.flatShading=false;
    this.material.side=T.FrontSide;
    this.material.fog=false;
    this.material.transparent=!software;
    const brush=this.material.onBeforeCompile.bind(this.material);
    this.material.onBeforeCompile=(shader,renderer)=>{
      if(software){
        // Software WebGL spends most of its time shading the overlapping
        // bevels. Light them once per vertex, still using the actual pose.
        shader.uniforms.day=this.brightness;
        shader.vertexShader=`
          uniform float day;
          varying vec3 tint;
          attribute float polish;
          void main(){
            vec3 n=normalize(normalMatrix*normal);
            float key=max(0.,dot(n,normalize(vec3(-.65,.92,.6))));
            float glint=pow(max(0.,dot(n,normalize(vec3(-.44,.62,1.)))),19.);
            tint=day*((.49+.25*n.y+key*.79)*color.rgb+vec3(glint*polish*.77));
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            gl_Position.z = .025*gl_Position.z-.975*gl_Position.w;
          }`;
        shader.fragmentShader=`varying vec3 tint;
          void main(){
            gl_FragColor=vec4(tint,1.);
            #include <colorspace_fragment>
          }`;
        return;
      }
      brush(shader,renderer);
      shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n gl_Position.z = .025 * gl_Position.z - .975 * gl_Position.w;');
    };
    camera.layers.enable(1);
    for(const mesh of [this.arm,this.right,this.left]){
      mesh.layers.set(1);
      mesh.renderOrder=software?-50:100;
      camera.add(mesh);
    }
  }
  update(s:State,still:boolean,daylight=1){
    this.brightness.value=.49+.51*daylight;
    const now=battleTime(s);
    const dt=this.session===pov.session?Math.max(0,Math.min(.1,now-this.time)):0;
    if(this.session!==pov.session||still)this.stride=this.gait=0;
    this.session=pov.session;
    this.time=now;
    this.gait+=((pov.walking&&!still?1:0)-this.gait)*(1-Math.exp(-14*dt));
    this.stride+=dt*this.gait*10;
    const swing=now-pov.swing,signal=now-pov.signal;
    const strike=still?0:smooth(swing/.16)*smooth((.51-swing)/.35);
    const raise=still?0:smooth(signal/.24)*smooth((1.12-signal)/.56);
    const step=Math.sin(this.stride)*this.gait,bob=Math.cos(this.stride*2)*this.gait;
    const breath=still?0:Math.sin(now*2.22);
    const aspect=this.camera.aspect, depth=.19;
    const h=depth*Math.tan(this.camera.fov*Math.PI/360),w=h*aspect;
    const unit=.00205*Math.min(h,w*1.26);
    this.right.scale.setScalar(unit);
    this.left.scale.setScalar(unit);
    this.right.position.set(w*(.60+.022*step-.27*strike-.08*raise),
      h*(-.63+.014*breath+.021*bob+.09*strike+.36*raise),-depth-.063*strike);
    this.right.rotation.set(-.26+.023*step-.89*strike+.15*raise,.17+.018*step,
      -.095+.025*step+.545*strike+.155*raise);
    // Rotate the forearm about the wrist independently of the staff. Its
    // other end stays on the shoulder side of the frame during a swing.
    this.arm.position.set(24,-4,18).multiplyScalar(unit)
      .applyQuaternion(this.right.quaternion).add(this.right.position);
    this.anchor.set(w*(1.27-.27*strike),-h*(1.46+.3*strike),-.04).sub(this.arm.position).normalize();
    this.arm.quaternion.setFromUnitVectors(this.axis,this.anchor);
    this.arm.scale.setScalar(unit);
    this.left.position.set(w*(-.91-.022*step+.05*strike),h*(-.95-.02*bob+.009*breath+.13*strike),-depth);
    this.left.rotation.set(-.15,.47+.045*step,.26);
  }
  dispose(){
    this.camera.remove(this.arm,this.right,this.left);
    this.camera.layers.disable(1);
    this.arm.geometry.dispose();
    this.right.geometry.dispose();
    this.left.geometry.dispose();
    this.finish.tile.dispose();
    this.material.dispose();
  }
}
