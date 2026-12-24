// All locations, seasons and house styles are deterministic. Never touch the simulation RNG.
export type Piece = { key:string; x:number; y:number; z:number; scale:number; yaw:number; sy:number };
export const variants = 12;
export function variant(seed:number,x:number,y:number) {
  let h = Math.imul(x+17,195307739) ^ Math.imul(y+41,378551) ^ Math.imul(seed,729761);
  h=Math.imul(h^(h>>>16),0x45d9f3b);
  return ((h^(h>>>16))>>>0)%variants;
}
// Variants 0–3 omit the bearer. Use the same formation with a standard.
export function withStandard(v:number){return v<4?v+4:v}
const stalls=['redstall','bluestall','greenstall','orangestall'];
const yards=['well','rail','cart','flowers1','sheaves','casks','crates','hedge0','logs','shrine','sheep','bluestall'];
const wings=['house0','house5','house1','mill','house3','tent1','house2','tent0','house4','house0','tent2','house5'];
const decor=['','flowers1','hedge2','tuft','sheep','cow','deer','shrine','guardtower','shrine','sheaves','logs','tent1','boat','duck','flowers2','oak1'];
const memo = new Map<string,Piece[]>();
export function design(id:string, v:number):Piece[] {
  const token=id+':'+v;
  const hit=memo.get(token); if(hit) return hit;
  const parts:Piece[]=[];
  const put=(key:string,x=0,z=0,scale=1,yaw=0,y=0,sy=1)=>parts.push({key,x,y,z,scale,yaw,sy});
  const side=v%2?-1:1, a=(v%5-2)*.112;
  const [type,suf]=id.split('_');
  const era=suf==='late'?2:suf==='e3'?3:suf==='e1'?1:Number(suf)||0;
  const oak='oak'+[0,2,4,1,5,0,3,4,2,5,0,2][v],fir='fir'+v%4;
  const tree=v%3===1?fir:oak;
  const flower='flowers'+(v+era)%6;
  const roof='house'+[0,1,3,0,5,4,0,3,2,5,1,0][(v+era*3)%12];
  const wing=wings[(v+era)%12];
  const yard=(size=.57)=>put(yards[(v+5*era)%12],side*.318,.313,size,-a);
  const flag=(x:number,z:number,y:number,k=0,size=.81)=>put('flag'+k,x,z,size,-.27,y);
  const height=1+.115*era;
  if(type==='forest') {
    const f=(Number(suf)||1)-1;
    const pines=[0,2,3,0,1][f];
    for(let i=0;i<3+(v%2);i++) {
      const angle=i*2.28+v*.601+f;
      const r=i===0?.12:.314;
      const species=i<pines?'fir'+(v+i+f)%4:'oak'+[0,2,4,0,1,3,5,4,0][(v+i+(f===3?3:f))%9];
      put(species,r*Math.cos(angle),r*Math.sin(angle),(i===0?.94:.64)+.079*((v+f+i)%4),angle,0,.96+.057*f);
    }
    put('hedge'+v%4,-.166,.259,.74);
  } else if(type==='hill') {
    const f=Number(suf)||1;
    for(let i=0;i<3+v%3;i++){
      const k=i*2.25+v+.65*f;
      const size=i===0?1.08:.38+.124*((i+v+f)%5);
      put('rock'+(v+i+f)%6,.248*Math.cos(k),.237*Math.sin(k),size,k,-.017,.61+.174*((i*3+v+f)%5));
    }
    put('hedge'+(v+f)%4,side*.298,.317,.54);
  } else if(type==='ford'){
    put('bridge',0,0,1,0,0,.95+v*.035);
    put(v%3?'rock'+v%6:'tuft',.369*side,.323,.41,a);
    if(v%4===0)put('duck',-.32*side,.345,.35,a+.7,.008);
    else put(v%4===1?'sheep':v%4===2?'crates':'casks',-.32*side,.096,.35,a,.1);
  } else if(type==='decor') {
    const i=Number(suf);
    put(decor[i],-.046*side,0,i===8?.71:1,a+(v%3)*.458,0,i===8?.45+.05*(v%4):1);
    if(i===13||i===14) {
      // Keep the ducklings above water and clear of the oars.
      for(let j=0;j<1+v%3;j++) {
        const z=i===13?.41+.047*(j%2):.235+j*.096;
        put('duck',side*(.367-j*.221),z,.31+.073*j,.41*side+a+j*.19,.008);
      }
    } else {
      put(i===12?'firepit':i===4||i===6?decor[i]:i===5?'cow':i===8?'rock'+v%6:i===1||i===15?'flowers'+v%6:v%2?flower:'hedge'+v%4,side*.26,.137,.46+.1*(v%5),-v*.62);
      put(i===7||i===8?'rock'+v%6:i===4||i===5?'tuft':v%4===1?'hare':v%4===0?'tuft':flower,-side*.204,.251,.42+.079*(v%4),v);
    }
  } else if(['militia','archers','knights','siege'].includes(type)) {
    const rank=v%4, horse=type==='knights', siege=type==='siege';
    const spacing=horse?.232:.18;
    const formation=[[[0,.16],[-1,-.132],[1,-.132]],[[-1,.115],[1,.115],[0,-.208]],[[-1,0],[0,.078],[1,-.026]],[[-1,.18],[1,.18],[-1,-.17],[1,-.17]]][rank];
    const size=horse?.79:siege?.717:1;
    // Use the outer soldier of the rear rank and fly the cloth away from the line.
    const right=v<8, bearer=formation.findIndex(([i,z])=>i===(right?1:-1)&&(rank!==3||z<0));
    if(siege)put('siege',0,0,.87,a);
    formation.forEach(([i,depth],j)=>{
      if(siege&&i===0)return;
      const z=horse&&rank===3?depth*1.42:depth;
      const x=i*(siege?.269:spacing)+a*z, yaw=a+(v>7?-.33:0)+j*.053;
      put(siege?'militia':type,x,z,size,yaw);
      if(v>=4&&j===bearer){
        // The standard starts in the carrier's hand. Blender Y maps to -Z.
        const hand=type==='archers'?-.067:.067, c=Math.cos(yaw), s=Math.sin(yaw);
        put('flag1',x+size*(hand*c+.066*s),z+size*(.066*c-hand*s),
          size*.93,right?-.27:Math.PI+.27,size*(horse?.348:.236));
      }
    });
  } else if(type==='site'||type==='rubble') {
    for(let i=0;i<3;i++)put('rock'+(i+v)%6,.234*Math.cos(2*i+v),.234*Math.sin(2*i+v),.61,.69*i,0,.58);
    if(type==='site')put('frame',0,0,1.34,a,0,.68+v*.053);
    put(v%2?'logs':'crates',.21*side,.187,.53+v*.02,v*.7);
  } else if(type.startsWith('keep')) {
    const rival=Number(type.slice(-1))||0;
    const e=rival?(suf==='a'?1:2):era;
    put('hall'+e,0,0,1,0,0,1+.024*rival);
    // The human house is blue, Wolfmark red, Staghold green, Port Aurel purple.
    const heraldry=[1,0,2,3][rival];
    flag(-.09,.006,e<2?.786:.925,heraldry,1);
    if(e>=2&&v%3!==1)flag(-.407,-.371,.731,heraldry,.724);
    const turret=v%2?'guardtower':'spire'+(v+rival)%3;
    if(v%3===0||rival)put(turret,.374*side,-.305,.545,0,e>=2?.507:.19,1.05+rival*.146);
    if(v%3===1)put(wing,-.386*side,-.368,.549,-.604,.125);
    if(v%3===2)put('belfry',.295,-.08,.689,a,.47);
    put(tree,-.499*side,-.115,.47+.066*(v%4),v);
    yard(.47); put(flower,-side*.27,.461,.64);
  } else if(type==='cathedral'){
    const phase=Number(suf)||4;
    put('minster',0,0,1,0,0,[0,.284,.513,.784,1][phase]);
    if(phase<4)put('frame',0,0,1.534,0,0,.51+.237*phase);
    put(v%3===1?'belfry':'spire'+v%3,side*.294,-.306,.325+phase*.061,0,.085*phase);
    put(phase<3?'hoist':tree,-side*.358,-.275,.466+.027*v,a);
    yard(.43);
  } else {
    switch(type) {
      case 'cottage':
        put(roof,-side*.049,-.047,.91,a,0,height);
        if(v%3!==0||era>0)put(wing,side*.277,-.223,.54,-side*.76,0,height);
        if(v%3===2)put('belfry',0,-.049,.441,a,.467*height);
        else put('rail',-.26*side,.323,.599,.09);
        break;
      case 'farm':
        put('crop'+(era+Math.floor(v/3))%4,0,.148,1,-.121);
        if(v%3===1||era===1){
          put('mill',-.165,-.216,.831);
          put('sails',-.165,.004,.804,0,.46);
        } else put(roof,-.14,-.228,.673,a,0,height);
        put('rail',-.085,.442,.988,-.112);
        put(era>1?'cart':v%2?'sheaves':'cow',.257,-.171,.709,a);
        break;
      case 'mine':case 'quarry':
        put('rock'+(v+era)%6,0,-.135,1.33,a,0,1.12);
        put('hoist',side*.182,-.138,.826,-side*.438,0,height);
        put(type==='mine'?'adit':'crates',0,.177,.885);
        if(type==='mine'||era>0)put('chimneys',-.198,-.214,.688,a,.26,type==='mine'&&era===3?height*1.24:height);
        break;
      case 'market':
        put(stalls[v%4],-.122,-.242,1.03,a,0,height);
        put(stalls[(v+1)%4],-.295,.11,.759,.76);
        put(stalls[(v+2)%4],.229,.032,.847,-.66);
        put(era>1?'belfry':'well',-.025,.267,.623,0,0,height);break;
      case 'lumber':
        put(roof,-.146,-.151,.72,a,0,height);
        put('logs',-.119,.241,.774,.64); put(tree,.201,-.191,.981,v);
        if(era>0)put('hoist',.174,.06,.56);break;
      case 'barracks':
        put('tent'+v%3,-.193,-.159,.898);put(era>0?roof:'tent1',.202,-.098,.669,a,0,height);
        put('rail',-.103,.31);put('militia',-.196,.191,.687);flag(-.188,-.183,.342,1);break;
      case 'wall':
        put('wall'+(era===0?1:era===3?2:0),0,0,1,0,0,height);
        put(v%3===0?'guardtower':'wall'+v%3,side*.359,0,.38,a,0,2*height);
        if(v%3!==2)flag(-side*.243,0,.352*height,1,.618);
        break;
      case 'tower':
        put(era>0?'spire'+v%3:'guardtower',0,0,1,0,0,height);flag(0,0,(era?.948:.742)*height,1,.743);
        put('wall'+(v+era)%3,0,.232,.602,a);break;
      case 'granary':
        put(roof,0,-.097,.895,a,0,height);put('sheaves',0,.183,.83);
        put('mill',-.262*side,.104,.464,0,0,height);break;
      case 'monastery':case 'infirmary':case 'university':
        put(type==='monastery'?'minster':roof,-side*.12,0,.758,0,0,height);
        put(type==='infirmary'?'belfry':'spire'+(v+era)%3,side*.203,-.122,.727,a,0,height);
        if(type==='university')put(wing,-side*.314,.174,.663,.185,0,height);
        put(type==='infirmary'?'flowers2':'shrine',-.13,.322,.54);break;
      default:throw Error('Unknown miniature '+id);
    }
    yard(type==='farm'?.379:.544);
    put(v%4===0?'hedge0':flower,-side*.327,.33,.746,-a);
    if(v%4===0||v%4===3)put(tree,-side*.36,-.234,.51+.084*(v%3),a);
    if(era>0&&type!=='wall')put(['casks','belfry','cart','shrine'][era],.306,-.307,.452,a);
  }
  memo.set(token,parts);
  return parts;
}
