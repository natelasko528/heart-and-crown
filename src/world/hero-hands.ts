import { app } from '../app';
import { duel } from '../sim/duel';
import { uniforms, type Livery } from './marshal-motion';
import { gesture } from './hero-motion';
import * as T from 'three';
import type { State } from '../sim/sim';
import { pov } from '../hero-view';
import { battleTime } from './time';

type Point = [number,number,number];
type Band = [number,number,number];
const leather=0x51301f, seam=0x251819, wood=0x854927, bronze=0x674026, gold=0xb7894e, gilt=0xe8c988;
const iron=0x34404e, plate=0x71808a, silver=0xc0c7ca;
const wool=0x2a3c50, fold=0x151d2b;
const turn=Math.PI*2;

// A single vertex-coloured mesh per moving part. Profiles give distance along the axis,
// radius and colour, so each rolled edge gets its own bevel and highlights.
function metalwork(id:Livery='rowan'){
  const color=new T.Color(uniforms[id].trim).lerp(new T.Color(0x30221c),.23);
  const blue=color.getHex(),enamel=color.multiplyScalar(1.47).getHex();
  const points:number[]=[], colors:number[]=[], faces:number[]=[], polish:number[]=[];
  const paint=new T.Color();
  function vertex([x,y,z]:Point,c:number){
    paint.setHex(c);
    polish.push(c===silver||c===plate?1:c===gold||c===bronze||c===gilt?.8:
      c===enamel||c===iron||c===blue?.55:.04);
    colors.push(paint.r,paint.g,paint.b);
    return points.push(x,y,z)/3-1;
  }
  function mould(a:Point,along:Point,bands:Band[],n=16){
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
  function rod(a:Point,b:Point,r:number,c:number,end=r,n=9){
    const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2];
    mould(a,[x,y,z],[[0,r,c],[Math.hypot(x,y,z),end,c]],n);
  }
  function stud(x:number,y:number,z:number,r:number,c=gold){
    mould([x,y,z],[0,0,1],[[-r*.4,r,bronze],[r*.18,r,c],[r*.67,r*.76,c],[r*.84,r*.28,c]],10);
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
  return {mould,rod,stud,finish,blue,enamel};
}

function commandStaff(id:Livery='rowan'){
  const {mould,rod,stud,finish,blue,enamel}=metalwork(id);
  // Leather binding, fluted barrel and a pierced crown of gold leaves.
  mould([0,0,0],[0,1,0],[
    [-96,13,bronze],[-86,23,gold],[-80,23,gilt],[-74,17,bronze],
    [-72,15,seam],[56,16,wood],[58,19,bronze],[61,22,gilt],[66,22,gold],[68,17,bronze],
    [70,15,blue],[77,14,enamel],[295,13,blue],[299,17,bronze],[302,19,gold],[305,19,gilt],
    [307,16,bronze],[314,16,gold],[318,24,gilt],[323,25,gold],[328,26,bronze],
    [331,26,blue],[352,27,enamel],[354,30,bronze],[359,31,gold],[362,29,gilt],[365,23,bronze],
    [371,18,blue],[391,14,enamel],[401,5,gilt],
  ],32);
  // Beaded collars and dark fluting between the crown leaves.
  for(const [y,r] of [[-84,24],[63,23],[301,20],[317,25],[331,27],[355,32],[363,29]]){
    mould([0,y,0],[0,1,0],[[-1.5,r-1,bronze],[0,r,gilt],[1.5,r-1,gold]],24);
  }
  for(let i=0;i<8;i++){
    const a=turn*(i+.5)/8;
    const x=Math.cos(a),z=Math.sin(a);
    rod([x*23,364,z*23],[x*14,387,z*14],4,bronze,2);
    rod([x*23,325,z*23],[x*28,339,z*28],2,gilt,1);
    rod([x*28,339,z*28],[x*28,355,z*28],1,gold,2);
  }
  for(const y of [82,94,280,292]){
    mould([0,y,0],[0,1,0],[[-3,14,bronze],[-2,16,gold],[1,16,gilt],[3,14,bronze]]);
  }
  for(let i=0;i<8;i++){
    const a=turn*i/8,x=Math.cos(a),z=Math.sin(a);
    const at=(r:number,y:number):Point=>[x*r,y,z*r];
    rod(at(14,98),at(13,279),1.3,gold,1,5);
    rod(at(26,359),at(35,382),4.5,bronze,9);
    rod(at(29,362),at(40,382),1.5,gilt,3);
    rod(at(40,382),at(33,393),3,gold,1);
    rod(at(35,382),at(27,402),9,gold,1.6);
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
  mould([18,-47,0],[0,1,0],[[0,22,seam],[19,30,leather],[78,29,leather],[94,24,seam]],16);
  for(let i=0;i<4;i++){
    const y=34-22*i, x=i===3?-20:-25, z=i===3?13:16;
    rod([x,y,-9],[x,y,z],10,seam,10);
    rod([x,y,z],[39,y,18],8,leather,8);
    for(const [a,b] of [[x,-6],[-5,19],[20,41]]){
      const r=i===3?9:10;
      const base=a===x?z:20;
      mould([a,y,base],[1,0,a===x?.22:-.1],[
        [0,r-2,iron],[2,r,plate],[b-a-4,r+1,plate],[b-a-2,r+1,silver],[b-a,r-2,iron],
      ],12);
      if(a===-5)rod([1,y-5,base+8],[13,y-5,base+8],1.15,iron,1.15,6);
      if(a===20)stud(a+9,y,base+10,2.7);
    }
  }
  mould([43,-10,37],[-1,.8,.09],[
    [0,14,seam],[7,17,leather],[18,15,iron],[21,16,plate],[35,14,silver],
    [36,13,iron],[40,13,plate],[55,12,plate],[61,9,silver],[64,4,iron],
  ],16);
  stud(26,4,53,3);
  // The leather heel of the glove fills the joint at full extension.
  mould([25,-5,10],[.15,-.1,1],[[0,32,seam],[15,35,leather],[29,31,leather],[38,25,seam]],16);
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
  ],32);
  for(const [z,r] of [[70,44],[215,61],[230,63]]){
    mould([0,0,0],arm,[[z-3,r-2,iron],[z-2,r,gold],[z,r+1,gilt],[z+1,r,gold],[z+3,r-2,iron]],32);
  }
  for(let i=0;i<16;i++){
    const a=i*turn/16,x=Math.cos(a),y=Math.sin(a);
    const v=(z:number,r:number,side:number):Point=>[x*r-y*side,y*r+x*side,z];
    rod(v(176,57,0),v(198,59,7),1.1,iron);
    rod(v(198,59,7),v(214,60,0),1,gold);
    rod(v(176,57,0),v(198,59,-7),1,gold);
    rod(v(198,59,-7),v(214,60,0),1.1,iron);
  }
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

function shield(id:Livery='rowan'){
  const {mould,rod,stud,finish,blue,enamel}=metalwork(id);
  // A domed face with a rolled edge and the officer’s raised device.
  mould([0,0,0],[0,0,1],[
    [-20,163,leather],[-14,169,seam],[-8,171,iron],[2,171,plate],[7,168,silver],[8,166,iron],
    [9,165,bronze],[12,164,gold],[12,161,gilt],[10,159,bronze],[9,156,leather],
    [11,146,seam],[11,143,iron],[14,142,plate],[14,137,silver],[15,135,iron],
    [15,132,bronze],[18,131,gold],[18,129,gilt],[15,127,bronze],[14,126,seam],
    [17,119,blue],[21,105,enamel],[27,69,blue],[30,40,blue],[31,9,blue],
  ],72);
  for(let i=0;i<32;i++){
    const a=i*turn/32,x=Math.cos(a),y=Math.sin(a);
    const v=(r:number,z:number,lateral:number):Point=>[x*r-y*lateral,y*r+x*lateral,z];
    const major=i%4===0;
    if(major){
      mould(v(152,10,0),[0,0,1],[[0,11,iron],[2,12,plate],[4,10,iron],[5,7,bronze]],14);
      rod(v(138,15,0),v(108,25,0),6,bronze,1);
      rod(v(138,19,0),v(108,25,0),2.7,gilt,.6);
    }
    stud(...v(152,major?14:10,0),major?7:4,major?gold:plate);
    rod(v(149,12,10),v(155,12,14),.99,gold,.93,6);
  }
  for(const path of uniforms[id].emblem){
    // Elevation changes with the dome. Short segments keep the crest
    // seated on the surface even along its longest curves.
    const at=(i:number):Point=>[path[i]*2.14,-path[i+1]*2.14-8,0];
    const raised=(x:number,y:number,extra:number):Point=>[x,y,32-.00103*(x*x+y*y)+extra];
    for(let i=2;i<path.length;i+=2){
      const [x,y]=at(i-2),[u,v]=at(i);
      const n=Math.ceil(Math.hypot(x-u,y-v)/45);
      const p=(k:number,h:number)=>raised(x+(u-x)*k/n,y+(v-y)*k/n,h);
      for(let k=0;k<n;k++){
        rod(p(k,0),p(k+1,0),8,bronze);
        rod(p(k,4),p(k+1,4),5.4,gold);
        rod(p(k,8),p(k+1,8),1.7,gilt);
      }
      stud(...p(0,4),5.8,gold);
      if(i===path.length-2)stud(...p(n,4),5.8,gold);
    }
  }
  return finish();
}

// Woven backing, tarnish and fine scored lines in the moving mesh's
// own coordinates. One small repeating surface for all three objects.
function brushedSurface(){
  const size=256, pixels=new Uint8Array(size*size*4);
  let seed=19;
  const noise=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296;
  for(let y=0;y<size;y++){
    const nap=noise();
    for(let x=0;x<size;x++){
      const i=4*(y*size+x),fleck=noise();
      pixels[i]=135+nap*42+fleck*68;
      pixels[i+1]=110+fleck*85+Math.sin(x*turn/4)*Math.sin(y*turn/4)*45;
      pixels[i+2]=55+noise()*198;
      pixels[i+3]=255;
    }
  }
  for(let n=0;n<300;n++){
    const u=noise()*size,v=noise()*size,a=noise()*Math.PI;
    const len=2+noise()**4*58;
    for(let j=0;j<len;j++){
      const i=4*(((v+Math.sin(a)*j&255)*size)+(u+Math.cos(a)*j&255));
      pixels[i]=n%3?61:252;
      pixels[i+2]=n%3?12:255;
    }
  }
  const surface=new T.DataTexture(pixels,size,size);
  surface.wrapS=surface.wrapT=T.RepeatWrapping;
  surface.minFilter=T.LinearMipmapLinearFilter;surface.magFilter=T.LinearFilter;
  surface.generateMipmaps=surface.needsUpdate=true;
  return surface;
}

const surfaceShader=`
  uniform sampler2D handSurface;
  varying vec4 finish;
  vec3 patina(){
    vec3 axis=abs(cross(dFdx(finish.xyz),dFdy(finish.xyz)));
    vec2 uv=axis.y>max(axis.x,axis.z)?finish.xz:(axis.z>axis.x?finish.xy:finish.zy);
    vec3 scratch=texture2D(handSurface,uv/232.).rgb;
    vec3 relief=texture2D(handSurface,(uv+vec2(28.,-42.))/1180.).rgb;
    float cloth=.41+.89*scratch.g;
    float steel=.18+.98*scratch.r;
    float burnish=.63+.61*relief.b;
    float albedo=mix(cloth,steel,finish.w)*burnish;
    return vec3(albedo,albedo*(.95+.08*relief.r),albedo*(.91+.16*relief.b));
  }`;

const smooth=(t:number)=>T.MathUtils.smoothstep(t,0,1);
export class HeroHands {
  private tile=brushedSurface();
  private material=new T.MeshPhongMaterial({
    vertexColors:true,specular:0xb0a492,shininess:34,
  });
  private right=new T.Mesh(commandStaff(),this.material);
  private arm=new T.Mesh(vambrace(),this.material);
  private anchor=new T.Vector3();
  private axis=new T.Vector3(0,0,1);
  private left=new T.Mesh(shield(),this.material);
  private time=-1;
  private stride=0;
  private yaw=0;
  private lag=0;
  private id:Livery='rowan';
  private up=new T.Vector3(0,1,0);
  private contact=new T.Quaternion();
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
    this.material.customProgramCacheKey=()=>software?'hands-cpu':'hands-gpu';
    this.material.onBeforeCompile=shader=>{
      shader.uniforms.handSurface={value:this.tile};
      if(software){
        // Software WebGL spends most of its time shading the overlapping
        // bevels. Light them once per vertex, still using the actual pose.
        shader.uniforms.day=this.brightness;
        shader.vertexShader=`
          uniform float day;
          varying vec4 finish;
          varying vec3 tint;
          attribute float polish;
          void main(){
            finish=vec4(position,polish);
            vec3 n=normalize(normalMatrix*normal);
            float key=max(0.,dot(n,normalize(vec3(-.65,.92,.6))));
            float glint=pow(max(0.,dot(n,normalize(vec3(-.44,.62,1.)))),19.);
            vec3 sky=mix(vec3(.06,.038,.028),vec3(.22,.29,.39),smoothstep(.14,.52,n.y));
            vec3 fill=sky*pow(1.-abs(n.z),1.5)*polish;
            tint=day*((.30+.18*n.y+key*.97)*color.rgb+fill+vec3(glint*polish*.73));
            gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
            gl_Position.z = .025*gl_Position.z-.975*gl_Position.w;
          }`;
        shader.fragmentShader=surfaceShader+`varying vec3 tint;
          void main(){
            gl_FragColor=vec4(tint*patina(),1.);
            #include <colorspace_fragment>
          }`;
        return;
      }
      shader.fragmentShader=surfaceShader+"\n"+shader.fragmentShader.replace('#include <specularmap_fragment>',
        '#include <specularmap_fragment>\n vec3 wear=patina();diffuseColor.rgb*=wear;specularStrength*=finish.w*wear.r;');
      shader.vertexShader='attribute float polish;varying vec4 finish;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>','#include <begin_vertex>\n finish=vec4(position,polish);'
      ).replace('#include <project_vertex>',
        '#include <project_vertex>\n gl_Position.z = .025 * gl_Position.z - .975 * gl_Position.w;');
    };
    camera.layers.enable(1);
    for(const mesh of [this.arm,this.right,this.left]){
      mesh.layers.set(1);
      mesh.renderOrder=software?-50:100;
      camera.add(mesh);
    }
  }
  update(s:State,still:boolean,daylight:number,travelled:number,goalX=0,goalY=0){
    this.brightness.value=.49+.51*daylight;
    const now=battleTime(s);
    const dt=this.session===pov.session?Math.max(0,Math.min(.1,now-this.time)):0;
    const d=duel(s,app.onlineSeat), id=app.onlineSeat?s.kingdoms[app.onlineSeat].personality:d?.hero.officer?.id??'rowan';
    if(id!==this.id){
      this.id=id;
      this.right.geometry.dispose();this.left.geometry.dispose();
      this.right.geometry=commandStaff(id);this.left.geometry=shield(id);
    }
    const weight=uniforms[id].weight;
    if(this.session!==pov.session||still){
      this.yaw=pov.yaw;
      this.stride=this.gait=this.lag=0;
    }
    this.session=pov.session;
    this.time=now;
    if(dt>0&&!still){
      const turn=pov.yaw-this.yaw;
      this.lag=T.MathUtils.clamp(this.lag*Math.exp(-12*dt)+Math.sin(turn)*.22,-.078,.078);
      this.yaw=pov.yaw;
      this.gait+=(Math.min(1,travelled/dt)-this.gait)*(1-Math.exp(-12*dt));
      if(travelled<1)this.stride+=travelled*Math.PI/.48;
    }
    const action=gesture(d,now,still);
    const {u,v,reach,pitch,roll,twist,aim,kick,guard,rebound}=action;
    const signal=now-pov.signal;
    const raise=still||d?.attacking(now)?0:smooth(signal/.24)*smooth((1.12-signal)/.56);
    const step=Math.sin(this.stride)*this.gait,bob=Math.cos(this.stride*2)*this.gait;
    const breath=still?0:Math.sin(now*2.22);
    const aspect=this.camera.aspect,depth=.19;
    const h=depth*Math.tan(this.camera.fov*Math.PI/360),w=h*aspect;
    const unit=.00264*Math.min(h,w*1.72);
    this.right.scale.setScalar(unit*1.10);
    const narrow=smooth((1.18-aspect)/.72);
    this.left.scale.setScalar(unit*(1.04-.28*narrow));
    const free=1-aim,settle=(1-weight)*.34;
    this.right.position.set(w*reach*(u*.84+goalX*aim*.84+free*(.031*step-this.lag-.13*raise+.09*guard)),
      h*reach*(v+goalY*aim*.84+free*(.085+.017*breath+.035*bob+.47*raise-.074*guard+settle)),
      -depth*reach+.014*kick);
    this.right.rotation.set(pitch+.039*step+.23*raise,twist+this.lag*2,
      roll+.054*step+.33*raise+settle*3,'ZXY');
    // Intersect the viewing ray with the reach of the model at contact.
    if(aim>0){
      const grip=this.right.position;
      this.anchor.set(w*goalX,h*goalY,-depth).normalize();
      const near=this.anchor.dot(grip);
      const out=Math.sqrt(Math.max(.00001,(unit*428)**2+near*near-grip.lengthSq()));
      this.anchor.multiplyScalar(near+out).sub(grip).normalize();
      this.contact.setFromUnitVectors(this.up,this.anchor);
      this.right.quaternion.slerp(this.contact,aim);
    }
    // The wrist follows the grip. The near end of the sleeve always
    // comes from below the right shoulder, including on the return.
    this.arm.position.set(24,-4,18).multiplyScalar(unit)
      .applyQuaternion(this.right.quaternion).add(this.right.position);
    this.anchor.set(w*(1.05+.32*u),-h*(1.4+.35*aim),-.045).sub(this.arm.position).normalize();
    this.arm.quaternion.setFromUnitVectors(this.axis,this.anchor);
    this.arm.scale.setScalar(unit);
    this.left.position.set(w*(-.77-.031*step-this.lag*.8+(.245-.075*narrow)*guard-(.07+.26*narrow)*aim+.025*raise),
      h*(-.79-.038*bob+.013*breath+.51*guard-(.09+.18*narrow)*aim+.145*raise-.10*rebound),
      -depth+.022*guard+.044*rebound);
    this.left.rotation.set(-.24+.31*guard+.54*rebound,.7+.048*step-.29*guard,.23-.32*guard-.21*rebound);
  }
  dispose(){
    this.camera.remove(this.arm,this.right,this.left);
    this.camera.layers.disable(1);
    this.arm.geometry.dispose();
    this.right.geometry.dispose();
    this.left.geometry.dispose();
    this.tile.dispose();
    this.material.dispose();
  }
}
