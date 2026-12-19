import { fleetRow, shipNotice } from './river-orders';
import { blockaded, withheld } from './sim/river-orders';
import './fleet.css';
import { tradeChoices } from './trade';
import { app, img } from './app';
import { type State, type Building, type Kingdom, costOfB, isDone } from './sim/sim';
import { type Ship, type ShipType, landedCompany, paymentText, SHIPS, CUTTER_SIGHT, CHART_TARGET, chartCount, LONG_RUN, SURVEY_GRANT, launchWhy, shipCount, tradeRoute, tradeRun, surveyOffers, tradeForecast, nearestPassenger } from './sim/navy';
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
type Trade = ReturnType<typeof tradeRoute>;
const rate = (r:Trade) => `~${r.perMinute} gold/min`;
const tradeLoad = (r:Trade) => `${r.gold} gold${r.stone?' + '+r.stone+' stone':''}`;
function activity(v:Ship, run?:Trade) {
  if(v.order.survey!==undefined)return app.speed ? 'Exploring' : 'Route ready';
  if(v.landing)return app.speed ? 'Landing troops' : 'Landing planned';
  if(v.passenger)return U[v.passenger.type].name+' aboard';
  if(v.pickup)return app.speed ? 'Collecting troops' : 'Pickup planned';
  if(v.cargo && v.stoneCargo)return `${v.cargo} gold + ${v.stoneCargo} stone aboard`;
  if(v.cargo)return `${v.order.kind==='hold'?'Holding':v.order.kind==='move'?'Moving':'Returning'} · ${v.cargo} gold`;
  if(run?.gold)return `Trading · ${rate(run)}`;
  return ({hold:'Holding',move:'Underway',trade:'Trading',patrol:'On patrol',return:'Returning'})[v.order.kind];
}
export function vesselRow(v:Ship) {
  const run = app.s && !withheld(app.s,v) && tradeRun(app.s,v);
  const notice=app.s && shipNotice(app.s,v);
  const trade=run && run.gold ? `<small>${rate(run)} · ${tradeLoad(run)} / ${run.seconds}s</small>` : '';
  const receipt=v.receipt;
  const paid=receipt ? `<small class="last-cargo">Last trip <b>+${receipt.gold} gold${receipt.stone?' · +'+receipt.stone+' stone':''}</b></small>` : '';
  const ledger=v.earned ? `<small>${v.earned} gold${v.stoneEarned?' · '+v.stoneEarned+' stone':''} delivered</small>` : '';
  const heading=`${SHIPS[v.type].name} · ${condition(v)}%`;
  const state=notice ? '<small>'+notice+'</small>' : run && v.type==='barge' ? '' : `<small>${activity(v)}</small>`;
  return `<button class="item fleet-row" id="ship-${v.id}" data-a="ship:${v.id}"><img src="${img(v.type)}" alt=""><span class="grow"><b>${heading}</b>${state}${trade}${paid}${ledger}</span>›</button>`;

}
function charter(s: State) {
  const count = chartCount(s);
  const intro = count === CHART_TARGET ? 'Trade charter earned' : `Chart ${CHART_TARGET} bends · ${count}/${CHART_TARGET}`;
  return `<p class="note chart-progress"><b>${intro}</b> · +1 gold per barge trip of ${LONG_RUN}+ steps each way.${count < CHART_TARGET ? '<br>Your first three charts earn gold or timber. If stores are full, the crew sells the timber.' : ''}</p>`;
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
  return `${surveyGrant(s)}<div class="fleet-list">${ships.map(v=>fleetRow(v,vesselRow(v))).join('')}${docks.map((b,i)=>`<button class="item fleet-row" data-a="dock:${b.id}"><img src="${img('harbor')}" alt=""><span class="grow"><b>Harbor ${i+1}</b><small>${!isDone(b)?Math.round(b.prog*100)+'% built':blockaded(s,b)?'Blockade · trade suspended':b.launch?SHIPS[b.launch.type].name+' in '+Math.ceil(b.launch.t)+'s':shipCount(s,b)+' of 2 berths in use'}</small></span>›</button>`).join('')}${build}</div>
    <p class="note">Cutter · ${SHIPS.cutter.cost.timber} timber + ${SHIPS.cutter.cost.gold} gold. ${s.surveyGrant ? 'Scout or patrol.' : 'First survey earns a supply grant.'}<br>Barge · ${SHIPS.barge.cost.timber} timber + ${SHIPS.barge.cost.gold} gold. Trade or carry troops.</p>${charter(s)}`;
}
export function harborPanel(s:State, b:Building, cost:CostHtml) {
  const k=s.kingdoms[0], count=shipCount(s,b), charts=chartCount(s);
  const berthed = (s.ships??[]).filter(v=>v.home===b.id);
  const vessel = berthed.length === 1 ? berthed[0] : null;
  const shortcut = vessel ? `<button class="yard-ship" data-a="ship:${vessel.id}" aria-label="Locate ${SHIPS[vessel.type].name}, ${condition(vessel)}% hull, ${activity(vessel)}">
    <b>${vessel.type==='cutter'?'Cutter':'Barge'} · ${condition(vessel)}%</b><small>${activity(vessel)} ›</small></button>` : '';
  const route = count<2 ? tradeRoute(s,b) : undefined;
  const launch=(type:ShipType)=>{
    const d=SHIPS[type], why=launchWhy(s,b,type);
    const benefit = type === 'cutter' ? `Sight · ${CUTTER_SIGHT} tiles` : route?.gold ? rate(route) : 'Needs a trade route';
    const guide = type === 'cutter' ? 'Tap cutter, pick a route' : route?.gold ? `${route.gold} gold · ${route.seconds}s round trip` : 'Scout from this harbor';
    return `<button class="item vessel-card" id="launch-${type}" data-a="launch:${type}" ${why?'disabled':''} title="${why||d.desc}">
      <img src="${img(type)}" alt=""><b>${d.name}</b>${cost(k,d.cost)}
      <span class="vessel-benefit">${benefit}<span class="vessel-guide">${guide}</span></span>
      <small class="launch-action">${b.launch ? 'Shipyard busy' : why || `Launch ${type} · ${d.time}s`}</small></button>`;
  };
  const status = b.launch ? `${b.launch.type === 'cutter' ? 'Cutter' : 'Barge'} · ${Math.ceil(b.launch.t)}s` : `${count}/2 berths`;
  const earned = charts === CHART_TARGET;
  const progress = earned ? 'Charter earned<span aria-hidden="true"> ·</span>' : `Charts ${charts}/${CHART_TARGET} →`;
  const terms = earned ? `<b>Trade charter earned.</b> 12+ steps bring stone. Full stores sell 4 stone for 1 gold.` :
    `Scout ${CHART_TARGET} bends to earn a charter. Each pays gold or timber. Full stores sell the timber.`;
  return `${blockaded(s,b)?'<p class="fleet-blockade">Blockade. Drive hostile cutters more than two river steps away to resume payments.</p>':''}<div class="kv yard-heading${earned ? ' chartered' : ''}">${shortcut}<span>${status}</span><b><span>${progress}</span> +1 gold on ${LONG_RUN}+ steps</b></div>
    ${b.launch?`<div class="bar"><u style="width:${100*(1-b.launch.t/SHIPS[b.launch.type].time)}%"></u></div>`:''}
    ${count<2?`<div class="shipyard">${launch('cutter')}${launch('barge')}</div>`:''}
    <div class="fleet-list">${berthed.map(vesselRow).join('')}</div>
    <div class="yard-notes">${terms}<br>Tap a barge to ferry one nearby company. If it sinks, the troops are lost.</div>`;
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
    const next=tradeRun(s,v);
    title=next ? `Next · ${next.steps} steps` : 'Cargo aboard';
    hint=next ? `${tradeLoad(next)} / ${next.seconds}s · ${rate(next)}` : 'Return to port to deliver the gold.';
    label=next ? 'Change' : 'Deliver'; command=next ? 'trade' : 'home';
  } else if (v.order.kind==='trade' && !company && !app.sail) {
    const run=tradeRun(s,v);
    if(run?.gold){
      title=tradeLoad(run)+' per trip';
      hint=run.steps+' steps · '+run.seconds+'s round trip';
      label='Change';
      command='trade';
    }
  } else if (company) {
    title = 'Nearest · ' + name;
    const gold = tradeForecast(s, v);
    const freight = tradeRun(s,v);
    hint = freight?.stone ? `Ends ${tradeLoad(freight)} per trip` : gold ? `Ends trade · ~${gold} gold per trip` : v.order.kind === 'trade' ? 'Ends this trade run.' : 'Meet on the nearest bank.';
  }
  const landed=landedCompany(s,v);
  if (landed && !app.sail) {
    title=landed+' ashore';
    hint=company?'Next aboard · '+name:'Tap the troops to command.';
  }
  if(v.convoy?.returning) {
    title='Convoy · '+v.convoy.delivered+' ashore';hint='Returning for '+v.convoy.pending.length+' more.';
    command='stop'; label='Stop';
  }
  if(withheld(s,v)) {title='Blockade · cargo held';hint='Drive off hostile cutters.'}
  return `<div class="transport">
    <img src="${img(v.cargo||command==='trade'?'barge':company?.type ?? 'ui_army')}" alt="">
    <span id="transport-info"><b>${title}</b><small>${hint}</small></span>
    <button id="ship-${v.convoy?.returning?'convoy-stop':v.cargo||command==='trade'?'cargo':command}" data-a="sail:${command}" data-company="${company?.id ?? ''}"
      aria-describedby="transport-info" ${command === 'land' ? `aria-pressed="${aiming}"` : ''}>${label}</button>
  </div>`;
}
const showRoutes = new WeakSet<State>();
export function surveyPanel(s:State,routes:boolean) {
  if (routes) showRoutes.add(s);
  else showRoutes.delete(s);
}
function scoutAction(s:State, v:Ship) {
  // The first reward and the next outbound course are separate choices.
  // At short phone heights share the space without forcing a claim.
  const compact=s.surveyGrant==='ready' && innerWidth<600 && innerHeight<690;
  if (compact && !showRoutes.has(s) && v.order.kind==='hold') {
    return surveyGrant(s) + '<button class="grant-toggle" data-a="charts:routes">Choose later · See routes ›</button>';
  }
  const reward=compact
    ? '<button class="grant-toggle" data-a="charts:reward">Choose survey reward ›</button>'
    : surveyGrant(s);
  const sailing = v.order.survey !== undefined;
  if (sailing) {
    // Quote the original order. Current fog may have changed since departure.
    const {bearing,contract,exposure,survey}=v.order;
    const point=bearing!==undefined && Number.isInteger(bearing) && bearing>=0 && bearing<8
      ? ['East','SE','South','SW','West','NW','North','NE'][bearing] : 'Survey';
    const pay=contract && paymentText(contract);
    const risk=exposure==='Ambush risk' || exposure==='In enemy range' || exposure==='In view' ? exposure : '';
    return `${reward}<div class="scout underway voyage-ticket">
      <img src="${img('ord_scout')}" alt="">
      <div id="scout-info"><b>${point}${pay?' · '+pay:''}</b>
      <small><span>~${Number(survey)} new tiles</span> · <span>${app.speed?'Sailing':'Tap Play'}</span></small></div>
      ${risk?`<span class="exposure ${risk==='In enemy range'?'danger':risk==='Ambush risk'?'caution':''}">${risk}</span>`:''}
    </div>`;
  }
  const [trip, alt] = surveyOffers(s,v);
  const mapped = chartCount(s), charter = mapped > 0 && mapped < CHART_TARGET;
  const title = !trip ? 'Channel charted' :
    charter ? `Trade charter · ${mapped}/${CHART_TARGET}` : !mapped ? 'Scout for supplies' : 'Charter earned';
  const hint = trip ? `${trip.steps} step${trip.steps === 1 ? '' : 's'} · ~${trip.tiles} new tile${trip.tiles === 1 ? '' : 's'}` : 'No new tiles in reach.';
  const warning = (t:typeof trip) => {
    const level = t.exposure === 'In enemy range' ? 'danger' : t.exposure === 'Ambush risk' ? 'caution' : '';
    return `<small class="exposure ${level}">${t.exposure}</small>`;
  };
  if (trip && alt) {
    const bearing = (t:typeof trip) => {
      const angle = Math.atan2(t.y-Math.floor(v.y),t.x-Math.floor(v.x));
      return ['East','SE','South','SW','West','NW','North','NE'][(Math.round(angle*4/Math.PI)+8)%8];
    };
    const leg = (t:typeof trip, second=false) => {
      const dir = bearing(t);
      const name = second && dir === bearing(trip) ? 'Near' : dir;
      const label = t.pay ? `${name} · ${t.pay}` : 'Explore ' + (name === 'Near' ? 'nearby' : dir);
      return `<button id="ship-${second?'alternate':'explore'}" data-a="sail:${second?'alternate':'explore'}"
        data-survey="${t.ticket}" aria-describedby="scout-info">${label}
        <small>${t.steps} step${t.steps===1?'':'s'} · ~${t.tiles} new tiles</small>${warning(t)}</button>`;
    };
    return `${reward}<div class="survey-options">
      <span id="scout-info">${title}${mapped ? ` · +1 gold on ${LONG_RUN}+ step trades` : ''}</span>
      ${leg(trip)}${leg(alt,true)}</div>`;
  }
  return `${reward}<div class="transport scout">
    <img src="${img('ord_scout')}" alt="">
    <span id="scout-info"><b>${title}${trip?.pay ? ' · ' + trip.pay : ''}</b><small>${hint}</small>${trip ? warning(trip) : ''}${charter && trip ? `<small>+1 gold on ${LONG_RUN}+ step trades</small>` : ''}</span>
    <button id="ship-explore" data-a="sail:explore" data-survey="${trip?.ticket ?? ''}" aria-describedby="scout-info" ${trip?'':'disabled'}>Explore</button>
  </div>`;
}
// Cache panel bounds on HUD refresh. On a wide map the bottom container
// spans the full side column, including open water above the orders.
export function measureTradePanels() {
  const map = document.getElementById('c')!.getBoundingClientRect();
  const panels = document.querySelectorAll('#cmd, #nav, #float > *, #orbit, #event, #mis, #tut.on, #toasts > *');
  app.tradePanels.length = 0;
  for (const el of panels) {
    const r = el.getBoundingClientRect();
    if (r.width && r.height) app.tradePanels.push({
      left:r.left-map.left, right:r.right-map.left, top:r.top-map.top, bottom:r.bottom-map.top
    });
  }
}
function tradeMenu(s: State,v: Ship) {
  const {best,bulk}=tradeChoices(s,v);
  const n=CHART_TARGET-chartCount(s);
  const legend=n ? `12 steps pay +1, 18 pay +2 · ${n} charts to charter` : `Double rings earn +1 at ${LONG_RUN}+ steps`;
  const option=(route:NonNullable<typeof best>, large=false)=>{
    const id=large?'bulk':'best';
    const label=large?'Largest load':'Best rate';
    return `<button id="ship-${id}" data-a="best-run:${id}" data-route="${route.x},${route.y},${route.gold}"
      aria-label="${label}. ${route.danger?'In enemy range. ':''}Set ${route.steps}-step route · ${tradeLoad(route)} every ${route.seconds} seconds · ${rate(route)}">
      <b>${label}</b>
      ${route.danger?'<span class="exposure danger">In enemy range</span>':''}
      <span>${route.steps} steps · ${route.gold} gold</span>
      <strong>${rate(route)}</strong>
      <small>${route.seconds}s${bulk?.stone ? ` · <span class="cargo-extra">${route.stone?'+'+route.stone+' stone/trip':'Gold only'}</span>` : ' per trip'}</small></button>`;
  };
  return `<div class="trade-plan">
    <div><b>Set a trade route</b> · Map shows gold per trip<br>${legend}</div>
    ${best?option(best):'<div>Explore beyond your port first.</div>'}
    ${bulk?option(bulk,true):''}
  </div>`;
}
export function shipBar(s:State, v:Ship, icon:(label:string)=>string) {
  const hp=condition(v), trade=v.type==='barge', planning=app.sail==='trade';
  const command=(key:string,label:string,symbol:string)=>`<button data-a="sail:${key}" id="ship-${key}" aria-pressed="${app.sail===key}" ${key==='trade'&&(v.passenger||v.pickup)?'aria-disabled="true"':''}>${icon(symbol)}${label}</button>`;
  const cargo=v.cargo+(v.stoneCargo ? ' gold + '+v.stoneCargo+' stone' : ' gold');
  const tip=app.sail==='land'?'Choose a landing site':planning?(v.cargo ? `${cargo} returns first` : 'Tap a numbered tile'):app.sail==='patrol'?'Tap patrol endpoint':app.sail?'Tap connected water':shipNotice(s,v)||activity(v, tradeRun(s,v));
  const ready = !app.speed && (v.pickup || v.landing || v.order.survey !== undefined) && !app.sail;
  const orders=planning ? '' : `<div class="order-grid">${command('move','Move','amove')}${trade?command('trade','Trade','patrol'):command('patrol','Patrol','patrol')}${command('stop','Hold','stop')}${command('home','Return','recall')}
    <button id="ship-yard" data-a="dock:${v.home}">${icon('dock')}Harbor</button></div>`;
  return `<div class="orders fleet-orders${v.order.kind==='trade'?' trading':''}${ready?' ready-to-sail':''}">${planning?tradeMenu(s,v):trade?transportAction(s,v):scoutAction(s,v)}<div class="order-head">
    <button id="ship-focus" data-a="sail:focus" title="Center on ship">
      <img src="${img(v.type)}" alt=""><span class="unit-detail"><span class="unit-title"><b>${SHIPS[v.type].name}</b><strong>${hp}%</strong></span>
      <span class="unit-health" aria-hidden="true"><i class="${hp<30?'critical':'sound'}" style="width:${hp}%"></i></span><span>${tip}</span></span>
    </button>
    ${planning ? `<button id="ship-trade" data-a="sail:trade" aria-label="Cancel route selection">${icon('patrol')}Cancel</button>` : ''}
    <button data-a="speed:t" id="cmd-pause" aria-label="${app.speed?'Pause':'Resume'}">${icon(app.speed?'pause':'play')}${app.speed?app.speed+'×':'Play'}</button>
    <button id="ship-x" data-a="desel" aria-label="Deselect ship">${icon('x')}Close</button></div>
    ${orders}</div>`;
}
