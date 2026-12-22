import * as T from 'three';
import { uniforms, type Livery } from './marshal-motion';
import type { Weapon } from '../sim/armory';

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
  // Flat ground facets, with independent normals along the cutting edge.
  function facet(a:Point,b:Point,c:Point,d:Point,tint:number){
    const i=vertex(a,tint);vertex(b,tint);vertex(c,tint);vertex(d,tint);
    faces.push(i,i+1,i+2,i,i+2,i+3);
  }
  function triangle(a:Point,b:Point,c:Point,tint:number){
    faces.push(vertex(a,tint),vertex(b,tint),vertex(c,tint));
  }
  return {mould,rod,stud,facet,triangle,finish,blue,enamel};
}

export function gauntlet(){
  const {mould,rod,stud,finish}=metalwork();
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
  // Scalloped metacarpal plates overlap the leather heel of the glove.
  for(let j=0;j<3;j++){
    const x=44+j*3;
    const z=4+j*9;
    mould([x,-33,z],[0,1,0],[[0,6,iron],[8,10,plate],[38,10,plate],[51,10,silver],[56,8,iron]],8);
    stud(x+4,-19,z+7,2.2);
  }
  // The leather heel of the glove fills the joint at full extension.
  mould([25,-5,10],[.15,-.1,1],[[0,32,seam],[15,35,leather],[29,31,leather],[38,25,seam]],16);
  // As the fingers let go, the tips uncurl further than the knuckles.
  return flexure(finish(),(x,y,z)=>{
    const amount=Math.min(1,Math.max(0,(23-x)/47));
    const f=amount*amount;
    return [-12*f,-f*(26-y)*.13,-38*f];
  });
}

export function vambrace(){
  const {mould,rod,stud,finish}=metalwork();
  // Tapering steel vambrace and articulated cuffs.
  const arm:Point=[0,0,1];
  mould([0,0,0],arm,[
    [0,27,seam],[41,33,leather],[47,36,iron],[59,40,plate],[65,40,silver],
    [67,42,bronze],[71,43,gilt],[75,43,gold],[77,42,iron],[175,56,plate],
    [220,59,iron],[222,61,gold],[226,62,gilt],[235,62,bronze],[237,60,leather],
    [243,61,seam],[262,72,wool],[268,72,wool],[275,62,fold],[294,74,wool],
    [316,78,wool],[324,68,fold],[329,70,wool],[346,76,fold],[365,81,wool],
    // Continue behind the shoulder on wide screens. At a fully extended
    // spear thrust the cuff can be more than 900 units away from the eye.
    [394,82,wool],[406,73,fold],[420,77,wool],[445,80,fold],[900,85,wool],[2800,90,wool],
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

export function shield(id:Livery='rowan'){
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

// Coordinates are millimetres in the hand frame. The same designs are
// scaled down onto the officer's skeleton in the tactical view.
export function armament(kind:Weapon,id:Livery,rank:number,small=false){
  const {mould,rod,stud,facet,finish,blue,enamel}=metalwork(id);
  const trim=rank>=2?gilt:gold, band=rank>=3?gold:bronze;
  const up:Point=[0,1,0],root:Point=[0,0,0];
  const bow=kind==='bow',stock=kind==='crossbow',sword=kind==='sword';
  if(!stock){
    mould(root,up,[[-116,10,bronze],[-110,22,trim],[-104,23,band],[-92,15,seam],
      [54,16,leather],[58,19,bronze],[61,22,trim],[66,22,gold],[69,16,bronze]],small?10:24);
    if(!small)for(let i=-8;i<5;i++){
      const y=i*11;
      mould([0,y,0],[-.15,1,0],[[0,15,seam],[2,16,leather],[9,16,wood],[11,14,seam]]);
    }
  }
  if(sword||kind==='spear'){
    const base=sword?97:725;
    if(sword){
      // Quillons sweep towards the edge and flare into chisel terminals.
      mould([0,-120,0],up,[[-17,9,band],[-11,23,trim],[2,25,bronze],[13,14,gold]]);
      for(const side of [-1,1]){
        mould([0,81,0],[side,.13,0],[[0,21,iron],[24,16,plate],[65,8,silver],[96,10,plate],
          [99,12,trim],[102,11,bronze],[107,13,gold],[116,10,trim],[120,3,bronze]]);
        rod([side*23,81,13],[side*95,93,9],2,trim,1.4);
      }
      stud(0,83,13,25,trim);stud(0,83,25,17,enamel);stud(0,83,36,7,trim);
    }else{
      mould(root,up,[[-448,7,plate],[-398,21,iron],[-382,20,trim],[-369,16,wood],[601,15,wood],
        [612,18,gold],[618,19,bronze],[626,19,trim],[632,16,blue],[697,14,enamel],
        [701,20,iron],[715,21,trim],[721,18,plate],[739,11,iron]]);
      for(const y of [78,85,285,500,511,582,589,647,680]){
        mould([0,y,0],up,[[-2,17,bronze],[0,18,trim],[3,17,band]],12);
      }
      if(!small)for(let i=0;i<7;i++){
        const a=i*turn/7;
        rod([15*Math.cos(a),92,15*Math.sin(a)],[15*Math.cos(a),580,15*Math.sin(a)],.9,i%2?leather:seam,.75,5);
      }
      for(const sign of [-1,1])rod([0,712,0],[sign*57,723,0],10,plate,3);
    }
    // Raised spine, shadowed fuller and bright narrow bevel. Each segment
    // continues the taper; the outside edge goes almost to zero thickness.
    const blade=sword?[[0,28],[48,28],[311,22],[428,17],[500,1]]:[[0,14],[28,42],[60,47],[120,34],[226,1]];
    for(let i=1;i<blade.length;i++){
      for(const side of [-1,1]){
        const p=(j:number,u:number,z:number):Point=>[u*blade[j][1]*side,base+blade[j][0],z*(j===blade.length-1?.04:1)*side];
        for(const [a,b,c,h,t] of [[-1,.1,-.87,2,silver],[-.87,2,-.30,5,plate],[-.30,5,-.23,4,iron],
          [-.23,4,.23,4,sword?0x53616e:plate],[.23,4,.30,5,silver],[.30,5,.87,2,plate],[.87,2,1,.1,silver]]){
          facet(p(i-1,a,b),p(i-1,c,h),p(i,c,h),p(i,a,b),t);
        }
      }
    }
    if(!small){
      for(let j=0;j<1+rank;j++){
        const y=base+24+26*j;
        for(const side of [-1,1]){
          rod([0,y-9,5],[side*4,y,5],1.1,trim);
          rod([side*4,y,5],[0,y+9,5],1.1,trim);
        }
      }
    }
  }else if(kind==='axe'){
    mould(root,up,[[-195,8,iron],[-184,21,gold],[-177,21,bronze],[-170,16,wood],
      [228,14,wood],[259,15,leather],[302,17,blue],[306,19,gold],[312,20,iron],
      [408,22,iron],[416,24,gold],[423,21,trim],[429,16,bronze]]);
    for(const y of [92,98,232,254,272,292,317,400]){
      mould([0,y,0],up,[[-3,16,bronze],[0,19,trim],[3,17,band]],12);
    }
    mould([0,365,0],[1,0,0],[[0,37,iron],[30,26,plate],[58,17,iron],[63,18,trim],[110,1,silver]]);
    // Bearded axe cheek. The rolled edge has a convex sweep in two axes.
    const outline=[[-14,324,-132,245],[-44,328,-148,277],[-49,345,-158,334],
      [-53,374,-158,383],[-56,388,-148,424],[-15,407,-136,462]];
    for(let i=1;i<outline.length;i++){
      for(const sign of [-1,1]){
        const p=(j:number,u:number,v:number):Point=>{
          const [x,y,a,b]=outline[j];
          return [x+(a-x)*u,y+(b-y)*u,v*sign];
        };
        for(const [a,b,c,h,t] of [[0,17,.34,12,iron],[.34,12,.39,11,trim],[.39,11,.79,8,plate],[.79,8,.82,7,iron],[.82,7,1,.1,silver]]){
          const l=sign>0?i:i-1,r=sign>0?i-1:i;
          facet(p(l,a,b),p(l,c,h),p(r,c,h),p(r,a,b),t);
        }
      }
    }
    stud(-14,365,24,24,trim);stud(-14,365,38,16,blue);stud(-14,365,49,6,gilt);
    if(!small)for(let j=0;j<rank+1;j++)stud(-99,330+j*20,10,4,gold);
  }else{
    if(stock){
      // Walnut tiller with paired steel runners, stirrup, sear and sight.
      mould(root,up,[[-95,14,bronze],[-87,19,trim],[-80,16,seam],[41,17,wood],[59,20,iron]]);
      mould([0,45,0],[0,0,1],[[-310,18,iron],[-279,23,plate],[-274,23,trim],[-270,22,leather],
        [-210,23,wood],[-64,24,wood],[-59,25,gold],[-52,25,iron],[66,25,wood],[75,27,trim],[86,24,wood],
        [97,25,wood],[191,21,wood],[200,24,bronze],[204,24,trim],[208,22,leather],[210,20,seam]]);
      stud(0,45,210,15,iron);stud(0,45,219,9,enamel);stud(0,45,225,4,gold);
      for(const sign of [-1,1]){
        const x=sign*12;
        rod([x,65,84],[x,61,193],2,gold,1);
        rod([x*1.94,46,84],[x*1.72,46,193],1.8,bronze,1);
        for(let k=0;k<3;k++)stud(14*sign,34+k*11,210,1.8,gold);
        rod([0,71,102],[x,65,122],2,trim,1);
        rod([x,65,122],[0,69,144],1,trim,2);
        rod([0,69,144],[x,63,158],2,gold,1);
        rod([x,63,158],[0,66,173],1,gold,2);
        rod([x,67,-287],[x,67,60],5,plate);
        rod([x,71,-287],[x,71,60],1.5,silver);
        rod([x,70,51],[x,87,53],4,iron,3);
        rod([x,83,52],[x,87,53],3,trim);
        rod([sign*15,48,-286],[sign*43,46,-362],5,iron);
        rod([sign*43,46,-362],[sign*41,47,-372],6,trim);
        rod([sign*23,54,-241],[sign*23,54,-57],2,trim);
      }
      rod([-41,47,-372],[41,47,-372],5,plate);
      rod([0,68,-278],[0,87,-278],3,trim,1);
      rod([0,0,-12],[0,29,-45],6,bronze);
      rod([0,29,-45],[0,32,-118],5,iron);
    }
    const limb=(sign:number,y:number,z:number):Point=>bow?[0,y*sign,z]:[y*sign*.77,60,-265+z*.66];
    for(const sign of [-1,1]){
      const profile=[[0,0,14],[82,0,16],[142,3,14],[199,9,13],[253,26,12],[321,54,10],
        [365,84,9],[404,120,7],[432,130,6],[451,124,6],[468,110,4]];
      for(let i=1;i<profile.length;i++){
        const [a,b,r]=profile[i-1],[y,z,t]=profile[i];
        const start=limb(sign,a,b),end=limb(sign,y,z);
        rod(start,end,r,stock?iron:wood,t,12);
        if(!small)for(const side of [-1,1]){
          const u=limb(sign,a,b+r*.86),v=limb(sign,y,z+t*.86);
          u[bow?0:1]+=r*.45*side;v[bow?0:1]+=t*.45*side;
          rod(u,v,1.7,side===1?trim:bronze,1.15,5);
        }
        if(i===2||i===6||i===10||i===3){
          const e=limb(sign,y-8,z-(z-b)*8/(y-a));
          rod(e,end,t+2,i===6?blue:trim,t+1.7,12);
        }
      }
      if(!small)for(let j=0;j<rank;j++){
        const y=163+j*11,z=3+(y-142)*6/57;
        rod(limb(sign,y,z),limb(sign,y+4,z+.42),15,trim,15,12);
      }
    }
  }
  const geo=finish();
  if(!small && (stock||bow))return flexure(geo,(x,y)=>{
    const length=stock?x:y;
    const bend=Math.max(0,(Math.abs(length)/(stock?360:468)-.16)/.84)**2;
    return stock?[-Math.sign(x)*32*bend,0,71*bend]:[0,-Math.sign(y)*38*bend,115*bend];
  });
  return geo;
}

// Built in the flight frame. The nock is at the origin and -Z points forward.
export function shaft(bolt:boolean){
  const {mould,rod,facet,triangle,finish}=metalwork();
  const length=bolt?361:493;
  mould([0,0,0],[0,0,-1],[[0,3,gold],[7,5,seam],[12,4,wood],[length-60,4,wood],[length-56,5,bronze],
    [length-52,5,gilt],[length-49,4,iron],[length-42,6,plate],[length-36,8,silver],[length,0.2,iron]],12);
  // Bevel the two wings of the longbow point. The central ridge stays
  // dark against the sky while the honed edge catches light over grass.
  if(!bolt){
    for(const side of [-1,1]){
      for(const face of [-1,1]){
        const tip:Point=[0,0,-length],ridge:Point=[0,face*7,-length+41];
        const heel:Point=[side*15,0,-length+46],bevel:Point=[side*11,face*2,-length+42];
        const outside=side*face>0;
        triangle(tip,outside?ridge:bevel,outside?bevel:ridge,face>0?plate:iron);
        triangle(tip,outside?bevel:heel,outside?heel:bevel,silver);
        facet([0,0,-length+41],outside?heel:ridge,bevel,outside?ridge:heel,plate);
      }
    }
  }
  for(let i=0;i<3;i++){
    const a=turn*i/3;
    const p=(r:number,z:number):Point=>[r*Math.cos(a),r*Math.sin(a),-z];
    const A=p(3,15),B=p(14,23),C=p(10,67),D=p(3,86);
    facet(A,B,C,D,i?0xd3cab2:0xb04728);facet(D,C,B,A,i?0xbeb498:0x833d25);
    rod(B,C,.95,gold);
  }
  return finish();
}

// Store a rest position and precomputed per-vertex displacement only for
// moving parts. The two string halves share the same anchors as the limbs.
type Flexion={rest:Float32Array;delta:Float32Array;last:number};
const joints=new WeakMap<T.BufferGeometry,Flexion>();
function flexure(geo:T.BufferGeometry,offset:(x:number,y:number,z:number)=>Point){
  const position=geo.getAttribute('position');
  const rest=new Float32Array(position.array),delta=new Float32Array(rest.length);
  for(let i=0;i<rest.length;i+=3)delta.set(offset(rest[i],rest[i+1],rest[i+2]),i);
  joints.set(geo,{rest,delta,last:0});
  if(position instanceof T.BufferAttribute)position.setUsage(T.DynamicDrawUsage);
  return geo;
}
export function flex(geo:T.BufferGeometry,amount:number){
  const joint=joints.get(geo);
  if(!joint||joint.last===amount)return;
  const {rest,delta}=joint,position=geo.getAttribute('position');
  for(let i=0;i<rest.length;i++)position.array[i]=rest[i]+amount*delta[i];
  position.needsUpdate=true;
  joint.last=amount;
}
// A right-handed archer rests the shaft against the left of the stave.
export const arrowRestX=-19;
export function tendon(bolt:boolean){
  const {rod,finish}=metalwork();
  for(const sign of [-1,1]){
    const tip:Point=bolt?[sign*360,60,-192]:[0,sign*468,110];
    const nock:Point=bolt?[0,77,-192]:[arrowRestX,55,110];
    rod(tip,nock,1.7,0xb89b69,2.3,8);
  }
  return flexure(finish(),(x,y)=>bolt
    ?Math.abs(x)>100?[-Math.sign(x)*32,0,71]:[0,0,246]
    :Math.abs(y)>100?[0,-Math.sign(y)*38,115]:[0,0,296]);
}

// Separate from the stock so the winding drum and its handle can rotate
// with the cocking stroke. The painted insets match each officer's livery.
export function windlass(id:Livery){
  const {mould,stud,rod,finish,enamel}=metalwork(id);
  mould([0,0,0],[1,0,0],[[-49,6,gilt],[-46,11,bronze],[-42,12,gold],[-39,16,iron],
    [-36,17,gilt],[-34,16,bronze],[-32,11,enamel],[-25,10,enamel],[-22,12,gold],
    [22,12,iron],[24,15,gold],[27,15,bronze],[29,10,plate],[34,8,iron],[36,4,bronze]]);
  for(let i=0;i<12;i++){
    const a=turn*i/12;
    rod([-36,15*Math.cos(a),15*Math.sin(a)],[-32,16*Math.cos(a),16*Math.sin(a)],2,plate,2,5);
  }
  rod([-46,0,0],[-48,-34,0],6,bronze,5);
  rod([-46,0,4],[-48,-34,4],2,gold,1);
  mould([-48,-34,0],[-1,0,0],[[-5,6,iron],[3,8,gold],[5,6,leather],[40,6,leather],[43,8,gold],[47,6,bronze]]);
  stud(-48,-34,5,3,gilt);
  return finish();
}
