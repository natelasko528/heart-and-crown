import * as THREE from 'three';
import { CoverPass, SightLines } from './cover';

type Type='harbor'|'cutter'|'barge';
type Model=Type|'foam';
type Vec=[number,number,number];
const sea=-.067;

// A single indexed hull per class. All colored planks, cargo, sails and
// rigging are assembled in local space, +Z forward and Y=0 at the water.
class Craft {
  private vertices:number[]=[];
  private colors:number[]=[];
  private movement:number[]=[];
  private surfaces:number[]=[];
  private triangles:number[]=[];
  private palette=new Map<number,THREE.Color>();
  dye=0; cloth:Vec=[0,0,0];
  finish=0; // planks, uprights, slate, cloth, iron and stone
  private vertex(p:Vec,hex:number,w=1){
    let c=this.palette.get(hex);
    if(!c){c=new THREE.Color(hex);this.palette.set(hex,c)}
    const gain=Math.min(1.04,.51+Math.max(0,p[1])*4.9);
    this.vertices.push(...p);
    this.colors.push(c.r*gain,c.g*gain,c.b*gain);
    this.surfaces.push(this.finish);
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
    for(let i=0;i<n;i++){
      const l=point(a,r,i),m=point(a,r,i+1),p=point(b,rb,i+1),q=point(b,rb,i);
      this.quad(l,m,p,q,color);
      if(caps){
        this.tri(a,m,l,color);this.tri(b,q,p,color);
      }
    }
    this.finish=saved;
  }
  line(a:Vec,b:Vec,r:number,c:number){
    this.beam(a,b,r,c,r,4,false);
  }
  geometry(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(this.vertices,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(this.colors,3));
    g.setAttribute('sail',new THREE.Float32BufferAttribute(this.movement,4));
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

function hull(g:Craft,freight:boolean){
  const n=10,rows=5;
  const point=(k:number,j:number,side:number,offset=0):Vec=>{
    const f=k/n,t=f*2-1,h=j/rows;
    const beam=freight?.211*(1-.35*t**6):.188*(1-(t<0?.57:.94)*t*t);
    const rise=(freight?.025:.079)*t**4+(f>.7&&!freight?.013:0);
    return [side*(beam*(.7+.30*Math.sin(h*2))+offset),-.032+h*(.18+rise),t*(.43+h*.034)];
  };
  for(let k=0;k<n;k++){
    for(const s of [-1,1]){
      for(let j=0;j<rows;j++){
        const a=point(k,j,s),b=point(k+1,j,s);
        const c=point(k+1,j+1,s,.004),d=point(k,j+1,s,.004);
        // The lap on each strake leaves a fine lip beneath the next.
        g.quad(a,b,c,d,j===0?pitch:woods[(j+Math.floor(k/5))%woods.length]);
        g.line(c,d,j===4?.009:.0025,j===4?deck:j===3?brass:pitch);
      }
    }
    g.quad(point(k,rows,-1),point(k+1,rows,-1),point(k+1,rows,1),point(k,rows,1),k%3===1?oak:deck);
    g.line(point(k,rows,-1),point(k,rows,1),.002,pitch);
  }
  for(const k of [0,n]){
    for(let j=0;j<rows;j++)g.quad(point(k,j,-1),point(k,j,1),point(k,j+1,1),point(k,j+1,-1),woods[j]);
    g.beam(point(k,rows,-1),point(k,rows,1),.01,brass);
  }
}

function standard(g:Craft,p:Vec,size:number){
  const [x,y,z]=p;
  g.beam([x,y-.007,z],[x,y+.015,z],.013,brass,.005);
  const top=(t:number,low:boolean):Vec=>[x+t*.075*size,y-(low?.09-.053*t:0)*size-.015*t,z-t*.235*size];
  for(let i=0;i<8;i++){
    const t=i/8;
    g.finish=3;g.dye=i<6?1:0;
    g.cloth=[.028*size,.009*size,.006*size];
    g.clothPanel(top(t,false),top(t+.125,false),top(t+.125,true),top(t,true),i<6?0xc7d0df:brass,t,t+.125,t+.125,t);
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
function sailor(g:Craft,x:number,y:number,z:number,hand:number){
  const p=(h:number,u=0,v=0):Vec=>[x+u,y+h,z+v];
  for(const d of [-1,1]){
    g.beam(p(.005,d*.014,d*.007),p(.066,d*.009,0),.009,pitch,.013,5,false);
    g.line(p(.005,d*.014,d*.007),p(.005,d*.014,d*.007+.015),.009,iron);
  }
  g.dye=1;g.finish=3;
  g.beam(p(.042),p(.108,0,.005),.024,0xacb8c0,.022,7);
  for(const d of [-1,1]){
    const elbow=p(.077,d*.031,.019);
    g.line(p(.099,d*.02,.006),elbow,.011,0xacb8c0);
    g.dye=0;
    g.line(elbow,p(.087,d*.014,.041),.008,canvas);
    g.line(p(.087,d*.014,.04),p(.091,d*.011,.049),.007,0xc18a5b);
    g.dye=1;
  }
  g.dye=0;g.finish=0;
  g.beam(p(.058),p(.066),.025,0x55311c,.025,7,false);
  g.beam(p(.106,0,.005),p(.126,0,.009),.012,0xc48a57,.017,7);
  g.beam(p(.126,0,.009),p(.137,0,.009),.017,0xbe845c,.015,7,false);
  g.beam(p(.13,0,.006),p(.14,0,.006),.021,0x392620,.018,7);
  g.beam(p(.139,0,.006),p(.15,-hand*.007,.006),.017,timber,.007,6);
  g.line(p(.059,.013*hand,.046),p(.115,-.014*hand,.045),.0034,deck);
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
    const x=(u-.5)*width*(.83+.17*v);
    return [x, top-(freight?.205:.355)*v+.028*x-.017*v*Math.sin(u*Math.PI),
      z+x*(freight?.23:.51)+.02+.089*billow+.033*v*Math.sin(u*Math.PI)];
  };
  g.beam([0,.14,z],[0,mast,z],.023,timber,.012,8);
  g.beam([0,.16,z],[0,.219,z],.036,iron,.03,7);
  g.beam([0,top-.043,z],[0,top+.043,z],.023,rope,.019,6);
  const l=p(-.063,0),r=p(1.063,0);
  g.beam(l,r,.014,timber,.013,7);
  g.line([0,mast-.013,z],l,.0028,rope);
  g.line([0,mast-.013,z],r,.0028,rope);
  standard(g,[0,mast,z],freight?.75:1);
  for(const side of [0,1]){
    const sign=side*2-1;
    g.line([0,mast-.017,z],[sign*.137,.174,z-.11],.004,pitch);
    g.line(p(side,1),[sign*.137,.175,z-.19],.0039,rope);
  }
  const nx=12,ny=8;
  const weigh=(u:number,v:number)=>Math.sin(u*Math.PI)*v;
  g.finish=3;g.cloth=[.004,.007,.017];
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
    const u=i/nx,t=(i+1)/nx,v=j/ny,w=(j+1)/ny;
    const color=freight?i%4<2: i===0||i===nx-1||j===ny-1;
    g.dye=color?1:0;
    const pigment=color?0xc0c6c8:i%2?canvas:0xe0cb9d;
    g.clothPanel(p(u,v),p(t,v),p(t,w),p(u,w),pigment,weigh(u,v),weigh(t,v),weigh(t,w),weigh(u,w));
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
    for(let i=0;i<7;i++){
      const u=i/7,t=u+1/7;
      g.quad(jib(u,0),jib(t,0),jib(t,1),jib(u,1),i%2?0xc5ae86:canvas);
    }
  }
  g.finish=0;
}
function rig(g:Craft,freight:boolean){
  hull(g,freight);
  for(const s of [-1,1]){
    const width=freight?.208:.18;
    for(const f of [-1,1]){
      const end=freight?.169:f>0?.068:.098;
      g.beam([s*end,.139,.355*f],[s*end,.221,.355*f],.015,timber);
    }
    for(let i=-2;i<=2;i++){
      const z=i*.088;
      const x=s*(width-(freight?0:z*z*.75));
      if(!freight){
        // Painted side shields with brass bosses and iron rims.
        const p=(d:number):Vec=>[x+s*d,.124,z];
        g.beam(p(.002),p(.017),.044,iron,.044,10);
        g.dye=i%2?0:1;
        g.beam(p(.017),p(.022),.039,i%2?canvas:0xe2e8f4,.037,10);
        g.dye=0;
        g.beam(p(.022),p(.033),.013,brass,.006,6);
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
  }else{
    for(let k=0;k<4;k++)g.box(0,.168,.182-.105*k,.27,.021,.045,oak);
    g.box(0,.214,-.339,.225,.044,.183,timber);
    g.box(0,.235,-.339,.241,.018,.194,deck);
    g.beam([0,-.018,-.399],[0,.262,-.473],.017,timber,.029,5);
    g.beam([0,-.014,.394],[0,.265,.475],.021,timber,.017,6);
    g.beam([0,.25,.471],[0,.311,.493],.023,brass,.008,5);
    g.line([0,.694,-.038],[0,.277,-.453],.003,rope);
    sailor(g,-.064,.243,-.307,-1);sailor(g,.067,.163,.166,1);
    lantern(g,.094,.297,-.388);
  }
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
  g.finish=3;
  for(const d of [-1,1]){
    g.cloth=[.01*d,.008,.018];
    const p=(t:number,b:number):Vec=>[d*(.246*Math.sqrt(t)+b*(.018+.016*Math.sin(t*13))),.014+.017*Math.sin(t*3.14)*(1-b),.467-.381*t];
    for(let i=0;i<12;i++){
      const a=i/12,b=(i+.99)/12;
      g.quad(p(a,0),p(b,0),p(b,1),p(a,1),i%3?0xd3f4f0:0x93d0df);
      if(i%3!==1){
        const c=p(b,1),z=c[2],x=c[0]+(.013+.014*Math.sin(i*72))*d;
        g.tri([x,.012,z],[x+.006*d,.016,z-.023],[x-.008*d,.021+.007*Math.cos(i*14),z-.017],0xe4f8ef);
      }
    }
  }
}
function boat(kind:Model){
  const g=new Craft();
  if(kind==='harbor')dock(g);
  else if(kind==='foam')foam(g);
  else rig(g,kind==='barge');
  return g.geometry();
}

type Fleet={mesh:THREE.InstancedMesh;count:number;front?:THREE.InstancedMesh};
export class Shipyard{
  private fleets=new Map<string,Fleet>();
  private shapes=new Map<Model,THREE.BufferGeometry>();
  private time={value:0};
  private breeze={value:1};
  private matrix=new THREE.Object3D();
  private color=new THREE.Color();
  constructor(private scene:THREE.Scene,private timberAtlas:THREE.Texture,private sight=new SightLines()){}
  begin(timeInSimSeconds:number,reducedMotion:boolean){
    this.time.value=reducedMotion?0:timeInSimSeconds;
    this.breeze.value=reducedMotion?0:1;
    for(const fleet of this.fleets.values())fleet.count=0;
  }
  private fleet(type:Model,opacity:number,preview:boolean){
    const solid=opacity>=1,key=type+(solid?'-solid':preview?'-preview':'-faded');
    let entry=this.fleets.get(key);
    if(entry)return entry;
    const mat=new THREE.MeshLambertMaterial({color:0xffffff,vertexColors:true,flatShading:true,side:THREE.DoubleSide,transparent:!solid,depthWrite:solid});
    mat.forceSinglePass=true;
    const flutter:THREE.Material['onBeforeCompile']=shader=>{
      shader.uniforms.tide=this.time;
      shader.uniforms.breeze=this.breeze;
      shader.vertexShader='uniform float tide; uniform float breeze; attribute vec4 sail;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
          #include <begin_vertex>
          float phase=dot(instanceMatrix[3].xz,vec2(2.2,1.7)) + position.z * 18. + position.y * 4.;
          transformed.xyz+=sail.yzw*vec3(sin(phase+tide*4.3), cos(phase+tide*3.1),sin(phase*.66+tide*3.5))*breeze;
        `);
    };
    mat.onBeforeCompile=(shader,renderer)=>{
      flutter(shader,renderer);
      shader.uniforms.heraldry={value:house};
      shader.uniforms.timberAtlas={value:this.timberAtlas};
      // Project the existing model atlas in local space. Uprights and
      // strakes follow the grain instead of sliding as the hull turns.
      shader.fragmentShader='varying vec3 grain;uniform sampler2D timberAtlas;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
        #include <color_fragment>
        vec2 cell=grain.z<.5?vec2(0.,.5):grain.z<1.5?vec2(.5):vec2(0.);
        vec2 st=cell+vec2(.016)+.468*abs(fract(.5*grain.xy)*2.-1.);
        float detail=dot(texture2D(timberAtlas,st).rgb,vec3(.27,.61,.12));
        float value=grain.z<1.5?.22+4.92*detail:grain.z<2.5?.65+1.23*detail:.30+2.42*detail;
        vec3 tint=diffuseColor.rgb;
        if(grain.z>3.5)totalEmissiveRadiance+=vec3(1.,.48,.09)*smoothstep(1.,1.56,tint.r);
        diffuseColor.rgb=mix(vec3(dot(tint,vec3(.27,.61,.12))),tint,.82)*value;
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
          else grain=vec3(wall*1.48,finish>4.5?4.:3.);
        `).replace('#include <color_vertex>',`
          vec3 tint=mix(vec3(1.),heraldry[int(instanceColor.r)],sail.x);
          vColor=vec4(color.rgb*tint*instanceColor.b,instanceColor.g);
        `);
    };
    let geo=this.shapes.get(type);
    if(!geo){geo=boat(type);this.shapes.set(type,geo)}
    const mesh=new THREE.InstancedMesh(geo,mat,32);
    mesh.name='yard-'+key;mesh.castShadow=solid||(type==='harbor'&&!preview);mesh.receiveShadow=true;
    mesh.frustumCulled=false;
    this.scene.add(mesh);
    entry={mesh,count:0};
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
  place(type:Type,x:number,z:number,heading:number,owner:number,id:number,progress=1,opacity=1,moving=false,brightness=1){
    this.add(type,x,z,heading,owner,id,progress,opacity,brightness);
    if(moving&&type!=='harbor')this.add('foam',x,z,heading,owner,id,1,.7*opacity,brightness,type==='barge'?1.32:1);
  }
  private add(type:Model,x:number,z:number,heading:number,owner:number,id:number,progress:number,opacity:number,brightness:number,width=1){
    const f=this.fleet(type,opacity,id===0),i=f.count++;
    if(i>=f.mesh.instanceMatrix.count){
      const old=f.mesh;
      const mesh=new THREE.InstancedMesh(old.geometry,old.material,old.instanceMatrix.count*2);
      mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count*3),3);
      if(old.instanceColor)mesh.instanceColor.array.set(old.instanceColor.array);
      mesh.name=old.name;mesh.renderOrder=old.renderOrder;mesh.frustumCulled=false;mesh.receiveShadow=true;mesh.castShadow=old.castShadow;
      this.scene.remove(old);old.dispose();f.mesh=mesh;this.scene.add(mesh);
    }
    const hull=type==='cutter'||type==='barge';
    const phase=this.time.value*1.94+id*3.27;
    const roll=hull?this.breeze.value:0;
    const o=this.matrix;
    o.position.set(x,sea+.006*roll*Math.sin(phase),z);
    o.rotation.set(.018*roll*Math.cos(phase),heading,.042*roll*Math.sin(phase*.7),'YXZ');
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
        (mesh.material as THREE.Material).dispose();mesh.dispose();
      }
    }
    for(const shape of this.shapes.values())shape.dispose();
    this.fleets.clear();this.shapes.clear();
  }
}
