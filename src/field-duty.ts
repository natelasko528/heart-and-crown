import { SUPPLY, U } from './sim/data';
import { getB, isDone, type Building, type Company, type State } from './sim/sim';
import { garrison, leaveTower, restCompany, resupply } from './sim/field-duty';
import { rank, ranks, SHOTS, foot, wear } from './sim/readiness';
import './field-duty.css';

export function readinessLabel(c:Company){
  const level=rank(c),strain=Math.round(c.fatigue??0);
  const xp=ranks[level]+(level?' +'+level*6+'%':'')+(level<2?' · '+(c.xp??0)+'/'+(level===0?80:200)+' XP':'');
  const energy=c.camped?'Resting':strain?'Fatigue '+strain+'%':'Fresh';
  const stock=c.type==='siege'?' · '+(c.ammo??SHOTS)+'/'+SHOTS+' shots'+(c.reload!==undefined?' · Reloading '+Math.max(1,Math.ceil(SUPPLY.reload-c.reload))+'s':''):'';
  return '<small class="readiness'+(wear(c)>.2||c.ammo===0?' tired':'')+'">'+xp+' · '+energy+stock+(c.billet?' · To tower':'')+'</small>';
}
const distance=(c:Company,b:Building)=>Math.hypot(c.x-b.x-.5,c.y-b.y-.5);
const slot=(s:State,b:Building)=>b.type==='tower'&&b.owner===0&&!b.garrison&&isDone(b)&&!s.companies.some(c=>c.billet===b.id);
function towerRow(b:Building){
  const g=b.garrison!;
  return `<div class="duty-crew"><span>${U[g.type].name} · Tower ${b.x+1}, ${b.y+1}${readinessLabel(g)}</span><button data-a="sortie:${b.id}">Exit tower</button></div>`;
}
export function towerDuty(s:State,b:Building){
  if(s.multiplayer||b.type!=='tower'||b.owner!==0||!isDone(b))return '';
  if(b.garrison)return '<section class="field-duty">'+towerRow(b)+'<small>Garrisoned · +50% base arrow damage</small></section>';
  const inbound=s.companies.find(c=>c.billet===b.id);
  const c=s.companies.filter(c=>!c.owner&&foot(c)&&c.order.kind==='hold'&&c.proj===undefined&&c.route===undefined&&!c.camped&&c.hp>0)
    .sort((a,d)=>distance(a,b)-distance(d,b))[0];
  const action=inbound?'Garrison on the way':c?`<button data-a="station:${b.id},${c.id}">Call nearest idle ${U[c.type].name.toLowerCase()}</button>`:'Select spearmen or archers in Army to send them here.';
  return '<section class="field-duty"><b>Garrison · +50% base arrow damage</b><small>One company takes shelter. If the tower falls, survivors lose 40% health.</small>'+action+'</section>';
}

export function fieldDuty(s:State,sel:Company[]){
  if(s.multiplayer)return '';
  const crews=s.buildings.filter(b=>!b.owner&&b.garrison).map(towerRow).join('');
  if(!crews&&!sel.length)return '';
  const actions=[];
  if(sel.some(c=>c.fatigue&&!c.camped))actions.push('<button data-a="encamp">Rest</button>');
  if(sel.some(c=>c.type==='siege'&&(c.ammo??SHOTS)<SHOTS))actions.push('<button data-a="rearm">Resupply</button>');
  if(sel.some(foot)&&s.buildings.some(b=>slot(s,b)))actions.push('<button data-a="station">Garrison nearest tower</button>');
  const note=sel.length?`<b>Field orders · ${sel.length} selected</b>
    <small>${sel.length===1?readinessLabel(sel[0]):'Veterans hit harder. Fatigue above 40% slows marching and weakens attacks.'}</small>
    ${actions.length?'<div class="duty-actions">'+actions.join('')+'</div>':''}
    <small>${sel.some(c=>c.type==='siege')?`Spearmen or archers beside a trebuchet reload it in ${SUPPLY.reload}s. A keep or barracks reloads at once. `:''}${sel.some(c=>c.fatigue)?'Rest recovers fatigue three times faster while safe.':''}</small>`:'';
  return '<section class="field-duty">'+note+crews+'</section>';
}

export function giveDuty(s:State,sel:Company[],action:string,arg?:string){
  if(s.multiplayer||s.over)return '';
  if(action==='sortie'){
    const b=getB(s,Number(arg));
    return b&&!b.owner&&leaveTower(s,b)?'Garrison back in the field.':'No garrison in this tower.';
  }
  if(action==='station'){
    const [towerId,companyId]=(arg??'').split(',').map(Number);
    const pool=arg?s.companies.filter(c=>c.id===companyId):sel;
    const slots=s.buildings.filter(b=>slot(s,b)&&(!arg||b.id===towerId));
    const choices=pool.filter(c=>!c.owner&&foot(c)).flatMap(c=>slots.map(b=>({c,b,d:distance(c,b)}))).sort((a,b)=>a.d-b.d);
    for(const {c,b} of choices)if(garrison(s,c,b))return U[c.type].name+' bound for tower '+(b.x+1)+', '+(b.y+1)+'.';
    return 'No available tower within reach.';
  }
  const resupplying=action==='rearm';
  const n=sel.filter(c=>!c.owner&&(resupplying?resupply(s,c):restCompany(s,c))).length;
  return resupplying?(n?'Returning to resupply · '+n:'No reachable supplies for this selection.'):
    (n?'Resting until fresh or attacked · '+n:'Rest once clear of the fighting.');
}
