import './online-fleet.css';
import { app, img, inputText } from './app';
import { centerOn, orderMark } from './render';
import { RES, U, type Cost } from './sim/data';
import { landedCompany, landingWhy, launchWhy, nearestPassenger, SHIPS, shipCount, TRADE_MIN, tradeRun,
  waterRoute, type FleetOrder, type Ship, type ShipType } from './sim/navy';
import { canAfford, costOfB, getB, isDone, type State } from './sim/sim';
import { shipPose } from './world/river-motion';
import { battleTime } from './world/time';
import { density } from './world/view';

const art=(id:string,alt='')=>`<img draggable="false" alt="${alt}" src="${img(id)}">`;
const cost=(bill:Cost)=>`<span class="mh-cost">${RES.filter(r=>bill[r]).map(r=>
  `<span>${art('ico_'+r,r)}${bill[r]}</span>`).join('')}</span>`;
const button=(id:string,body:string,cls='')=>
  `<button type="button" class="${cls}" data-match="ship:${id}">${body}</button>`;
const stat=(key:string,value='')=>`<span data-fleet="${key}">${value}</span>`;
const health=(v:Ship)=>Math.ceil(v.hp/v.maxHp*100)+'%';
const hulls:ShipType[]=['cutter','barge'];

function activity(s:State,v:Ship) {
  if(v.landing)return 'Heading for shore';
  if(v.passenger)return U[v.passenger.type].name+' aboard';
  if(v.pickup)return 'Boarding company';
  const landed=landedCompany(s,v);
  if(landed)return landed+' ashore';
  if(v.cargo)return v.cargo+' gold aboard';
  if(v.order.kind==='trade')return 'Trading · ~'+(tradeRun(s,v)?.perMinute??0)+' gold/min';
  return ({move:'Underway',patrol:'On patrol',return:'Returning',hold:'Holding'})[v.order.kind];
}

// Local selection is shared with both renderers. Only accepted room orders
// may change the simulation, including launch queues and boarding parties.
export function matchFleet(hud:HTMLElement,s:State,seat:number,send:(order:FleetOrder)=>void,notice:(message:string)=>void){
  const me=s.kingdoms[seat];
  const docks=()=>s.buildings.filter(b=>b.type==='harbor'&&b.owner===seat&&b.hp>0);
  const ships=()=>s.ships?.filter(v=>v.owner===seat&&v.hp>0)??[];
  const selected=()=>app.ship ? ships().find(v=>v.id===app.ship) : undefined;
  const reset=()=>{app.ship=0;app.sail='';app.tradePin=null};
  const set=(root:HTMLElement,key:string,value:string)=>{
    const el=root.querySelector(`[data-fleet="${key}"]`);
    if(el && el.textContent!==value)el.textContent=value;
  };
  const roster=()=>docks().map(b=>b.id).join(',')+'/'+ships().map(v=>v.home+'.'+v.id).join(',');
  let listKey='',barKey='',lastTick=-1;
  function sheet(){
    listKey=roster();
    const ports=docks(),fleet=ships();
    const yards=ports.map((b,i)=>{
      const ready=fleet.filter(v=>v.home===b.id);
      const cards=hulls.map(type=>{
        const d=SHIPS[type];
        return button('launch:'+b.id+':'+type,`${art(type)}<span><b>${d.name}</b>${cost(d.cost)}
          <small>${stat(type+b.id)}</small></span>`,'mh-card');
      }).join('');
      const boats=ready.map(v=>button('select:'+v.id,`${art(v.type)}<span><b>${SHIPS[v.type].name}</b>
        <small>${stat('hull'+v.id)}</small></span><strong>Orders ›</strong>`,'mh-realm')).join('');
      return `<section class="mf-yard">${button('dock:'+b.id,`${art('harbor')}<span><b>Harbor ${i+1}</b>
        <small>${stat('port'+b.id)}</small></span>Find ›`,'mf-port')}
        ${boats}${ready.length<2?`<div class="mf-build">${cards}</div>`:''}</section>`;
    }).join('');
    const build=`<button type="button" data-match="place:harbor" class="mh-card mf-build-port">
      ${art('harbor')}<span><b>Build ${ports.length?'another':'a'} harbor</b><small>${stat('cost')}</small></span>${cost(costOfB(s,me,'harbor'))}</button>`;
    return yards+build+`<div class="mf-guide">
      <div>${art('cutter')}<span><b>River cutter</b>Patrols and fires on enemy ships, troops and harbors.</span></div>
      <div>${art('barge')}<span><b>Trade barge</b>Earns gold automatically. Load the nearest company within 6 tiles. Trade stops and passengers are lost if the barge sinks.</span></div></div>`;
  }
  function refresh(layer:HTMLElement){
    const root=layer.querySelector<HTMLElement>('.mh-fleet .mh-scroll');
    if(!root)return;
    if(listKey!==roster()){
      const pos=root.scrollTop,focus=(document.activeElement as HTMLElement)?.dataset.match;
      root.innerHTML=sheet();
      root.scrollTop=pos;
      if(focus)Array.from(root.querySelectorAll('button')).find(b=>b.dataset.match===focus)?.focus({preventScroll:true});
    }
    const build=root.querySelector<HTMLButtonElement>('.mf-build-port')!;
    build.disabled=!canAfford(me,costOfB(s,me,'harbor'));
    set(root,'cost',build.disabled?'Need supplies':'Two berths · Choose a bank');
    for(const b of docks()){
      const count=shipCount(s,b);
      const progress=!isDone(b)?Math.floor(b.prog*100)+'% built':b.launch?
        SHIPS[b.launch.type].name+' in '+Math.ceil(b.launch.t)+'s':count+'/2 berths used';
      set(root,'port'+b.id,progress);
      if(count===2)continue;
      for(const type of hulls){
        const why=launchWhy(s,b,type);
        const el=root.querySelector<HTMLButtonElement>(`[data-match="ship:launch:${b.id}:${type}"]`)!;
        el.disabled=!!why;
        const label=!isDone(b)?'Building harbor':b.launch?'Shipyard busy':why||'Launch · '+SHIPS[type].time+'s';
        set(root,type+b.id,label);
      }
    }
    for(const v of ships())set(root,'hull'+v.id,health(v)+' · '+activity(s,v)+(v.earned?' · '+v.earned+' gold earned':''));
  }
  function pick(x:number,y:number){
    let radius=Math.max(.54,18/density()),id=0;
    for(const v of ships()){
      const pose=shipPose(s,v,battleTime(s));
      const dist=Math.min(Math.hypot(x-v.x,y-v.y),Math.hypot(x-pose.x,y-pose.y));
      if(dist<radius){radius=dist;id=v.id}
    }
    if(!id)return false;
    app.ship=id;app.sail='';
    return true;
  }
  const key=(v:Ship)=>[v.id,!!v.passenger,!!v.pickup,app.sail].join('/');
  function cargoTip(v:Ship){
    if(v.type==='barge'&&!v.cargo&&!v.passenger&&!v.pickup){
      const c=nearestPassenger(s,v);
      if(c)return 'Load '+U[c.type].name+' · Stops trade · Lost if sunk';
    }
    return activity(s,v);
  }
  const tip=(v:Ship)=>inputText(app.sail==='trade'?'Tap a fare in gold':app.sail==='patrol'?'Tap a patrol endpoint':
    app.sail==='move'?'Tap connected water':app.sail==='land'?'Tap a green shore marker':cargoTip(v));
  function bar(){
    const v=selected();
    if(!v)return '';
    barKey=key(v);
    const act=(id:string,title:string,icon:string)=>
      `<button type="button" data-match="ship:${id}" ${app.sail===id?'aria-pressed="true"':''}>${art(icon)}${title}</button>`;
    const special=v.type==='cutter'?act('patrol','Patrol','ord_scout'):
      (v.passenger?act('land','Land','ui_army'):v.pickup?'':act('load','Load','ui_army')+act('trade','Trade','ico_gold'));
    return `<div class="mh-instruction mf-heading">
      ${button('focus',art(v.type)+'<span><b>'+(v.type==='cutter'?'Cutter':'Barge')+' · '+stat('hp',health(v))+'</b><small role="status">'+stat('tip',tip(v))+'</small></span>','mf-focus')}
      <button type="button" data-match="close" aria-label="Deselect ship" class="mh-close">×</button></div>
      <div class="mh-dock">${act('move','Move','ui_compass')}${special}${act('hold','Hold','ord_hold')}${act('return','Return','ord_recall')}
      <button type="button" data-match="fleet">${art('ui_fleet')}Fleet</button></div>`;
  }
  function handle(action:string,close:()=>void,redraw:()=>void){
    const [,cmd,id,type]=action.split(':');
    if(cmd==='launch' && (type==='barge'||type==='cutter')){
      send({kind:'fleet',action:'launch',harbor:Number(id),type});
      return;
    }
    if(cmd==='dock'){
      const b=getB(s,Number(id));
      if(b && b.owner===seat){close();centerOn(b.x,b.y,.46)}
      return;
    }
    if(cmd==='select'){
      app.ship=Number(id);app.sail='';
      close();
    }
    const v=selected();
    if(!v){reset();redraw();notice('Ship unavailable.');return}
    if(cmd==='select'||cmd==='focus')centerOn(v.x-.5,v.y-.5,.46);
    if(cmd==='trade'||cmd==='land'||cmd==='move'||cmd==='patrol')app.sail=app.sail===cmd?'':cmd;
    if(cmd==='load'){
      if(v.cargo)return notice('Return to deliver the gold, then load troops.');
      const c=nearestPassenger(s,v);
      if(!c)return notice('Move a company within 6 tiles of the barge near an open shore.');
      send({kind:'fleet',action:'load',ship:v.id,company:c.id});
      app.sail='';
    }
    if(cmd==='hold'||cmd==='return'){
      send({kind:'fleet',action:cmd,ship:v.id});
      app.sail='';
    }
    redraw();
  }
  function aim(x:number,y:number){
    const v=selected(),action=app.sail;
    if(!v)return;
    if(!action)return notice('Choose a ship order first.');
    if(action==='land'){
      const why=landingWhy(s,v,x,y);
      if(why)return notice(why);
    }else{
      const origin=action==='trade'?getB(s,v.home):v;
      const path=origin&&waterRoute(s,origin,x,y);
      if(!path)return notice('Choose connected water.');
      if(action==='trade' && path.length<TRADE_MIN)return notice('Choose a fare at least 3 steps from home.');
      if(action==='patrol' && !path.length)return notice('Choose another tile to patrol.');
    }
    send({kind:'fleet',action,ship:v.id,x,y});
    orderMark(x+.5,y+.5,'move');
    app.sail='';
  }
  function update(){
    if(!app.ship)return false;
    const v=selected();
    if(!v){reset();notice('Ship lost.');return true}
    if(app.sail==='land'&&!v.passenger)app.sail='';
    if(key(v)!==barKey)return true;
    if(lastTick!==s.tick){
      lastTick=s.tick;
      set(hud,'hp',health(v));set(hud,'tip',tip(v));
    }
    return false;
  }
  return {sheet,refresh,reset,active:()=>!!app.ship,bar,handle,pick,aim,update};
}
