import { drawGenerals } from '../general-markers';
import { shipPose } from './river-motion';
import { riverOverlay } from './river-overlay';
import { app } from '../app';
import { skyAt } from '../sky';
import { atmosphere } from '../atmosphere';
import {nearestWatch} from '../sim/pursuit';
import { U, B, CATHEDRAL_STAGES, TACT, TIERS, VOLLEY } from '../sim/data';
import { abilityOn, battleState, hostile, onHillRanged, walled, type Company } from '../sim/sim';
import { projLabel, ZONE } from '../sim/projects';
import { clearOfMap, currentBattles, TS, placementLabels, selectedSite } from '../render';
import { altitude } from './ground';
import { battleFx } from './battle-fx';
import { battleTime } from './time';
import { density, project, view, type DrawContext } from './view';
import { drawPlates, placePlates, rankScale, ringRadius } from './company-layout';

type Point = [number,number];
const gold = '#ffda80', parchment = '#fff3d4', red = '#ff745e', green = '#aceda0', blue = '#83bcff';
const orderColor:Record<string,string> = {move:green, guard:blue, recall:blue, patrol:gold, atk:red, attack:red, assault:red, amove:red, raid:red};
const motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
const tau = Math.PI * 2;
const clamp = (value:number, lo:number, hi:number) => Math.max(lo,Math.min(hi,value));

/** The map and pointer controls share the same projection. Position labels in
 * CSS pixels after projection so phone resolution and zoom do not shrink type. */
export function overlay(ctx:DrawContext) {
  const {s,g,visible,sites,marks,texts,ping}=ctx;
  const {width,height}=view;
  const unit=density(), squash=Math.sin(view.pitch), lift=unit*Math.cos(view.pitch);
  const reduced=motion?.matches, t=reduced?0:battleTime(s), clock=performance.now();
  const winter=s.time<s.kingdoms[app.onlineSeat].famineUntil;
  const sky=skyAt(battleTime(s),s.seed,s.multiplayer?{light:app.settings.light}:app.settings,winter);
  atmosphere(g,sky,t,winter,width<480);
  const crown=drawGenerals(s,g,visible,true);
  const compact=width<600 || unit<54;
  const {place,order,hover,lasso}=app;
  const top=app.hudTop;
  const known=(x:number,y:number)=>x>=0 && y>=0 && x<s.w && y<s.h && !!s.explored[x+y*s.w];
  const tile=(x:number,y:number)=>project(x+.5,y+.5,altitude(s,x,y));
  const ground=(x:number,z:number)=>project(x,z,altitude(s,x,z));
  const centre=(c:Company)=>view.world?.companyCentre?.(c.id);
  const company=(c:Company)=>ground(...(centre(c)??[c.x,c.y] as Point));
  const seen=(c:Company)=>c.owner===app.onlineSeat || visible(s,Math.floor(c.x),Math.floor(c.y));
  const onscreen=([x,y]:Point,r=unit)=>x>=-r && x<=width+r && y>=top-r && y<=height+r;
  const owner=(id:number)=>s.kingdoms[id]?.color??'#291e1b';
  const reserved:[number,number,number,number][]=[];
  if(crown)reserved.push([crown.cx,crown.cy,crown.w,crown.h]);
  // Leave the selected hull and its flag legible even beside a ruin.
  const hull=app.ship && s.ships?.find(v=>v.id===app.ship && v.owner===app.onlineSeat);
  if(hull){
    const pose=shipPose(s,hull);
    const [x,y]=project(pose.x,pose.y,-.067);
    reserved.push([x,y,1.24*unit,1.24*unit]);
  }
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';g.lineCap='round';

  function stroke(color:string,thick=1.6) {
    g.strokeStyle='#140c08ac';g.lineWidth=thick+2;g.stroke();
    g.strokeStyle=color;g.lineWidth=thick;g.stroke();
  }
  function ring([x,y]:Point,r:number,color:string,dashed=false,weight=1.5,progress=1) {
    g.beginPath();
    g.ellipse(x,y,r,r*squash,0,-Math.PI/2,tau*progress-Math.PI/2);
    if(dashed) {g.setLineDash([6,5]);g.lineDashOffset=-t*9;}
    stroke(color,weight);
    if(dashed)g.setLineDash([]);
  }
  function label(text:string,[cx,cy]:Point,color=parchment,priority=false,large=false) {
    if(!text || cx<0 || cx>width || cy<top+11 || cy>height)return;
    g.font=large?'700 16px system-ui,sans-serif':'600 12px system-ui,sans-serif';
    const w=Math.min(width-10,g.measureText(text).width+15);
    const x=clearOfMap(clamp(cx,5+w/2,width-5-w/2),cy,w,20);
    let y=cy;
    for(let i=0;i<=3;i++){
      const hit=reserved.find(([ox,oy,ow,oh])=>Math.abs(x-ox)<(w+ow)/2+3 && Math.abs(y-oy)<12+oh/2);
      if(!hit)break;
      if(!priority || i===3)return;
      y=hit[1]-12-hit[3]/2;
    }
    if(y<top+10)return;
    reserved.push([x,y,w,20]);
    g.fillStyle='#1d1712ed';g.beginPath();
    if(g.roundRect)g.roundRect(x-w/2,y-10,w,20,6);else g.rect(x-w/2,y-10,w,20);
    g.fill();g.strokeStyle='#f8df9966';g.lineWidth=1;g.stroke();
    g.fillStyle=color;g.fillText(text,x,y+.5,w-9);
  }
  function bar(x:number,y:number,f:number,color:string,w=clamp(unit*.55,30,58),h=5,back='#180f0b') {
    const left=Math.round(x-w/2),row=Math.round(y);
    g.fillStyle='#fff3d48c';g.fillRect(left-3,row-3,w+6,h+6);
    g.fillStyle='#120c08';g.fillRect(left-2,row-2,w+4,h+4);
    g.fillStyle=back;g.fillRect(left,row,w,h);
    g.fillStyle=color;g.fillRect(left,row,w*clamp(f,0,1),h);
  }
  function hp(x:number,y:number,f:number,ours=false) {
    bar(x,y,f, ours ? (f<=.32 ? '#ffc15b' : green) : '#ff6a52');
  }
  // Tile corners follow the bearing of the camera, unlike the circular rings.
  const dx=Math.cos(view.yaw)*unit*.45,dy=Math.sin(view.yaw)*unit*.45;
  function square([x,y]:Point,color:string,fill='',weight=2) {
    g.beginPath();
    g.moveTo(x-dx+dy,y-(dy+dx)*squash);
    g.lineTo(x+dx+dy,y+(dy-dx)*squash);
    g.lineTo(x+dx-dy,y+(dy+dx)*squash);
    g.lineTo(x-dx-dy,y+(dx-dy)*squash);g.closePath();
    if(fill){g.fillStyle=fill;g.fill();}
    if(weight>1)stroke(color,weight);
    else {g.lineWidth=weight;g.strokeStyle=color;g.stroke();}
  }
  function crest(x:number,y:number,ownerId:number,r:number,crowned=false) {
    g.beginPath();g.moveTo(x-r,y-r*.8);g.lineTo(x+r,y-r*.8);
    g.quadraticCurveTo(x+r*1.09,y+r*.6,x,y+r*1.15);
    g.quadraticCurveTo(x-r*1.09,y+r*.6,x-r,y-r*.8);
    g.closePath();g.fillStyle=owner(ownerId);g.fill();stroke(crowned?gold:parchment,1);
    if(crowned) {
      g.beginPath();g.moveTo(x-5,y-3);g.lineTo(x-2,y-1);g.lineTo(x,y-4);
      g.lineTo(x+2,y-1);g.lineTo(x+5,y-3);g.lineTo(x+3,y+3);g.lineTo(x-3,y+3);
      g.closePath();g.fillStyle=parchment;g.fill();
    }
  }

  if(!place) {
    for(const p of s.proj??[]) {
      if(!known(p.x,p.y)||(p.kind==='manuscript' && p.owner>=0))continue;
      const pos=tile(p.x,p.y),r=unit*(p.kind==='manuscript'?.55:ZONE);
      if(!onscreen(pos,r))continue;
      ring(pos,r,p.cont ? red : p.owner>=0 ? owner(p.owner) : gold,true,2);
      if(p.capBy!==undefined && p.cap)ring(pos,r,owner(p.capBy),false,4,p.cap);
      label(projLabel(s,p),[pos[0],pos[1]+r*squash+13],p.cont?'#ffad9b':parchment);
    }
    for(const r of s.sackedVillages??[])if(known(r.x,r.y)){
      const pos=tile(r.x,r.y);
      label('Ruins of '+r.name,[pos[0],pos[1]+.49*unit*squash+13]);
    }
    for(const v of s.sites??[]) {
      if(!known(v.x,v.y))continue;
      const pos=tile(v.x,v.y);
      if(!onscreen(pos))continue;
      ring(pos,.49*unit,v.friend!==undefined?owner(v.friend):gold,true,1.2);
      if(v.sk==='village'&&unit>32){
        const x=pos[0]-.38*unit,y=pos[1]-Math.max(20,.7*lift);
        const w=clamp(unit*.24,12,30),flutter=Math.sin(t*4+v.id)*w*.1;
        g.beginPath();g.moveTo(x,y);g.lineTo(x,pos[1]);stroke('#b67c3a',1);
        g.beginPath();g.moveTo(x,y);g.lineTo(x+w,y+w*.32+flutter);g.lineTo(x,y+w*.66);g.closePath();
        g.fillStyle=v.friend===undefined?parchment:owner(v.friend);g.fill();stroke(parchment,.75);
      }
      label(v.name,[pos[0],pos[1]+.49*unit*squash+13]);
    }
    for(const camp of s.camps??[]) {
      if(!known(camp.x,camp.y))continue;
      const pos=tile(camp.x,camp.y),[x,y]=pos;
      if(!onscreen(pos))continue;
      ring(pos,.51*unit,red);
      if(camp.id===app.selE)ring(pos,.51*unit+5,gold,true,2.5);
      if(camp.hp<camp.maxHp)hp(x,y-lift*.57-7,camp.hp/camp.maxHp);
      const bounty=s.bounty?.camp===camp.id;
      label(bounty ? s.bounty!.gold+' gold bounty' : camp.kind==='camp'?'Bandit camp':'Ruins',
        [x,y+.51*unit*squash+13],bounty ? gold : '#ffd6c9');
    }
  }
  const keepCrests:{x:number,y:number,owner:number}[]=[];
  for(const b of ctx.chart.buildings) {
    if(!known(b.x,b.y))continue;
    const pos=tile(b.x,b.y),[x,y]=pos;
    if(!onscreen(pos,unit*1.4))continue;
    const keep=b.type==='keep',sel=b.id===app.selB, our=b.owner===app.onlineSeat;
    const progress=b.type==='cathedral'?(b.stage+Math.max(0,b.prog))/CATHEDRAL_STAGES:b.prog;
    const foot=y+unit*.39*squash, above=y-lift*(keep||b.type==='cathedral'?1.21:.73)-10;
    if(sel)square(pos,gold,'#ffe08d11',2.6);
    if(!place && (keep || !our || sel)) {
      const bx=x-Math.min(.35*unit,48);
      if(s.multiplayer&&keep)keepCrests.push({x,y,owner:b.owner});
      else if(!crown || Math.abs(bx-crown.cx)>crown.w/2+11 || Math.abs(foot-crown.cy)>crown.h/2+12)
        crest(bx,foot,b.owner,keep?9:5,keep);
      if(keep && !our) label(s.kingdoms[b.owner].name,[x,foot+17]);
    }
    if(!our && !visible(s,b.x,b.y))continue;
    if(b.hp<b.maxHp-.001 || sel)hp(x,above,b.hp/b.maxHp,our);
    if(progress<1)bar(x,foot+4,progress,b.prog<0?'#b6af9e':gold);
    else if(b.up!==undefined)bar(x,foot+4,b.up,blue);
    else if(our && !place && TIERS[b.type] && ctx.upgrade(s,b)) {
      const ux=x+Math.min(39,unit*.27),uy=y-.51*lift;
      g.beginPath();g.arc(ux,uy,8,0,tau);g.fillStyle=gold;g.fill();
      g.strokeStyle='#462919';g.lineWidth=1.5;g.stroke();
      g.beginPath();g.moveTo(ux-3,uy);g.lineTo(ux,uy-3);g.lineTo(ux+3,uy);
      g.moveTo(ux,uy-3);g.lineTo(ux,uy+4);g.stroke();
    }
    if((b.sick??0)>0)label('Plague',[x,above-12],green);
    else if((b.supp??0)>s.time)label('Suppressed',[x,above-12],gold);
  }

  function drawOrder(c:Company) {
    const o=c.order;
    if(o.tx<0 || o.kind==='hold' && Math.hypot(c.x-o.tx-.5,c.y-o.ty-.5)<.45)return;
    if(o.tt==='general'&&Math.hypot(c.x-o.tx-.5,c.y-o.ty-.5)<1.12)return;
    const home=s.kingdoms[app.onlineSeat];
    const target=o.kind==='attack' && o.tt==='c'?s.companies.find(d=>d.id===o.id):null;
    if(target && !seen(target))return;
    if(target && c.swing?.target.id===target.id)return;
    const to=target?company(target):o.kind==='recall'?tile(home.hx,home.hy+1):tile(o.tx,o.ty);
    const col=orderColor[o.kind]??green;
    g.beginPath();g.moveTo(...company(c));
    if(c.path.length<80 && c.tgt===undefined){
      for(let j=1;j<c.path.length-1;j+=2){
        const k=c.path[j];g.lineTo(...tile(k%s.w,Math.floor(k/s.w)));
      }
    }
    g.lineTo(...to);
    const end=o.kind==='patrol' && o.px!==undefined && o.py!==undefined ? tile(o.px,o.py) : null;
    if(end)g.lineTo(...end);
    g.setLineDash([7,6]);g.lineDashOffset=-t*24;stroke(col,2);g.setLineDash([]);
    ring(to,11,col,false,2);
    if(end)ring(end,11,col,false,2);
  }
  if(!place)for(const c of s.companies)if(c.owner===app.onlineSeat&&app.sel.includes(c.id))drawOrder(c);
  if(order?.kind==='patrol' && order.x!==undefined && order.y!==undefined)ring(tile(order.x,order.y),11,gold);
  const rally=s.kingdoms[app.onlineSeat].rally;
  if(!place && rally && s.kingdoms[app.onlineSeat].alive){
    const [x,y]=tile(rally.x,rally.y);
    g.beginPath();g.moveTo(x,y);g.lineTo(x,y-30);stroke(parchment,1);
    g.beginPath();g.moveTo(x,y-30);g.lineTo(x+18,y-24);g.lineTo(x,y-17);g.closePath();
    g.fillStyle=owner(app.onlineSeat);g.fill();stroke(parchment,1);
  }
  // Keep insignia on the ground. Sparks and projectiles pass over the rings
  // while company and group health bars remain unobstructed above them.
  const grouped=s.multiplayer && app.sel.length>1;
  const companies:{c:Company,x:number,y:number,sel:boolean,marked:boolean,scale:number,r:number}[]=[];
  for(const c of s.companies) {
    if(!seen(c))continue;
    const pos=company(c),[x,y]=pos;
    const ours=c.owner===app.onlineSeat,sel=ours?app.sel.includes(c.id):app.selE===c.id;
    const enemy=hostile(s,app.onlineSeat,c.owner);
    if(sel && order?.kind==='volley' && c.type==='archers' && (c.ab??0)<=s.time)
      ring(pos,unit*(VOLLEY.reach+(onHillRanged(s,c)?TACT.hillRange:0)),gold,true);
    if(!onscreen(pos))continue;
    const gap=s.multiplayer && ours?view.world?.companyGap(c.id):undefined;
    const marked=!!(grouped&&ours&&sel);
    const r=ringRadius(Math.max(12,unit*(c.type==='knights'?.47:.42)),unit,gap);
    companies.push({c,x,y,sel,marked,scale:rankScale(gap),r});
    // The solid token under each company is part of the 3D scene. A gold
    // front arc stays over walls and roofs so a selection is never lost.
    if(sel){
      const outer=r*(c.stolen?1.01:1.2);
      g.beginPath();g.ellipse(x,y,outer,outer*squash,0,-.32,Math.PI+.32);stroke('#ffd24a',marked?3.5:3);
    }
  }
  battleFx(s,g,visible,altitude,centre);
  // Reserve health and morale before placing labels. When two formations
  // cross, stack their bars in depth order and keep both readable.
  const plates=grouped?placePlates(companies.filter(u=>u.marked).map(({c,x,y,scale,r})=>({
    c,x,y:y-scale*(.53*lift+.15*unit*squash)-4,foot:y+r*squash+6
  })),width,ctx.dt,!!reduced,crown):[];
  const bars=plates.map(({cx,cy,w,h})=>({x:cx,y:cy-h/2,w,h}));
  if(crown)bars.push({x:crown.cx,y:crown.cy-crown.h/2,w:crown.w,h:crown.h});
  for(const {cx,cy,w,h} of plates)reserved.push([cx,cy,w,h]);
  const lines=companies.sort((a,b)=>b.y-a.y || a.c.id-b.c.id).map(u=>{
    const {c,x,y,sel}=u;
    let row=y-.53*lift-14;
    const shown=!u.marked && (sel || s.time-c.fight<3 || c.hp<c.maxHp-.01);
    const nerve=(c.mor??100)<(compact&&!sel?45:99);
    if(shown){
      const w=clamp(unit*.55,26,58)+3,h=nerve?12:7;
      for(const b of bars)if(Math.abs(x-b.x)<(w+b.w)/2+2 && row+h>b.y-2 && row<b.y+b.h+2)
        row=b.y-h-2;
      bars.push({x,y:row,w,h});
      reserved.push([x,row+h/2-1,w,h]);
    }
    return {...u,y0:row,shown,nerve};
  });
  // Reserve the keep's roof for its crest. At a packed gate, troops,
  // command markers and number plates take priority over a repeated shield.
  for(const {x,y,owner} of keepCrests){
    const cy=y-lift*.86;
    for(const dx of [0,-.39,.39]){
      const cx=x+unit*dx;
      if(cx<12||cx>width-12||cy<top+12)continue;
      if(reserved.some(([a,b,w,h])=>Math.abs(cx-a)<w/2+14&&Math.abs(cy-b)<h/2+14))continue;
      if(companies.some(u=>Math.abs(cx-u.x)<u.r+12&&cy>u.y-.66*lift-17&&cy<u.y+u.r*squash+14))continue;
      crest(cx,cy,owner,9,true);
      reserved.push([cx,cy,22,24]);
      break;
    }
  }
  // Name the two possible responders on the map, while there is room
  // beside them. Reject any position that would cover a combatant.
  const carrier=app.selE&&companies.find(u=>u.c.id===app.selE&&u.c.stolen);
  if(carrier&&width>=700&&unit>=58){
    const escort=nearestWatch(s,carrier.c),general=s.generals?.[0];
    const identify=(subject:Point,name:string)=>{
      const [x,y]=subject;
      if(y<top+45||y>height-112||x<20||x>width-20)return;
      const sign=x<carrier.x?-1:1,dx=Math.max(90,unit*.8);
      const cx=x+sign*dx,cy=y-35;
      if(cx<60||cx>width-60||companies.some(u=>Math.abs(cx-u.x)<u.r+38&&Math.abs(cy-u.y)<lift*.7))return;
      label(name,[cx,cy],'#fff1bd',false,true);
    };
    if(general&&general.hp>0&&general.downUntil<=s.time)identify(ground(general.x,general.y),'General');
    if(escort)identify(company(escort),U[escort.type].name);
  }
  for(const {c,x,y0,sel,shown,nerve} of lines){
    const ours=c.owner===app.onlineSeat,fighting=s.time-c.fight<3;
    if(!ours && !c.stolen && (!compact || sel || !fighting))crest(x+clamp(.36*unit,19,37),y0,c.owner,compact?5:6);
    if(c.stolen) {
      // One legible label replaces the stacked faction badge and pointer.
      label('Loot',[x,Math.max(top+12,y0-15)],parchment,true,true);
    }else if(sel){
      const tip=y0-9;
      g.beginPath();g.moveTo(x-7,tip-9);g.lineTo(x,tip);g.lineTo(x+7,tip-9);g.closePath();
      g.fillStyle='#ffd24a';g.strokeStyle='#1b1108';g.lineWidth=3;g.stroke();g.fill();
    }
    if(shown) {
      hp(x,y0,c.hp/c.maxHp,ours);
      if(nerve)bar(x,y0+7,(c.mor??100)/100,c.mor!<40?'#ffae67':blue,undefined,2);
    }
    const focused=sel && (!ours || app.sel.length===1);
    if(!c.stolen && (focused || (!compact && unit>65 && s.time-(c.flank??-5)<1.4)) && !place) {
      const status=c.route!==undefined ? 'Routing' : s.time-(c.flank??-5)<1.4 ? 'Flanked' :
        walled(s,c)?'Shield wall':abilityOn(s,c) && c.type==='knights'?'Charge':
        abilityOn(s,c) && c.type==='siege'?'Fire pots':focused && battleState(s,c).braced?'Braced':
        s.time-(c.form??-5)<1?'Forming up':'';
      if(status) label(status,[x,y0-14],status==='Routing'||status==='Flanked'?'#ffb9ae':parchment,focused);
    }
  }
  if(!place)for(const battle of currentBattles(s)){
    const participants=companies.filter(({c})=>battle.mine.includes(c) || battle.foes.includes(c));
    if(!participants.some(({c})=>c.owner===app.onlineSeat) || (!battle.fortFire && !participants.some(({c})=>c.owner!==app.onlineSeat)))continue;
    const health=battle.health;
    const x=participants.reduce((total,u)=>total+u.x,0)/participants.length;
    const row=Math.min(...participants.map(u=>u.y))-.94*lift-37;
    if(row>top+21){
      if(!compact)label(`Your HP ${health}%`,[x,row-13],health<=50?'#ffc1ae':parchment,true);
      bar(x,row,health/100,'#568ffd',compact?57:78,compact?5:6,'#352d26');
    }
  }

  if(plates.length)drawPlates(g,plates,s.kingdoms[app.onlineSeat].color);
  if(place && sites) {
    const goal=app.goal?.type===place.type && app.goal.within<99?app.goal:null;
    const show=!!B[place.type].out||place.type==='cottage';
    const badge=show?placementLabels(g,place.type,sites.list,unit,unit*squash,!!goal):null;
    const rank=show&&!goal&&sites.best>0&&sites.list.some(k=>k.v<sites.best-1e-6);
    if(goal)ring(tile(...goal.near),unit*goal.within,gold,true);
    // Use the input plane, including for hill sites, to keep the yield tags
    // directly over the hit target even at the lowest camera angle.
    for(const spot of sites.list){
      if(!known(spot.x,spot.y))continue;
      const pos=project(spot.x+.5,spot.y+.5),[x,y]=pos;
      if(!onscreen(pos))continue;
      const match=goal && Math.hypot(spot.x-goal.near[0],spot.y-goal.near[1])<goal.within;
      const best=!goal&&(spot.district?spot.recommended:rank&&spot.v>=sites.best-1e-6);
      if(place.x===spot.x&&place.y===spot.y)continue;
      const frontier=spot.district==='frontier';
      const edge=frontier?(best?'#ffdc8a':'#ffda8b9c'):(best?'#bbffb5':'#cff6b680');
      square(pos,match?gold:show?edge:'#ddffcbba',match?'#f4be3566':best?'#aae85b44':show?'#7ce89919':'#7ce89934',match||best?2:1);
      badge?.(spot,!!(best||match),x,y);
    }
    if(place.x>=0){
      const pos=project(place.x+.5,place.y+.5);
      square(pos,'#ffdb56','',3);
      selectedSite(g,pos[0],pos[1]+unit*squash*.31,sites.list);
    }
    if(goal){
      const [x,y]=tile(...goal.near);
      label(goal.label,[x,y+unit*squash*.75],gold);
    }
  }
  riverOverlay(s,g,visible);
  if(hover && !lasso && (place?.x!==hover.x || place.y!==hover.y)) square(project(hover.x+.5,hover.y+.5),place?hover.ok?green:red:parchment,'',2);
  if(ping && clock<ping.until && known(ping.x,ping.y)){
    const p=tile(ping.x,ping.y),[x,y]=p,phase=t%1;
    ring(p,unit*.55,gold,false,2);
    if(!reduced){g.globalAlpha=1-phase;ring(p,unit*(.56+.28*phase),gold);g.globalAlpha=1;}
    const tip=y-lift*.6-7-Math.sin(t*4)*3;
    g.beginPath();g.moveTo(x-8,tip-8);g.lineTo(x,tip);g.lineTo(x+8,tip-8);
    stroke(gold,3);
  }
  for(let i=marks.length-1;i>=0;i--){
    const mark=marks[i],a=(clock-mark.t)/650;
    if(a>=1){marks.splice(i,1);continue;}
    g.globalAlpha=1-a;
    ring(ground(mark.x/TS,mark.y/TS),reduced?16:9+35*a,orderColor[mark.kind]??gold,false,2.5);
  }
  // The same cap as the flat map: a busy town never wallpapers the screen.
  let risen=0;
  for(let i=texts.length-1;i>=0;i--){
    const f=texts[i];f.life+=ctx.dt;
    if(f.life>=2.6){texts.splice(i,1);continue;}
    if(place||risen>=(width<600?2:4))continue;
    risen++;
    const k=f.life/2.6,[x,y]=project(f.x/TS,f.y/TS,.49);
    g.globalAlpha=Math.min(1,4*(1-k));
    label(f.text,[x,y-(reduced?16:43*k)],f.col,true);
  }
  g.globalAlpha=1;
  if(lasso){
    const {x0,y0,x1,y1}=lasso;
    g.beginPath();
    if(Math.hypot(x1-x0,y1-y0)<8)g.arc(x0,y0,22,0,tau);
    else g.rect(x0,y0,x1-x0,y1-y0);
    g.fillStyle='#ffecae25';g.fill();g.setLineDash([6,4]);stroke(parchment,2);g.setLineDash([]);
  }
}
