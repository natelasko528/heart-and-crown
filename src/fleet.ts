import './fleet.css';
import { app, img } from './app';
import { type State, type Building, type Kingdom, costOfB, isDone } from './sim/sim';
import { type Ship, type ShipType, SHIPS, CUTTER_SIGHT, CHART_TARGET, chartCount, LONG_RUN, SURVEY_GRANT, launchWhy, shipCount, tradeRoute, surveyOptions, tradeForecast, nearestPassenger } from './sim/navy';
import { U, type Cost } from './sim/data';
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
  if(v.order.survey!==undefined)return 'Exploring';
  if(v.landing)return 'Landing troops';
  if(v.passenger)return U[v.passenger.type].name+' aboard';
  if(v.pickup)return 'Collecting troops';
  if(v.cargo)return `Returning · ${v.cargo} gold`;
  return ({hold:'Holding',move:'Underway',trade:'Trading',patrol:'On patrol',return:'Returning'})[v.order.kind];
}
export function vesselRow(v:Ship) {
  return `<button class="item fleet-row" id="ship-${v.id}" data-a="ship:${v.id}"><img src="${img(v.type)}" alt=""><span class="grow"><b>${SHIPS[v.type].name} · ${condition(v)}%</b><small>${activity(v)}${v.earned?' · '+v.earned+' gold delivered':''}</small></span>›</button>`;
}
function charter(s: State) {
  const count = chartCount(s);
  const intro = count === CHART_TARGET ? 'Trade charter earned' : `Chart ${CHART_TARGET} bends · ${count}/${CHART_TARGET}`;
  return `<p class="note chart-progress"><b>${intro}</b> · +1 gold per barge trip of ${LONG_RUN}+ steps each way.</p>`;
}
function surveyGrant(s: State) {
  return s.surveyGrant !== 'ready' ? '' : `<div class="survey-grant" role="group" aria-label="First survey. Choose one reward">
    <b>First survey<small>Choose one</small></b>
    ${(['stone','timber'] as const).map(r => `<button data-a="survey:${r}" id="grant-${r}">+${SURVEY_GRANT[r]} ${r}</button>`).join('')}
  </div>`;
}
export function fleetSheet(s:State,cost:CostHtml) {
  const k=s.kingdoms[0], docks=s.buildings.filter(b=>!b.owner && b.type==='harbor');
  const ships=s.ships?.filter(v=>!v.owner)??[];
  const build=`<button id="fleet-build" class="item fleet-row" data-a="build:harbor"><img src="${img('harbor')}" alt=""><span class="grow"><b>Build a harbor</b><small>Two berths</small></span>${cost(k,costOfB(s,k,'harbor'))}›</button>`;
  return `${surveyGrant(s)}<div class="fleet-list">${ships.map(vesselRow).join('')}${docks.map((b,i)=>`<button class="item fleet-row" data-a="dock:${b.id}"><img src="${img('harbor')}" alt=""><span class="grow"><b>Harbor ${i+1}</b><small>${!isDone(b)?Math.round(b.prog*100)+'% built':b.launch?SHIPS[b.launch.type].name+' in '+Math.ceil(b.launch.t)+'s':shipCount(s,b)+' of 2 berths in use'}</small></span>›</button>`).join('')}${build}</div>
    <p class="note">Cutter · ${SHIPS.cutter.cost.timber} timber + ${SHIPS.cutter.cost.gold} gold. ${s.surveyGrant ? 'Scout or patrol.' : 'First survey earns a supply grant.'}<br>Barge · ${SHIPS.barge.cost.timber} timber + ${SHIPS.barge.cost.gold} gold. Trade or carry troops.</p>${charter(s)}`;
}
export function harborPanel(s:State, b:Building, cost:CostHtml) {
  const k=s.kingdoms[0], count=shipCount(s,b);
  const launch=(type:ShipType)=>{
    const d=SHIPS[type], why=launchWhy(s,b,type);
    const route = type === 'barge' ? tradeRoute(s,b) : null;
    const benefit = type === 'cutter' ? `Scout · ${CUTTER_SIGHT} tile sight` : route?.gold ? `${route.gold} gold / ~${Math.ceil(route.seconds)}s` : 'Needs a trade route';
    return `<button class="item vessel-card" id="launch-${type}" data-a="launch:${type}" ${why?'disabled':''} title="${why||d.desc}">
      <img src="${img(type)}" alt=""><b>${d.name}</b>${cost(k,d.cost)}
      <span class="vessel-benefit">${benefit}</span>
      <small>${why||'Launch · '+d.time+'s'}</small></button>`;
  };
  const status=b.launch?`${SHIPS[b.launch.type].name} · ${Math.ceil(b.launch.t)}s`:count+' of 2 berths in use';
  return `<div class="kv"><b>Shipyard</b><span>${status}</span></div>
    ${b.launch?`<div class="bar"><u style="width:${100*(1-b.launch.t/SHIPS[b.launch.type].time)}%"></u></div>`:''}
    ${count<2?`<div class="shipyard">${launch('cutter')}${launch('barge')}</div>`:''}
    <div class="fleet-list">${(s.ships??[]).filter(v=>v.home===b.id).map(vesselRow).join('')}</div>
    ${charter(s)}<p class="note">Cutters start on patrol. Select Explore to scout one stretch. Barges trade or carry one company. Tap a barge to embark nearby troops. Troops aboard a sinking barge are lost.</p>`;
}
// Show the company we are about to move. Its ID rides on the button, so a
// changing nearest neighbour cannot redirect the player's tap mid-press.
function transportAction(s:State, v:Ship) {
  const aiming = app.sail === 'land';
  const company = v.passenger ?? (v.pickup ? s.companies.find(c=>c.id===v.pickup) :
    !v.cargo ? nearestPassenger(s,v) : undefined);
  const name = company ? U[company.type].name : 'Company';
  let command = 'embark', label = 'Embark', title = 'Troop transport', hint = 'Bring troops within 6 tiles.';
  if (v.passenger) {
    command = 'land';
    label = aiming ? 'Cancel' : v.landing ? 'Retarget' : 'Land';
    title = name + ' aboard';
    hint = aiming ? 'Tap a highlighted shore.' : v.landing ? (app.speed ? 'Sailing to the landing site.' : 'Tap Play to sail to shore.') : 'Choose where to disembark.';
  } else if (v.pickup) {
    command = 'cancel-pickup';
    label = 'Cancel';
    title = 'Collecting ' + name;
    hint = app.speed ? 'Meeting at the riverbank.' : 'Tap Play to board.';
  } else if (v.cargo) {
    hint = 'Return the gold before boarding.';
  } else if (company) {
    title = 'Nearest · ' + name;
    const gold = tradeForecast(s, v);
    hint = gold ? `Ends trade · ~${gold} gold per trip` : v.order.kind === 'trade' ? 'Ends this trade run.' : 'Meet on the nearest bank.';
  }
  return `<div class="transport">
    <img src="${img(company?.type ?? 'ui_army')}" alt="">
    <span id="transport-info"><b>${title}</b><small>${hint}</small></span>
    <button id="ship-${command}" data-a="sail:${command}" data-company="${company?.id ?? ''}"
      aria-describedby="transport-info" ${command === 'land' ? `aria-pressed="${aiming}"` : ''}>${label}</button>
  </div>`;
}
function scoutAction(s:State, v:Ship) {
  const sailing = v.order.survey !== undefined;
  const [trip, alt] = surveyOptions(s,v);
  const mapped = chartCount(s), charter = mapped > 0 && mapped < CHART_TARGET;
  const title = sailing ? 'Scouting the channel' : !trip ? 'Channel charted' :
    charter ? `Trade charter · ${mapped}/${CHART_TARGET}` : !mapped ? 'Scout for supplies' : 'Scout the next bend';
  const hint = sailing ? (app.speed ? 'Stops at the next vantage point.' : 'Tap Play to sail.') :
    trip ? `${trip.steps} step${trip.steps === 1 ? '' : 's'} · ~${trip.tiles} new tile${trip.tiles === 1 ? '' : 's'}` : 'No new tiles in reach.';
  if (trip && alt) {
    const bearing = (t:typeof trip) => {
      const angle = Math.atan2(t.y-Math.floor(v.y),t.x-Math.floor(v.x));
      return ['East','SE','South','SW','West','NW','North','NE'][(Math.round(angle*4/Math.PI)+8)%8];
    };
    const leg = (t:typeof trip, second=false) => {
      const choice = second && bearing(alt) === bearing(trip) ? 'Short run' : 'Explore ' + bearing(t);
      return `<button id="ship-${second?'alternate':'explore'}" data-a="sail:${second?'alternate':'explore'}">
        ${choice}<small>${t.steps} step${t.steps===1?'':'s'} · ~${t.tiles} tiles</small></button>`;
    };
    return `${surveyGrant(s)}<div class="survey-options">
      <span id="scout-info">${title}${charter ? ` · +1 gold on ${LONG_RUN}+ step trades` : ''}</span>
      ${leg(trip)}${leg(alt,true)}</div>`;
  }
  return `${surveyGrant(s)}<div class="transport scout${sailing?' underway':''}">
    <img src="${img('ord_scout')}" alt="">
    <span id="scout-info"><b>${title}</b><small>${hint}</small>${charter && !sailing && trip ? `<small>+1 gold on ${LONG_RUN}+ step trades</small>` : ''}</span>
    <button id="ship-explore" data-a="sail:explore" aria-describedby="scout-info" ${trip?'':'disabled'}>Explore</button>
  </div>`;
}
export function shipBar(s:State, v:Ship, icon:(label:string)=>string) {
  const hp=condition(v), trade=v.type==='barge';
  const command=(key:string,label:string,symbol:string)=>`<button data-a="sail:${key}" id="ship-${key}" aria-pressed="${app.sail===key}" ${key==='trade'&&(v.passenger||v.pickup)?'aria-disabled="true"':''}>${icon(symbol)}${label}</button>`;
  const tip=app.sail==='land'?'Choose a landing site':app.sail==='trade'?'Tap water 3+ steps from port':app.sail==='patrol'?'Tap patrol endpoint':app.sail?'Tap connected water':activity(v);
  const ready = !app.speed && (v.pickup || v.landing || v.order.survey !== undefined) && !app.sail;
  return `<div class="orders fleet-orders${ready?' ready-to-sail':''}">${trade?transportAction(s,v):scoutAction(s,v)}<div class="order-head">
    <button id="ship-focus" data-a="sail:focus" title="Center on ship">
      <img src="${img(v.type)}" alt=""><span class="unit-detail"><span class="unit-title"><b>${SHIPS[v.type].name}</b><strong>${hp}%</strong></span>
      <span class="unit-health" aria-hidden="true"><i class="${hp<30?'critical':'sound'}" style="width:${hp}%"></i></span><span>${tip}</span></span>
    </button>
    <button data-a="speed:t" id="cmd-pause" aria-label="${app.speed?'Pause':'Resume'}">${icon(app.speed?'pause':'play')}${app.speed?app.speed+'×':'Play'}</button>
    <button id="ship-x" data-a="desel" aria-label="Deselect ship">${icon('x')}Close</button></div>
    <div class="order-grid">${command('move','Move','amove')}${trade?command('trade','Trade','patrol'):command('patrol','Patrol','patrol')}${command('stop','Hold','stop')}${command('home','Return','recall')}
    <button id="ship-yard" data-a="dock:${v.home}">${icon('dock')}Harbor</button></div></div>`;
}
