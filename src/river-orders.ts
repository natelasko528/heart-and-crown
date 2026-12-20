import { SHIPS, orderShip, type Ship } from './sim/navy';
import { U } from './sim/data';
import type { State } from './sim/sim';
import { CAPACITY, cancelConvoy, commandStation, convoyPartners, convoyShips, ferryRoster, setFormation, squadrons, startConvoy, turnCutter, wing, withheld } from './sim/river-orders';
import './river-orders.css';

const friendly = (s:State,id:number) => s.ships?.find(v=>v.id===id && !v.owner && v.hp>0);
const name = (v:Ship) => (v.type==='cutter'?'Cutter':'Barge')+' '+v.id;
const shape={wake:'Column',wedge:'Wedge',line:'Line',escort:'Escort'};
export function shipNotice(s:State,v:Ship) {
  if(withheld(s,v)) return 'Blockade · cargo held';
  if(v.convoy) return 'Convoy · '+v.convoy.delivered+' ashore';
  if(v.broadside && s.time-(v.shot??0)<1.2) return 'Broadside · '+v.broadside;
  if(v.station) return shape[v.station.role]+' · following '+v.station.lead;
  return '';
}
export function fleetRow(v:Ship,card:string) {
  return `<div class="fleet-pair">${card}<button class="river-btn" data-a="helm:open,${v.id}" aria-label="Orders for ${name(v)}">Orders<br>№ ${v.id}</button></div>`;
}
export function riverCommand(s:State,action:string,id:number,values:string[]) {
  const v=friendly(s,id);
  if(!v || s.multiplayer) return 'Ship unavailable.';
  const other=friendly(s,+values[0]);
  if(action==='hold') return v.convoy?cancelConvoy(s,v):orderShip(s,v,'hold');
  if(action==='turn') return turnCutter(s,v,values[0]==='right');
  if(action==='ferry') {
    const paired=values[0]==='group';
    const partners=paired?(values[1]??'').split('.').map(Number):[];
    return startConvoy(s,v,values.slice(paired?2:0).map(Number),partners);
  }
  if(action==='formation') {
    const role=squadrons.find(t=>t===values[0]);
    if(role) return setFormation(s,v,role);
  }
  if(other && action==='escort') return commandStation(s,other,v,'escort');
  if(other && action==='join') return commandStation(s,v,other,'wake');
  if(other && action==='release' && other.station?.lead===v.id) return orderShip(s,other,'hold');
  return 'Orders changed. Check the current fleet.';
}

export function helmSheet(s:State,id:number) {
  const v=friendly(s,id);
  if(!v || s.multiplayer) return '<p>This ship is unavailable.</p>';
  const roster=(s.ships??[]).filter(ship=>ship!==v && !ship.owner && ship.hp>0);
  const squad=wing(s,v);
  const button=(action:string,text:string,arg='',checked?:boolean,disabled=false) =>
    `<button class="river-btn" data-a="helm:${action},${id}${arg?','+arg:''}" ${checked===undefined?'':'aria-pressed="'+checked+'"'} ${disabled?'disabled':''}>${text}</button>`;
  const status=shipNotice(s,v);
  const order = `<div class="helm-row"><button class="river-btn" data-a="ship:${id}">Find ship ›</button>${button('hold',v.station?'Detach':v.convoy?'End convoy':'Hold')}</div>`;
  const lead=v.station && friendly(s,v.station.lead);
  const top=`<h3>${name(v)} · ${Math.ceil(v.hp/v.maxHp*100)}% hull</h3>${status?'<p><b>'+status+'</b></p>':''}${order}`;
  if(lead)return `<section class="helm">${top}<p>Direct orders to this ship end its assignment.</p>
    <button class="river-btn" data-a="helm:open,${lead.id}">Command ${name(lead)} ›</button></section>`;
  let special='';
  if(v.type==='barge') {
    const q=v.convoy;
    if(q) {
      const group=convoyShips(s,v);
      const waiting=group.reduce((n,o)=>n+o.convoy!.pending.length,0);
      special=`<p>${q.standby?'Standing by for the other barges.':q.returning?'Returning to collect troops.':q.goal===undefined?'Once aboard, choose Land and tap a shore.':'Ferrying troops.'} ${waiting} waiting.</p>
        ${group.length>1?'<p>Crossing together · '+group.map(name).join(', ')+'. One landing guides them all.</p>':''}
        <p>End convoy stops all participating barges. Troops already aboard stay aboard.</p>`;
    } else {
      const crew=ferryRoster(s,v);
      const partners=convoyPartners(s,v,crew).map(m=>m.ship);
      const ids=crew.map(c=>c.id).join(',');
      const list=crew.map(c=>U[c.type].name).join(', ');
      special=`<h3>Ferry convoy</h3>${v.passenger || v.pickup || v.cargo ? '<p>Finish this crossing or delivery first.</p>' : `
        <p>Gather two or more idle companies within six tiles of the barge. Choose the landing once. Each barge returns for waiting troops.</p>
        ${list?'<p><b>Ready</b> · '+list+'</p>':''}
        ${partners.length?`<p>Idle partners · ${partners.map(name).join(', ')}</p>`:''}
        <div class="helm-row">
          ${partners.length?button('ferry','Send '+crew.length+' companies on '+(partners.length+1)+' barges','group,'+partners.map(o=>o.id).join('.')+','+ids):''}
          ${button('ferry',crew.length<2?'Waiting for troops':'Ferry '+crew.length+' companies on this barge',ids,undefined,crew.length<2)}
        </div>
        ${v.order.kind==='trade'?'<p>Starting a convoy ends trade.</p>':''}`}`;
    }
  } else {
    const heading=['S','SE','E','NE','N','NW','W','SW'][(Math.round(v.heading*4/Math.PI)+8)%8];
    const held=v.order.kind==='hold';
    const barges=roster.filter(o=>o.type==='barge'&&!o.station);
    special=`<h3>Broadside · facing ${heading}</h3>
      <p>Attack ships within 30° of either side for 50% extra damage. Hold position to turn in place.</p>
      <div class="helm-row">${button('turn','↶ Left 90°','left',undefined,!held)}${button('turn','Right 90° ↷','right',undefined,!held)}</div>
      <p>A hostile cutter within two river steps of a harbor blocks trade payments until it leaves.</p>
      <h3>Escort a barge</h3>
      ${squad.length ? '<p>Release the squadron before taking escort duty.</p>' : barges.length ?
        '<div class="helm-options">'+barges.map(o=>button('escort','Guard '+name(o),String(o.id))).join('')+'</div>' : '<p>Launch a barge or detach one from a squadron.</p>'}`;
  }
  const formation=squad[0]?.station?.role;
  const members=roster.map(o=>{
    const inWing=squad.includes(o);
    const busy=!!(o.pickup || o.passenger || o.convoy || o.cargo || o.station && !inWing || s.ships?.some(a=>a.station?.lead===o.id));
    return button(inWing?'release':'join',(inWing?'− ':busy?'Busy · ':'+ ')+name(o),String(o.id),inWing,busy || !inWing && squad.length>=CAPACITY-1);
  }).join('');
  return `<section class="helm">${top}${special}
    <h3>Squadron · ${1+squad.length} / ${CAPACITY}</h3>
    <p>Choose followers, then move this leader. Followers leave their previous orders and close ranks in narrow channels.</p>
    <div class="helm-row">${squadrons.map(r=>button('formation',shape[r],r,formation===r,!squad.length)).join('')}</div>
    ${members?'<div class="helm-options">'+members+'</div>':'<p>Launch a second ship to form a squadron.</p>'}
    <button class="river-btn" data-a="ship:${id}">Command ${SHIPS[v.type].name.toLowerCase()} ›</button></section>`;
}
