import type { SnowSurface } from './snow-surface';
import * as THREE from 'three';
import type { Passage } from './river-motion';
import { CoverPass, SightLines } from './cover';

type Type='harbor'|'cutter'|'barge';
type Model=Type|'foam';
type Vec=[number,number,number];
const sea=-.067;

// A single indexed hull per class. All colored planks, cargo, sails and
// rigging are assembled in local space, +Z forward and Y=0 at the water.
class Craft {
  constructor(readonly detail:boolean){}
  private vertices:number[]=[];
  private colors:number[]=[];
  private movement:number[]=[];
  private surfaces:number[]=[];
  private pivots:number[]=[];
  // Rig IDs 1–2 for crew, 3 for passengers, 4 for freight, 5 for rudder, 6 for wash.
  joint:[number,number,number,number]=[0,0,0,0];
  private triangles:number[]=[];
  private palette=new Map<number,THREE.Color>();
  dye=0; cloth:Vec=[0,0,0];
  finish=0; // planks, uprights, slate, cloth, stone, glass, metal, skin, water
  private vertex(p:Vec,hex:number,w=1){
    let c=this.palette.get(hex);
    if(!c){c=new THREE.Color(hex);this.palette.set(hex,c)}
    const gain=Math.min(1.04,.51+Math.max(0,p[1])*4.9);
    this.vertices.push(...p);
    this.colors.push(c.r*gain,c.g*gain,c.b*gain);
    this.surfaces.push(this.finish);
    this.pivots.push(...this.joint);
    this.movement.push(this.dye,this.cloth[0]*w,this.cloth[1]*w,this.cloth[2]*w);
    return this.vertices.length/3-1;
  }
  tri(a:Vec,b:Vec,c:Vec,color:number,wa=1,wb=1,wc=1){
    this.triangles.push(this.vertex(a,color,wa),this.vertex(b,color,wb),this.vertex(c,color,wc));
  }
  quad(a:Vec,b:Vec,c:Vec,d:Vec,color:number){
    const i=this.vertex(a,color);
    this.vertex(b,color);this.vertex(c,color);this.vertex(d,color);
    this.triangles.push(i,i+1,i+2,i,i+2,i+3);
  }
  clothPanel(a:Vec,b:Vec,c:Vec,d:Vec,color:number,wa:number,wb:number,wc:number,wd:number){
    const i=this.vertex(a,color,wa);
    this.vertex(b,color,wb);this.vertex(c,color,wc);this.vertex(d,color,wd);
    this.triangles.push(i,i+1,i+2,i,i+2,i+3);
  }
  box(x:number,y:number,z:number,w:number,h:number,l:number,color:number){
    const a=x-w/2,b=x+w/2,u=y-h/2,v=y+h/2,k=z-l/2,m=z+l/2;
    this.quad([a,v,m],[b,v,m],[b,v,k],[a,v,k],color);
    this.quad([a,u,k],[b,u,k],[b,u,m],[a,u,m],color);
    this.quad([a,u,m],[b,u,m],[b,v,m],[a,v,m],color);
    this.quad([b,u,k],[a,u,k],[a,v,k],[b,v,k],color);
    this.quad([a,u,k],[a,u,m],[a,v,m],[a,v,k],color);
    this.quad([b,u,m],[b,u,k],[b,v,k],[b,v,m],color);
  }
  // A tapered solid spar between arbitrary points, radius in tiles.
  beam(a:Vec,b:Vec,r:number,color:number,rb=r,n=5,caps=true){
    const w=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize();
    const u=new THREE.Vector3(0,1,0);
    if(Math.abs(w.y)>.94)u.set(1,0,0);
    u.cross(w).normalize();
    const v=new THREE.Vector3().crossVectors(w,u);
    const point=(p:Vec,r:number,i:number):Vec=>{
      const ca=r*Math.cos(i*2*Math.PI/n),sa=r*Math.sin(i*2*Math.PI/n);
      return [p[0]+u.x*ca+v.x*sa,p[1]+u.y*ca+v.y*sa,p[2]+u.z*ca+v.z*sa];
    };
    const saved=this.finish;
    if(saved===0&&Math.abs(w.y)>.65)this.finish=1;
    // Share each ring between neighbouring faces. The mast, iron bands
    // and fittings can be round without four copies of every vertex.
    const base=this.vertices.length/3;
    for(let i=0;i<n;i++){
      this.vertex(point(a,r,i),color);this.vertex(point(b,rb,i),color);
    }
    const lo=caps?this.vertex(a,color):0,hi=caps?this.vertex(b,color):0;
    for(let i=0;i<n;i++){
      const j=base+2*i,k=base+2*((i+1)%n);
      this.triangles.push(j,k,k+1,j,k+1,j+1);
      if(caps)this.triangles.push(lo,k,j,hi,j+1,k+1);
    }
    this.finish=saved;
  }
  // The edge vertices on a sewn panel share position, weave and wind weight.
  panel(nx:number,ny:number,p:(u:number,v:number)=>Vec,c:number,weight?:(u:number,v:number)=>number){
    for(let j=0;j<=ny;j++)for(let i=0;i<=nx;i++){
      const u=i/nx,v=j/ny;
      const k=this.vertex(p(u,v),c,weight?.(u,v)??1);
      if(i&&j)this.triangles.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1);
    }
  }
  line(a:Vec,b:Vec,r:number,c:number){
    this.beam(a,b,r,c,r,4,false);
  }
  geometry(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.vertices,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.setAttribute('sail',new THREE.Float32BufferAttribute(this.movement,4));
    g.setAttribute('joint',new THREE.Float32BufferAttribute(this.pivots,4));
    g.setAttribute('finish',new THREE.Float32BufferAttribute(this.surfaces,1));
    g.setIndex(this.triangles);g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
}

const iron=0x413d38, timber=0x673518, oak=0x945626, deck=0xc28c50;
const brass=0xd8a643, rope=0xaa8150, pitch=0x35231b, canvas=0xe9d7ac;
const house=[0x305fba,0xc33b31,0x33864b,0x8b50b6].map(hex=>{
  const c=new THREE.Color(hex);return c.multiplyScalar(1/Math.max(c.r,c.g,c.b));
});
const woods=[0x975d32,0x704327,0x875331,0x744126,0x97522a];

// Clinker planking with a continuously rising bow, swept sheer line,
// projecting strake lips, a tarred waterline and cambered deck boards.
function hull(g:Craft,freight:boolean){
  const n=g.detail?32:14,rows=g.detail?8:5;
  const point=(k:number,j:number,side:number,offset=0):Vec=>{
    const t=2*k/n-1,h=j/rows;
    const beam=freight?.211*(1-.35*t**6):.188*(1-(t<0?.57:.94)*t*t);
    const rise=(freight?.025:.079)*t**4+(!freight&&t>0?.013*t*t:0);
    return [side*(beam*(.66+.34*Math.sin(h*1.93))+offset),-.032+h*(.18+rise),t*(.43+h*.034)];
  };
  const strake=[0x392c26,0x4a3025,0x643d29,0x855335,0x71432e,0x855133,0x583621,0x955d35];
  for(const side of [-1,1]){
    for(let j=0;j<rows;j++){
      const color=strake[Math.round(7*j/(rows-1))];
      g.panel(n,1,(t,h)=>point(n*t,j+h,side,.003*h),color);
      // Close the top edge of the lap all the way back to the next
      // board. At a low camera angle open seams let bright water through.
      g.panel(n,1,(t,h)=>point(n*t,j+1,side,.003*h),0x533927);
      if(j===rows-1)continue;
      const gold=j===rows-2;
      if(gold)g.finish=6;
      if(gold)g.panel(n,1,(t,h)=>point(n*t,j+1-.17*h,side,.004),0xb58b56);
      g.finish=0;
    }
    for(let k=0;k<n;k++){
      const a=point(k,rows,side,.002),b=point(k+1,rows,side,.002);
      g.beam(a,b,.0095,0x93683f,.0095,g.detail?8:4,false);
      if(g.detail && k%3===1){
        const [x,y,z]=a;
        g.finish=6;
        g.beam([x,y+.008,z],[x,y+.011,z],.0034,iron,.0026,6);
        g.finish=0;
      }
    }
  }
  const count=freight?10:8;
  for(let i=0;i<count;i++){
    g.panel(n,1,(t,w)=>{
      const s=2*(i+w)/count-1;
      const [x,y,z]=point(n*t,rows,s);
      return [x,y+.005*(1-s*s),z];
    },[0xb78c59,0xbf9364,0xb38350,0xb98e59][i%4]);
    if(g.detail&&i)g.panel(n,1,(t,w)=>{
      const s=2*i/count-1;
      const [x,y,z]=point(n*t,rows,s);
      return [x+(w-.5)*.0018,y+.006*(1-s*s)+.0003,z];
    },0x513a2a);
  }
  for(const k of [0,n]){
    for(let j=0;j<rows;j++)g.quad(point(k,j,-1),point(k,j,1),point(k,j+1,1),point(k,j+1,-1),strake[j]);
    g.beam(point(k,rows,-1),point(k,rows,1),.01,0xaf8550,.01,8);
  }
}

function standard(g:Craft,p:Vec,size:number){
  const [x,y,z]=p;
  g.beam([x,y-.007,z],[x,y+.015,z],.013,brass,.005);
  const top=(t:number,low:boolean):Vec=>[
    x+t*(.075+.019*Math.sin(t*8))*size,y-(low?.09-.053*t:0)*size-.018*t,z-t*.235*size];
  const count=g.detail?16:8;
  for(let i=0;i<count;i++){
    const t=i/count,u=(i+1)/count;
    g.finish=3;g.dye=t<.75?1:0;
    g.cloth=[.028*size,.009*size,.006*size];
    g.clothPanel(top(t,false),top(u,false),top(u,true),top(t,true),t<.75?0xc7d0df:0xc29348,t,u,u,t);
  }
  g.finish=0;g.dye=0;g.cloth=[0,0,0];
}

function cask(g:Craft,x:number,y:number,z:number,r:number){
  const p=(t:number):Vec=>[x,y+t*r,z];
  g.beam(p(0),p(1.22),.84*r,oak,r,8);
  g.beam(p(1.22),p(2.42),r,0x9b5e32,.84*r,8);
  for(const t of [.35,1.9])g.beam(p(t),p(t+.18),.976*r,iron,.976*r,8,false);
  g.beam(p(2.42),p(2.49),.72*r,deck,.72*r,8);
}
function caseOfGoods(g:Craft,x:number,y:number,z:number,d:number){
  g.box(x,y+d*.5,z,d,d,d,0x9b6032);
  for(const k of [-1,1]){
    g.box(x+d*.32*k,y+d*.52,z,d*.08,d*1.02,d*1.04,0x55331d);
    g.box(x,y+d*.52,z+d*.34*k,d*1.045,d*1.035,d*.063,0xc39b60);
  }
}

function lantern(g:Craft,x:number,y:number,z:number){
  const before=g.finish;
  g.finish=5;
  g.box(x,y,z,.038,.047,.038,0xffbe55);
  g.finish=before;
  g.beam([x,y+.021,z],[x,y+.05,z],.039,iron,.009,4);
  g.box(x,y-.028,z,.048,.009,.048,brass);
  g.line([x,y-.027,z],[x,y+.024,z],.005,brass);
}
function sailor(g:Craft,x:number,y:number,z:number,hand:number,passenger=false){
  g.joint=[x,y+.052,z,passenger?3:hand<0?1:2];
  const p=(h:number,u=0,v=0):Vec=>[x+u,y+h,z+v];
  // Elliptical sections keep tunics broad at the shoulder and narrow at
  // the waist. The hip joint, heels and handholds match both detail tiers.
  const n=g.detail?10:6,limb=g.detail?7:4;
  const profile=(color:number,sections:[number,number,number,number][])=>{
    const count=sections.length-1;
    g.panel(n,count,(t,h)=>{
      const [height,width,depth,forward]=sections[Math.round(h*count)];
      return p(height,width*Math.cos(2*Math.PI*t),forward+depth*Math.sin(2*Math.PI*t));
    },color);
  };
  const leather=0x503321, skin=hand<0?0xbd835e:0xa0684b, cloth=0xb3aca1;
  for(const d of [-1,1]){
    const foot=p(.006,d*.015,d*.009),knee=p(.033,d*.013,.009+d*.003);
    g.beam(foot,knee,.0063,leather,.009,limb,false);
    g.beam(knee,p(.062,d*.008),.008,0x584a3d,.01,limb,false);
    g.beam(foot,p(.004,d*.015,d*.009+.015),.006,pitch,.004,limb);
    if(g.detail)g.beam(p(.023,d*.014,.005+d*.005),knee,.0094,0x392719,.0097,limb,false);
  }
  g.finish=3;g.dye=.79;
  profile(cloth,[[.048,.022,.016,0],[.068,.016,.012,0],[.095,.022,.014,.002],[.107,.021,.013,.003],[.114,.009,.01,.004]]);
  for(const d of [-1,1]){
    const elbow=p(.077,d*.030,.018),wrist=p(.088,d*.014,.039);
    g.beam(p(.1,d*.017,.005),elbow,.0098,cloth,.0076,limb);
    g.dye=0;
    g.beam(elbow,wrist,.0076,0xae916d,.0053,limb,false);
    g.beam(wrist,p(.091,d*.011,.047),.0058,skin,.0048,limb);
    if(g.detail)g.beam(p(.084,d*.019,.032),wrist,.0068,leather,.0058,limb,false);
    g.dye=.79;
  }
  g.dye=0;g.finish=0;
  profile(leather,[[.065,.019,.014,0],[.072,.018,.014,0]]);
  if(g.detail){
    g.finish=6;g.box(x,y+.069,z+.014,.008,.006,.002,0xbf9a62);g.finish=0;
    g.line(p(.072,-.013,.01),p(.108,.016,.015),.0029,leather);
    g.line(p(.072,-.013,-.01),p(.108,.016,-.007),.0029,leather);
    g.box(x+.017*hand,y+.061,z+.004,.011,.013,.016,0x815637);
  }
  g.finish=7;
  profile(skin,[[.11,.007,.007,.005],[.118,.008,.008,.006],[.122,.01,.011,.007],
    [.132,.012,.012,.006],[.141,.01,.011,.006]]);
  if(g.detail){
    g.beam(p(.132,0,.017),p(.127,0,.0195),.0016,skin,.0023,5,true);
    for(const d of [-1,1]){
      g.line(p(.133,.002*d,.018),p(.132,.009*d,.015),.00093,0x503021);
      g.beam(p(.126,.011*d,.005),p(.131,.011*d,.005),.0023,skin,.002,5);
    }
    if(hand<0)profile(0x422919,[[.115,.006,.004,.011],[.121,.011,.011,.008],[.124,.011,.011,.007]]);
  }
  g.finish=3;
  profile(0x402b22,[[.131,.013,.012,.004],[.141,.012,.012,.005],[.145,.001,.001,.005]]);
  g.finish=0;
  if(passenger){
    g.finish=6;
    profile(0x87929e,[[.134,.017,.017,.005],[.143,.014,.014,.005],[.149,.01,.01,.005],[.152,0,0,.005]]);
    profile(0x474743,[[.133,.018,.018,.005],[.135,.021,.021,.005],[.137,.015,.015,.005]]);
    const at=(v:number)=>p(.077,-.029,v),sides=g.detail?16:9;
    g.beam(at(.032),at(.044),.033,iron,.032,sides);
    g.finish=0;g.dye=.82;g.beam(at(.044),at(.047),.03,0xc7c2b6,.029,sides);
    g.dye=0;g.finish=6;
    if(g.detail)g.beam(at(.047),at(.054),.01,0xb48a53,.004,8);
    g.finish=0;
  }else{
    g.finish=3;
    profile(hand<0?0x50261b:0x48311f,[[.134,.014,.014,.005],[.137,.0145,.0145,.005],[.144,.013,.012,.004],[.149,.008,.009,.002],[.151,0,0,.002]]);
    profile(0x795539,[[.135,.015,.015,.005],[.139,.015,.015,.005]]);
    g.finish=0;
    g.line(p(.059,.013*hand,.046),p(.115,-.014*hand,.045),.0027,deck);
  }
  g.joint=[0,0,0,0];
}

function mooring(g:Craft,a:Vec,b:Vec,droop:number){
  let prev=a;
  for(let i=1;i<=6;i++){
    const f=i/6;
    const p:Vec=[a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f-4*droop*f*(1-f),a[2]+(b[2]-a[2])*f];
    g.line(prev,p,.005,rope);prev=p;
  }
}

// A curved canvas sewn in strips. Strain is fixed at the spar and corners,
// with the centre and leech free to respond to the simulation clock.
function mainsail(g:Craft,freight:boolean){
  const width=freight?.39:.535, mast=freight?.66:.79;
  const z=freight?.15:-.037, top=mast-.107;
  const p=(u:number,v:number):Vec=>{
    const billow=Math.sin(u*Math.PI)*Math.sin(v*Math.PI);
    const fold=.0039*Math.cos(24*Math.PI*u)*Math.sin(Math.PI*v*.74);
    const seam=.003*Math.sin(12*Math.PI*u+.91)*v;
    const x=(u-.5)*width*(.83+.17*v);
    return [x, top-(freight?.205:.355)*v+.028*x-.017*v*Math.sin(u*Math.PI)+seam,
      z+x*(freight?.23:.51)+.02+.092*billow+.033*v*Math.sin(u*Math.PI)+fold];
  };
  const rings=g.detail?16:9;
  g.beam([0,.14,z],[0,mast,z],.023,timber,.012,rings);
  g.finish=6;g.beam([0,.16,z],[0,.219,z],.036,iron,.03,rings);g.finish=0;
  g.beam([0,top-.043,z],[0,top+.043,z],.023,rope,.019,rings);
  if(g.detail)for(const h of [.215,top-.045,top+.032,mast-.019]){
    const r=h<.22?.031:h>top+.04?.014:.023;
    g.finish=6;g.beam([0,h,z],[0,h+.006,z],r,iron,r,rings,false);g.finish=0;
  }
  const l=p(-.063,0),r=p(1.063,0);
  g.beam(l,r,.014,timber,.013,g.detail?12:7);
  if(g.detail)for(let i=0;i<=12;i++){
    const u=i/12;
    g.beam(p(u-.006,0),p(u+.006,0),.0156,0x9b7c52,.0156,8,false);
  }
  g.line([0,mast-.013,z],l,.0028,rope);
  g.line([0,mast-.013,z],r,.0028,rope);
  standard(g,[0,mast,z],freight?.75:1);
  for(const side of [0,1]){
    const sign=side*2-1;
    g.line([0,mast-.017,z],[sign*.137,.174,z-.11],.004,pitch);
    g.line(p(side,1),[sign*.137,.175,z-.19],.0039,rope);
    if(g.detail){
      // Shrouds terminate at the gunwale. Each rung is interpolated on
      // the same pair of lines so the rope ladder tapers towards the mast.
      const shroud=(t:number,d:number):Vec=>[sign*(.013+.152*t),top-(top-.175)*t,z+(-.11+.102*d)*t];
      for(const d of [0,1]){
        const a=shroud(.96,d),b=shroud(1,d);
        g.line(shroud(0,d),a,.0021,0x564333);
        g.beam(a,b,.007,timber,.009,8);
      }
      for(let rung=3;rung<=9;rung++){
        const t=rung/10;
        g.line(shroud(t,0),shroud(t,1),.00145,0x7c6042);
      }
    }
  }
  const weigh=(u:number,v:number)=>Math.sin(u*Math.PI)*v;
  g.finish=3;g.cloth=[.004,.007,.017];
  // Twelve widths of sailcloth. The leech carries the house colours;
  // muted warp stripes, reinforced foot and sun-bleached centre stay visible.
  const nx=g.detail?4:2,ny=g.detail?18:9;
  for(let i=0;i<12;i++){
    const border=freight?i%4<2:i===0||i===11;
    const stop=freight?1:.89;
    g.dye=border?.87:0;
    const pigment=border?0xb2bbc2:[0xdccca9,0xd7c4a3,0xe1d3b2][i%3];
    g.panel(nx,ny,(u,v)=>p((i+u)/12,v*stop),pigment,(u,v)=>weigh((i+u)/12,v*stop));
    if(!freight){
      g.dye=.87;
      g.panel(nx,2,(u,v)=>p((i+u)/12,stop+.11*v),0xabb4b7,(u,v)=>weigh((i+u)/12,stop+.11*v));
    }
    if(g.detail&&i){
      g.dye=border?.76:0;
      const join=(u:number,v:number)=>{
        const q=p((i+.038*(u-.5))/12,v*stop);
        q[2]+=.0009;
        return q;
      };
      g.panel(1,ny,join,border?0x93846e:0xbdaa88,(u,v)=>weigh((i+.038*(u-.5))/12,v*stop));
    }
  }
  g.cloth=[0,0,0];g.dye=0;
  if(!freight){
    // A four-pointed gold compass on the main canvas, hoist rig and jib.
    const mark=(u:number,v:number,side:number):Vec=>{
      const q=p(u,v);
      q[2]+=side*.011;
      return q;
    };
    const offset=(i:number):[number,number]=>{
      const a=i*Math.PI/4;
      return [.665+Math.sin(a)*(i%2?.059:.135),.44-Math.cos(a)*(i%2?.085:.252)];
    };
    g.cloth=[.004,.007,.017];
    for(const side of [-1,1])for(let i=0;i<8;i++){
      const a=offset(i),b=offset(i+1);
      const color=i%2?0xa56917:0x72411f;
      g.tri(mark(.665,.44,side),mark(...a,side),mark(...b,side),color,weigh(.665,.44),weigh(...a),weigh(...b));
    }
    g.finish=0;g.cloth=[0,0,0];
    const bow:Vec=[0,.27,.514],peak:Vec=[0,mast-.054,z];
    g.line(bow,peak,.0032,rope);
    g.line(bow,[0,.198,.402],.011,oak);
    const jib=(u:number,v:number):Vec=>{
      const z0=.076*(1-u)+.462*u;
      return [.013+.053*Math.sin(u*Math.PI)*v,.283+(1-u)*(.364-.307*v),z0];
    };
    g.finish=3;
    g.cloth=[.026,.007,.003];
    for(let i=0;i<7;i++){
      g.panel(g.detail?3:1,g.detail?7:2,(u,v)=>jib((i+u)/7,v),i%2?0xc6b596:0xd6c6a1,
        (u,v)=>Math.sin(Math.PI*(i+u)/7)*v);
    }
    g.cloth=[0,0,0];
  }
  g.finish=0;
}
function rig(g:Craft,freight:boolean){
  hull(g,freight);
  for(const s of [-1,1]){
    for(const f of [-1,1]){
      const end=freight?.169:f>0?.068:.098;
      g.beam([s*end,.139,.355*f],[s*end,.221,.355*f],.015,timber);
    }
    for(let i=-2;i<=2;i++){
      const z=i*.088;
      if(!freight){
        // Painted side shields with brass bosses and iron rims.
        const bend=z<0?.57:.94;
        const x=.188*(1-bend*(z/.464)**2);
        const slope=2*.188*bend*z/(.464*.464);
        const cos=1/Math.hypot(1,slope),sin=slope*cos;
        const p=(d:number,h=0,t=0):Vec=>[s*(x+d*cos-t*sin),.124+h,z+d*sin+t*cos];
        const sides=g.detail?18:10;
        g.finish=6;g.beam(p(.002),p(.017),.0435,iron,.0435,sides);
        g.finish=0;g.dye=i%2?0:.84;
        g.beam(p(.017),p(.022),.039,i%2?0xc2af89:0xbbc6cf,.037,sides);
        g.dye=0;g.finish=6;
        g.beam(p(.022),p(.033),.013,0xb68c53,.006,g.detail?12:6);
        if(g.detail){
          g.beam(p(.015),p(.018),.042,0x998056,.041,sides,false);
          for(let j=0;j<4;j++){
            const a=j*Math.PI*.5+.785;
            const rivet=(d:number)=>p(d,.031*Math.sin(a),.031*Math.cos(a));
            g.beam(rivet(.021),rivet(.025),.0025,0xc49b5d,.0018,5);
          }
        }
        g.finish=0;
      }
    }
  }
  if(freight){
    for(let i=0;i<3;i++)caseOfGoods(g,-.124+.121*i,.163,-.156,.109);
    caseOfGoods(g,.02,.276,-.149,.081);
    for(let i=0;i<2;i++)cask(g,-.111+.114*i,.154,-.02,.051);
    g.finish=1;g.box(0,.245,-.34,.30,.17,.178,0x94532d);g.finish=0;
    g.box(0,.232,-.246,.105,.135,.012,pitch);
    g.box(0,.237,-.235,.087,.121,.012,oak);
    g.box(.029,.233,-.225,.013,.011,.011,brass);
    for(const side of [-1,1]){
      const ridge:Vec=[0,.381,-.45];
      g.finish=2;g.quad(ridge,[0,.381,-.237],[side*.173,.319,-.237],[side*.173,.319,-.45],0x91452b);g.finish=0;
      g.tri([side*.149,.316,-.43],[0,.381,-.43],[0,.316,-.43],oak);
      g.tri([side*.149,.316,-.251],[0,.381,-.251],[0,.316,-.251],oak);
      if(g.detail){
        for(let i=0;i<6;i++){
          const z=-.447+i*.036;
          g.line([0,.382,z],[side*.174,.32,z],.0024,0x623424);
        }
        for(let j=1;j<5;j++){
          const u=j/5;
          g.line([side*.173*u,.382-.062*u,-.45],[side*.173*u,.382-.062*u,-.237],.0036,0x6f3727);
        }
        for(const z of [-.425,-.376,-.264]){
          g.box(side*.151,.242,z,.014,.167,.012,0x62351e);
        }
        for(const h of [.219,.299])g.box(side*.158,h,-.319,.018,.008,.116,0x593922);
        g.box(side*.164,.262,-.319,.004,.005,.078,0x6b4027);
      }
      g.box(side*.152,.259,-.32,.01,.079,.093,pitch);
      for(const pane of [-1,1])g.box(side*.158,.263,-.319+pane*.019,.01,.049,.024,0xefad61);
      g.line([side*.172,.32,-.452],[side*.172,.32,-.233],.011,oak);
      g.box(side*.106,.269,-.433,.05,.066,.006,0xf3ac5c);
      for(const t of [-1,1])g.line([side*.183,.161,t*.26],[side*.183,.267,t*.26],.011,timber);
      mooring(g,[side*.183,.253,.26],[side*.183,.253,-.26],.045);
    }
    g.line([0,.382,-.45],[0,.382,-.229],.01,brass);
    lantern(g,-.132,.247,.34);
    sailor(g,.078,.152,.272,1);
    sailor(g,-.061,.158,.307,-1,true);
    sailor(g,.036,.168,.387,1,true);
    // The extra canvas-bound freight only appears on the return journey.
    g.joint=[0,0,0,4];
    caseOfGoods(g,-.108,.273,-.156,.093);
    caseOfGoods(g,.116,.273,-.156,.098);
    g.joint=[0,0,0,0];
  }else{
    for(let k=0;k<4;k++)g.box(0,.168,.182-.105*k,.27,.021,.045,oak);
    g.box(0,.214,-.339,.225,.044,.183,timber);
    g.box(0,.235,-.339,.241,.018,.194,deck);
    if(g.detail){
      for(const d of [-1,1]){
        g.line([d*.097,.248,-.417],[d*.112,.248,-.263],.0037,0x704126);
        g.line([d*.04,.247,-.428],[d*.04,.247,-.246],.0017,pitch);
        g.beam([d*.099,.235,-.411],[d*.099,.307,-.411],.009,0x63391f,.009,8);
        g.beam([d*.113,.235,-.268],[d*.113,.291,-.268],.008,0x63391f,.008,8);
        g.beam([d*.099,.305,-.411],[d*.113,.291,-.268],.0075,0x925829,.0075,8);
      }
      g.line([-.1,.304,-.411],[.10,.304,-.411],.008,timber);
    }
    g.beam([0,-.018,-.399],[0,.262,-.473],.017,timber,.029,g.detail?10:6);
    g.beam([0,-.014,.394],[0,.265,.475],.021,timber,.017,6);
    g.beam([0,.25,.471],[0,.311,.493],.023,brass,.008,5);
    g.line([0,.694,-.038],[0,.277,-.453],.003,rope);
    sailor(g,-.064,.243,-.307,-1);sailor(g,.067,.163,.166,1);
    lantern(g,.094,.297,-.388);
  }
  if(g.detail){
    // A coil is one continuous spiral rising slightly as the line doubles
    // back on itself. The last turn leads up to a cleat.
    const x=freight?.119:-.091,y=freight?.158:.181,z=freight?.06:.093;
    const coil=(t:number):Vec=>[x+(.016+.024*t)*Math.cos(t*Math.PI*6),y+.003*t,z+(.011+.017*t)*Math.sin(t*Math.PI*6)];
    for(let i=0;i<36;i++)g.line(coil(i/36),coil((i+1)/36),.0038,0x9e8059);
    g.line(coil(1),[x+.05,y+.006,z-.048],.0038,0x9e8059);
  }
  g.joint=[0,.113,-.475,5];
  g.beam([0,-.026,-.475],[0,.2,-.475],.012,timber,.009,6);
  g.box(0,.024,-.52,.016,.097,.089,oak);
  g.box(0,.046,-.52,.018,.011,.09,iron);
  g.joint=[0,0,0,0];
  mainsail(g,freight);
}
function dock(g:Craft){
  // Keep the centre of the berth open so a cutter can draw alongside.
  const floor=.116;
  for(let i=0;i<9;i++){
    const z=.092+.052*i;
    g.box(0,.093,z,.912,.046,.05,woods[i%5]);
  }
  for(let i=0;i<9;i++){
    const z=-.422+i*.057;
    g.box(-.35,.093,z,.214,.046,.055,woods[(i+2)%5]);
  }
  for(const x of [-.424,-.26,.398]){
    const row=x>0?[.079,.461]:[-.412,-.089,.079,.461];
    for(const z of row){
      g.beam([x,-.11,z],[x,.164,z],.031,pitch,.029,8);
      g.beam([x,.122,z],[x,.146,z],.035,rope,.035,8,false);
      g.beam([x,.163,z],[x,.17,z],.028,deck,.026,8);
    }
  }
  mooring(g,[-.424,.156,-.412],[-.424,.156,-.089],.026);
  mooring(g,[.398,.156,.079],[.398,.156,.461],.03);
  // A swimming ladder bolted to the open edge of the pier.
  for(const u of [-.37,-.30])g.line([u,.142,-.429],[u,-.059,-.493],.007,timber);
  for(let j=0;j<4;j++)g.line([-.37,.11-.036*j,-.439-.012*j],[-.30,.11-.036*j,-.439-.012*j],.006,deck);
  // Timber frame boathouse with lime render, shuttered windows and a
  // steep slate roof. The gable faces the boats.
  const x=-.183,z=.27;
  g.finish=4;g.box(x,.274,z,.382,.304,.329,0xdcb688);g.finish=0;
  for(const sign of [-1,1]){
    const edge=z+sign*.166;
    g.finish=4;g.tri([x-.19,.424,edge],[x+.19,.424,edge],[x,.622,edge],0xe1c293);g.finish=0;
    g.line([x-.2,.421,edge],[x+.2,.421,edge],.022,timber);
    g.line([x,.421,edge],[x,.615,edge],.018,timber);
    g.line([x-.125,.426,edge],[x,.54,edge],.013,timber);
    g.line([x+.125,.426,edge],[x,.54,edge],.013,timber);
    for(const d of [-1,1])g.box(x+d*.18,.26,edge,.034,.34,.032,timber);
    g.box(x,.244,edge+.003*sign,.242,.258,.021,pitch);
    for(const d of [-1,1]){
      g.box(x+d*.099,.246,edge+.015*sign,.054,.23,.014,0x7e4628);
      g.box(x+d*.095,.243,edge+.029*sign,.009,.216,.014,deck);
    }
    const sx=x+.191*sign;
    for(const p of [-1,1]){
      g.box(sx,.282,z+.072*p,.018,.097,.079,0x422719);
      for(const d of [-1,1])g.box(sx+sign*.013,.284,z+.072*p+d*.021,.014,.079,.023,0xffbd63);
    }
    g.box(sx,.218,z,.031,.015,.32,timber);
    g.box(sx,.394,z,.029,.03,.349,timber);
    // Offset each row of shingles slightly.
    g.finish=2;
    const roof=[0x394552,0x455365,0x647080,0x384351,0x565c6a,0x454956];
    for(let i=0;i<5;i++)for(let j=0;j<8;j++){
      const h=(t:number,v:number):Vec=>[x+sign*.23*t,.65-.254*t,z-.22+.055*v];
      const u=i/5,t=(i+1)/5;
      const p=h(t,j),q=h(t,j+1);p[1]-=.007;q[1]-=.007;
      g.quad(h(u,j),h(u,j+1),q,p,roof[(i*3+j*5+(j*i)%3)%6]);
      const a=h(t,j),b=h(t,j+1);
      g.quad(p,q,b,a,0x242632);
    }
    g.finish=0;
    for(const d of [-1,1])g.beam([x,.65,z+.22*d],[x+sign*.236,.387,z+.22*d],.017,oak,.016,6);
  }
  g.box(x,.368,.079,.254,.034,.04,timber);
  for(const d of [-1,1])lantern(g,x+d*.133,.307,.072);
  g.line([x,.65,.038],[x,.65,.502],.022,0x86502e);
  // A dockside lift, suspended hoist and mooring lines.
  const foot:Vec=[.213,floor,.174],top:Vec=[.213,.493,.174],end:Vec=[.267,.545,-.183];
  g.beam(foot,top,.029,timber,.023,7);
  g.beam([.197,.455,.24],end,.026,oak,.018,6);
  g.line([.213,.213,.174],[.256,.518,-.106],.018,timber);
  g.line([.207,.11,.366],top,.0044,pitch);
  g.line(top,end,.005,pitch);
  g.beam([end[0]-.02,end[1],end[2]],[end[0]+.02,end[1],end[2]],.034,brass,.034,8);
  const cable:Vec=[end[0],.239,end[2]];
  g.line(end,cable,.005,pitch);
  for(const d of [-1,1])g.line(cable,[end[0]+.043*d,.196,end[2]],.004,rope);
  caseOfGoods(g,end[0],.11,end[2],.097);
  cask(g,.109,floor,.332,.053);
  cask(g,.221,floor,.334,.045);
  caseOfGoods(g,.318,floor,.235,.114);
  caseOfGoods(g,-.342,floor,-.058,.109);
  g.beam([-.424,floor,-.32],[-.424,.552,-.32],.018,timber,.009,7);
  standard(g,[-.424,.552,-.32],1.13);
  lantern(g,-.286,.204,-.409);
  for(const k of [-1,1])g.line([-.35+.075*k,.185,-.189],[-.35+.075*k,floor,-.167],.014,timber);
}

// A broken crest either side of the bow. Its motion stays on the
// surface of the river independently of the ship's pitch and roll.
function foam(g:Craft){
  g.joint=[0,0,0,6];
  g.finish=8;
  for(const d of [-1,1]){
    g.cloth=[.007*d,.003,.012];
    const p=(t:number,b:number):Vec=>[d*(.246*Math.sqrt(t)+b*(.018+.016*Math.sin(t*13))),.014+.017*Math.sin(t*3.14)*(1-b),.467-.381*t];
    for(let i=0;i<18;i++){
      const a=i/18,b=(i+.99)/18;
      g.quad(p(a,0),p(b,0),p(b,1),p(a,1),i%3?0xd3f4f0:0x93d0df);
      if(i%3!==1){
        const c=p(b,1),z=c[2],x=c[0]+(.013+.014*Math.sin(i*72))*d;
        g.tri([x,.012,z],[x+.006*d,.016,z-.023],[x-.008*d,.021+.007*Math.cos(i*14),z-.017],0xe4f8ef);
      }
    }
    // Broken strips diverge down the sides. Leave gaps for dark troughs.
    for(let i=0;i<22;i++){
      const start=i/22,end=(i+.47+.39*Math.sin(i*19))/22;
      const wake=(t:number,w:number):Vec=>[
        d*(.212+.159*t+.012*Math.sin(i*3)+w*.021*(1-t)),.011+.006*(1-t),.136-.986*t];
      g.cloth=[d*.011,.004,.021];
      g.clothPanel(wake(start,0),wake(end,0),wake(end,1),wake(start,1),
        i%3?0xc6e5e3:0x7bb7c6,1,1,1,1);
    }
  }
}
function boat(kind:Model,detail:boolean){
  const g=new Craft(detail);
  if(kind==='harbor')dock(g);
  else if(kind==='foam')foam(g);
  else rig(g,kind==='barge');
  return g.geometry();
}

type Fleet={mesh:THREE.InstancedMesh;count:number;front?:THREE.InstancedMesh;voyage:THREE.InstancedBufferAttribute};

// Compile the same vertex deformation for colour, translucent depth and
// sun-shadow passes. Each hull supplies speed, turn, crew effort and load.
const animateDeck=`
  attribute vec4 joint, voyage, sail;
  uniform float tide, breeze;
  uniform vec2 weather;
`;
const deckPose=`
  #include <begin_vertex>
  float way=voyage.x, turn=voyage.y, pull=voyage.z;
  float phase=dot(instanceMatrix[3].xz,vec2(.61,.45));
  if(dot(sail.yzw,sail.yzw)>0.){
    float ripple=phase+position.z*18.+position.y*4.;
    float gust=(.68+.96*weather.x+.28*way)*breeze;
    vec3 flapping=vec3(sin(ripple+tide*5.3),cos(ripple+tide*3.1),sin(ripple*.66+tide*3.5));
    // Turn into the breeze and the free edges lag. The spar and both
    // sheets stay fixed at their attachment points.
    transformed+=sail.yzw*(flapping+vec3(weather.y-turn,0.,way-.21))*gust;
  }
  if(joint.w>5.5){
    // Foam at the bow stays on the stem. The stern trail arcs back
    // towards the old course as the helm comes over.
    float age=max(0.,.14-position.z);
    transformed.x+=.31*turn*age*age;
    transformed.z+=.16*age*(1.-way);
  }else if(joint.w>4.5){
    float steer=-turn*.64;
    vec2 p=position.xz-joint.xz;
    transformed.xz=joint.xz+mat2(cos(steer),sin(steer),-sin(steer),cos(steer))*p;
  }else if(joint.w>3.5){
    if(voyage.w<1.5) transformed=vec3(0.);
  }else if(joint.w>.5){
    vec3 p=position-joint.xyz;
    float lean=smoothstep(-.045,.006,p.y);
    float cycle=tide*3.9+phase+joint.x*12.;
    float reach=joint.w<1.5?.21:joint.w<2.5?.49:.31;
    float angle=(.045+.103*way)*sin(cycle)*breeze-reach*pull;
    float counter=-.39*turn+.094*breeze*sin(.62*cycle);
    p.yz=mat2(cos(angle),sin(angle),-sin(angle),cos(angle))*p.yz;
    p.xy=mat2(cos(counter),sin(counter),-sin(counter),cos(counter))*p.xy;
    transformed=mix(position,joint.xyz+p,lean);
    // Crew and passengers bend the knees as the bow dips.
    transformed.y-=lean*(.004*way*(1.+sin(cycle))+.012*abs(pull));
    if(joint.w>2.5 && abs(voyage.w-1.)>.5) transformed=vec3(0.);
  }
`;
export class Shipyard{
  private fleets=new Map<string,Fleet>();
  private detail=true;
  private weather={value:new THREE.Vector2()};
  private time={value:0};
  private breeze={value:1};
  private matrix=new THREE.Object3D();
  private color=new THREE.Color();
  constructor(private scene:THREE.Scene,private timberAtlas:THREE.Texture,private sight=new SightLines(),private snow?:SnowSurface){}
  begin(timeInSimSeconds:number,reducedMotion:boolean,wind=.25,direction=0,detail=true){
    this.detail=detail;
    this.weather.value.set(wind,direction);
    this.time.value=reducedMotion?0:timeInSimSeconds;
    this.breeze.value=reducedMotion?0:1;
    for(const fleet of this.fleets.values())fleet.count=0;
  }
  private fleet(type:Model,opacity:number,preview:boolean,close:boolean){
    const detail=close&&(type==='barge'||type==='cutter');
    const solid=opacity>=1,key=type+(solid?'-solid':preview?'-preview':'-faded')+(detail?'-close':'');
    let entry=this.fleets.get(key);
    if(entry)return entry;
    const mat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,flatShading:true,side:THREE.DoubleSide,transparent:!solid,depthWrite:solid});
    mat.forceSinglePass=true;
    const flutter:THREE.Material['onBeforeCompile']=shader=>{
      shader.uniforms.tide=this.time;
      shader.uniforms.breeze=this.breeze;
      shader.uniforms.weather=this.weather;
      shader.vertexShader=animateDeck+shader.vertexShader.replace('#include <begin_vertex>',deckPose);
    };
    mat.onBeforeCompile=(shader,renderer)=>{
      flutter(shader,renderer);
      shader.uniforms.heraldry={value:house};
      shader.uniforms.timberAtlas={value:this.timberAtlas};
      // The same cached shader serves vessels and wharves. Use a uniform
      // to keep snow off moving hulls and animated foam.
      if(this.snow){
        this.snow.bind(shader);
        shader.uniforms.isDock={value:type==='harbor'};
        const varying='varying vec4 pier;\n';
        shader.vertexShader=varying+shader.vertexShader.replace('#include <project_vertex>',`
          #include <project_vertex>
          pier=vec4(position.xz+instanceMatrix[3].xz,
            abs(normal.y)*smoothstep(.08,.116,position.y),min(1.,instanceColor.b));
        `);
        shader.fragmentShader=varying+'uniform bool isDock;\n'+shader.fragmentShader;
      }
      // Project the existing model atlas in local space. Uprights and
      // strakes follow the grain instead of sliding as the hull turns.
      shader.fragmentShader='varying vec3 grain;uniform sampler2D timberAtlas;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 cell=grain.z<.5?vec2(0.,.5):grain.z<1.5?vec2(.5):vec2(0.);
        vec2 st=cell+vec2(.016)+.468*abs(fract(.5*grain.xy)*2.-1.);
        float detail=dot(texture2D(timberAtlas,st).rgb,vec3(.27,.61,.12));
        float value=grain.z<1.5?.22+4.92*detail:grain.z<2.5?.63+1.38*detail:.30+2.42*detail;
        vec3 tint=diffuseColor.rgb;
        if(abs(grain.z-4.)<.25)totalEmissiveRadiance+=vec3(1.,.48,.09)*smoothstep(1.,1.56,tint.r);
        // The timber sheet doubles as mottled oxide and worn sailcloth.
        // Preserve skin values without glazing faces or lighting iron at night.
        if(grain.z>4.5)value=grain.z<5.5?.58+1.62*detail:.96;
        if(grain.z>6.5)diffuseColor.a*=.08+.91*smoothstep(.045,.24,detail);
        diffuseColor.rgb=mix(vec3(dot(tint,vec3(.27,.61,.12))),tint,.82)*value;
        ${this.snow?`
          if(isDock && snowPack>0. && grain.z<1.5){
            vec3 layer=texture2D(powderMap,pier.xy*1.54).rgb;
            // The slate roof keeps a deep cap, exposed boards get slush.
            float depth=snowPack*(grain.z>.5?.70:.38);
            float cap=smoothstep(.09,.49,depth+.44*(layer.r-.5)+.17*(detail-.3));
            cap*=smoothstep(.22,.65,pier.z)*smoothstep(0.,.13,snowPack);
            diffuseColor.rgb=mix(diffuseColor.rgb,snowLight(layer,.12*(detail-.43))*pier.w,cap);
          }`:''}
      `).replace('#include <opaque_fragment>',`
        #if NUM_DIR_LIGHTS > 0
          if(abs(grain.z-5.)<.25){
            vec3 halfDir=normalize(directionalLights[0].direction+normalize(vViewPosition));
            float gleam=pow(max(0.,dot(normal,halfDir)),22.);
            outgoingLight+=reflectedLight.directDiffuse*gleam*1.35;
          }
        #endif
        #include <opaque_fragment>
      `);

      shader.vertexShader='uniform vec3 heraldry[4]; attribute float finish; varying vec3 grain;\n'+shader.vertexShader
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          vec3 n=abs(normal);
          vec3 p=position;
          vec2 board=n.y>.74?p.zx:n.x>n.z?p.yz:p.yx;
          vec2 wall=n.x>n.z?p.zy:p.xy;
          if(finish<1.5)grain=vec3((finish<.5?board:wall)*vec2(2.4,1.29),0.);
          else if(finish<2.5)grain=vec3(vec2(p.z*1.96,-p.y*1.45),1.);
          else if(finish<3.5)grain=vec3((p.xy+vec2(.61,.15)*p.z)*1.96,2.);
          else if(finish>7.5)grain=vec3(2.64*p.xz+vec2(0.,tide*.46),7.);
          else grain=vec3(wall*(finish>5.5?5.25:1.48),finish-1.);
        `).replace('#include <color_vertex>',`
          vec3 tint=mix(vec3(1.),heraldry[int(instanceColor.r)],sail.x);
          vColor=vec4(color.rgb*tint*instanceColor.b,instanceColor.g);
        `);
    };
    const geo=boat(type,detail);
    const voyage=new THREE.InstancedBufferAttribute(new Float32Array(32*4),4);
    voyage.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('voyage',voyage);
    const mesh=new THREE.InstancedMesh(geo,mat,32);
    mesh.name='yard-'+key;mesh.castShadow=solid||(type==='harbor'&&!preview);mesh.receiveShadow=true;
    mesh.frustumCulled=false;
    this.scene.add(mesh);
    if(mesh.castShadow){
      mesh.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide});
      mesh.customDepthMaterial.onBeforeCompile=flutter;
    }
    entry={mesh,count:0,voyage};
    // Treat a translucent dock as a single layer. Otherwise overlapping
    // walls, beams and roof could still hide a boat behind the building.
    if(!solid&&type!=='foam'){
      const cover=new CoverPass(mat,preview?new SightLines():this.sight,true);
      const front=cover.front(mesh);
      front.name='depth-'+mesh.name;
      (front.material as THREE.Material).onBeforeCompile=flutter;
      mat.depthFunc=THREE.LessEqualDepth;
      this.scene.add(front);entry.front=front;
    }
    this.fleets.set(key,entry);
    return entry;
  }
  place(type:Type,x:number,z:number,heading:number,owner:number,id:number,progress=1,opacity=1,moving=false,brightness=1,pose?:Passage,close=this.detail){
    this.add(type,x,z,heading,owner,id,progress,opacity,brightness,pose,1,close);
    const foam=pose?Math.max(pose.way,pose.spray):moving?1:0;
    if(foam>.035&&type!=='harbor')this.add('foam',x,z,heading,owner,id,1,
      Math.min(.9,foam*(.68+.22*this.weather.value.x))*opacity,brightness,pose,type==='barge'?1.19:1);
  }
  private add(type:Model,x:number,z:number,heading:number,owner:number,id:number,progress:number,opacity:number,brightness:number,pose?:Passage,width=1,close=this.detail){
    const f=this.fleet(type,opacity,id===0,close),i=f.count++;
    if(i>=f.mesh.instanceMatrix.count){
      const old=f.mesh;
      const mesh=new THREE.InstancedMesh(old.geometry,old.material,old.instanceMatrix.count*2);
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      mesh.customDepthMaterial=old.customDepthMaterial;
      const larger=new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*4),4);
      larger.setUsage(THREE.DynamicDrawUsage);
      larger.array.set(f.voyage.array);
      f.voyage=larger;mesh.geometry.setAttribute('voyage',larger);
      mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*3),3);
      if(old.instanceColor)mesh.instanceColor.array.set(old.instanceColor.array);
      mesh.name=old.name;mesh.renderOrder=old.renderOrder;mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.castShadow=old.castShadow;
      this.scene.remove(old);old.dispose();f.mesh=mesh;this.scene.add(mesh);
    }
    const hull=type==='cutter'||type==='barge';
    const phase=this.time.value*1.94+id*3.27;
    const roll=hull?this.breeze.value:0;
    const motion=hull?pose:undefined;
    f.voyage.setXYZW(i,pose?.way??0,pose?.helm??0,pose?.work??0,pose?.load??0);
    const o=this.matrix;
    o.position.set(x,sea+(motion?.lift??.006*roll*Math.sin(phase)),z);
    o.rotation.set(motion?.pitch??.018*roll*Math.cos(phase),heading,motion?.roll??.042*roll*Math.sin(phase*.7),'YXZ');
    const scale=hull||type==='foam'?.77:1;
    o.scale.set(width,.18+.82*progress,1).multiplyScalar(scale);o.updateMatrix();
    f.mesh.setMatrixAt(i,o.matrix);
    // Use the three instance channels as house index, continuous opacity
    // and visibility. All faded docks share one batch as the camera turns.
    this.color.setRGB(house[owner]?owner:0,opacity,brightness);
    f.mesh.setColorAt(i,this.color);
  }
  end(){
    for(const f of this.fleets.values()){
      f.mesh.count=f.count;f.mesh.visible=f.count>0;
      if(f.front){
        f.front.visible=f.mesh.visible;f.front.count=f.count;
        f.front.instanceMatrix=f.mesh.instanceMatrix;f.front.instanceColor=f.mesh.instanceColor;
      }
      if(!f.count)continue;
      f.voyage.needsUpdate=true;
      f.mesh.instanceMatrix.needsUpdate=true;
      if(f.mesh.instanceColor)f.mesh.instanceColor.needsUpdate=true;
    }
  }
  clear(){for(const f of this.fleets.values())f.count=0;this.end()}
  dispose(){
    for(const f of this.fleets.values()){
      for(const mesh of [f.mesh,f.front]){
        if(!mesh)continue;
        this.scene.remove(mesh);
        mesh.customDepthMaterial?.dispose();
        (mesh.material as THREE.Material).dispose();mesh.dispose();
      }
      f.mesh.geometry.dispose();
    }
    this.fleets.clear();
  }
}
