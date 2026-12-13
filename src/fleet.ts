import './fleet.css';
import { app, img } from './app';
import { type State, type Building, type Kingdom, costOfB, isDone } from './sim/sim';
import { type Ship, type ShipType, SHIPS, launchWhy, shipCount } from './sim/navy';
import type { Cost } from './sim/data';
import { battleTime } from './world/time';
import { shipPose } from './world/river-motion';

type CostHtml = (k: Kingdom, cost: Cost) => string;
export function clearShip() {
  app.ship = 0;
  app.sail = '';
}
export function selectedShip(s:State) {
  return s.ships?.find(v => app.ship === v.id && !v.owner && v.hp>0);
}
export function shipAt(s:State, x:number, y:number, visible:(s:State,x:number,y:number)=>boolean) {
  let best: Ship | undefined, range=.53;
  for(const v of s.ships??[]){
    if(v.owner && !visible(s,Math.floor(v.x),Math.floor(v.y)))continue;
    const pose=shipPose(s,v,battleTime(s));
    const d=Math.min(Math.hypot(pose.x-x,pose.y-y),Math.hypot(v.x-x,v.y-y));
    if(d<range){best=v; range=d;}
  }
  return best;
}
const condition=(v:Ship)=>Math.max(0,Math.round(v.hp/v.maxHp*100));
function activity(v:Ship) {
  if(v.cargo)return `Returning · ${v.cargo} gold`;
  return ({hold:'Holding',move:'Underway',trade:'Trading',patrol:'On patrol',return:'Returning'})[v.order.kind];
}
function vesselRow(v:Ship) {
  return `<button class="item fleet-row" id="ship-${v.id}" data-a="ship:${v.id}"><img src="${img(v.type)}" alt=""><span class="grow"><b>${SHIPS[v.type].name} · ${condition(v)}%</b><small>${activity(v)}${v.earned?' · '+v.earned+' gold delivered':''}</small></span>›</button>`;
}
export function fleetSheet(s:State,cost:CostHtml) {
  const k=s.kingdoms[0], docks=s.buildings.filter(b=>!b.owner && b.type==='harbor');
  const ships=s.ships?.filter(v=>!v.owner)??[];
  const build=`<button id="fleet-build" class="item fleet-row" data-a="build:harbor"><img src="${img('harbor')}" alt=""><span class="grow"><b>Build a harbor</b>${cost(k,costOfB(s,k,'harbor'))}</span>›</button>`;
  return `<div class="fleet-list">${ships.map(vesselRow).join('')}${docks.map((b,i)=>`<button class="item fleet-row" data-a="dock:${b.id}"><img src="${img('harbor')}" alt=""><span class="grow"><b>Harbor ${i+1}</b><small>${!isDone(b)?Math.round(b.prog*100)+'% built':b.launch?SHIPS[b.launch.type].name+' in '+Math.ceil(b.launch.t)+'s':shipCount(s,b)+' of 2 berths in use'}</small></span>›</button>`).join('')}${build}</div>
    <p class="note">Choose river water next to a bank in your lands. Each harbor supports two vessels. Cutters scout and patrol. Barges earn gold when they return home.</p>`;
}
export function harborPanel(s:State, b:Building, cost:CostHtml) {
  const k=s.kingdoms[0], count=shipCount(s,b);
  const launch=(type:ShipType)=>{
    const d=SHIPS[type], why=launchWhy(s,b,type);
    return `<button class="item vessel-card" id="launch-${type}" data-a="launch:${type}" ${why?'disabled':''} title="${why||d.desc}">
      <img src="${img(type)}" alt=""><b>${d.name}</b>${cost(k,d.cost)}
      <small>${why||'Launch · '+d.time+'s'}</small></button>`;
  };
  const status=b.launch?`${SHIPS[b.launch.type].name} · ${Math.ceil(b.launch.t)}s`:count+' of 2 berths in use';
  return `<div class="kv"><b>Shipyard</b><span>${status}</span></div>
    ${b.launch?`<div class="bar"><u style="width:${100*(1-b.launch.t/SHIPS[b.launch.type].time)}%"></u></div>`:''}
    ${count<2?`<div class="shipyard">${launch('cutter')}${launch('barge')}</div>`:''}
    <div class="fleet-list">${(s.ships??[]).filter(v=>v.home===b.id).map(vesselRow).join('')}</div>
    <p class="note">Cutters patrol automatically and engage hostile forces. Barges trade along explored rivers and deliver gold on return. Tap a vessel to change its route.</p>`;
}
export function shipBar(v:Ship, icon:(label:string)=>string) {
  const hp=condition(v), trade=v.type==='barge';
  const command=(key:string,label:string,symbol:string)=>`<button data-a="sail:${key}" id="ship-${key}" aria-pressed="${app.sail===key}">${icon(symbol)}${label}</button>`;
  const tip=app.sail==='trade'?'Tap water 3+ steps from port':app.sail==='patrol'?'Tap patrol endpoint':app.sail?'Tap connected water':activity(v);
  return `<div class="orders fleet-orders"><div class="order-head">
    <button id="ship-focus" data-a="sail:focus" title="Center on ship">
      <img src="${img(v.type)}" alt=""><span class="unit-detail"><span class="unit-title"><b>${SHIPS[v.type].name}</b><strong>${hp}%</strong></span>
      <span class="unit-health" aria-hidden="true"><i class="${hp<30?'critical':'sound'}" style="width:${hp}%"></i></span><span>${tip}</span></span>
    </button>
    <button data-a="speed:t" id="cmd-pause" aria-label="${app.speed?'Pause':'Resume'}">${icon(app.speed?'pause':'play')}${app.speed?app.speed+'×':'Play'}</button>
    <button id="ship-x" data-a="desel" aria-label="Deselect ship">${icon('x')}Close</button></div>
    <div class="order-grid">${command('move','Move','amove')}${trade?command('trade','Trade','patrol'):command('patrol','Patrol','patrol')}${command('stop','Hold','stop')}${command('home','Return','recall')}
    <button id="ship-yard" data-a="dock:${v.home}">${icon('dock')}Harbor</button></div></div>`;
}
