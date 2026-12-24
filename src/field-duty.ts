import { wardens } from './sim/pursuit';
import { WATCH_TICKS, canSwear, swear, vows } from './sim/honors';
import { contests, bannerGoal, scores, surpassed, tally } from './sim/standards';
import { cart as delivery } from './sim/sites';
import { DT, SUPPLY, U } from './sim/data';
import { fmtTime, getB, isDone, type Building, type Company, type State } from './sim/sim';
import { escapeText } from './court';
import { useVillageCart, villageCart, garrison, leaveTower, restCompany, resupply } from './sim/field-duty';
import { rank, ranks, SHOTS, foot, wear } from './sim/readiness';
import './field-duty.css';

function serviceLine(c:Company){
  const h=c.honors;
  const origin=c.origin?'From '+escapeText(c.origin):'';
  const label=h?.name?escapeText(h.name):h?.oath?escapeText(h.oath.title):origin;
  const deeds=h?[h.wins?'Victories '+h.wins:'',h.beside?(h.beside===1&&h.first?'With '+escapeText(h.first.officer)+' 1':'With general '+h.beside):'',h.rescues?'Rescues '+h.rescues:'',h.defended?'Raids stopped '+h.defended:''].filter(Boolean):[];
  if(!label&&!deeds.length)return '';
  const flag=h?.name?`<span class="rank-silk" role="img" aria-label="${h.beside?'Veteran victorious beside the general':'Veteran'}">‹${h.beside?'<i>‹</i>':''}</span>`:'';
  return '<span class="company-honors">'+flag+(label?'<strong>'+label+'</strong>':'')+
    (deeds.length?'<small>'+deeds.join(' · ')+'</small>':'')+'</span>';
}
export function readinessLabel(c:Company,s?:State){
  const t=s?.standardTrial;
  const challenge=s&&t&&tally(c.honors,t.kind)>t.score&&c.honors?.name?
    '<small class="deed-holder">Record broken · '+escapeText(t.name)+' · '+tally(c.honors,t.kind)+' '+scores[t.kind]+'</small>':
    s&&t&&!surpassed(s)?'<small>Beat '+escapeText(t.name)+' · '+tally(c.honors,t.kind)+'/'+(t.score+1)+' '+scores[t.kind]+' · Banner at '+bannerGoal(t)+'</small>':'';
  const level=rank(c),strain=Math.round(c.fatigue??0);
  const xp=ranks[level]+(level?' +'+level*6+'%':'')+(level<2?' · '+(c.xp??0)+'/'+(level===0?80:200)+' XP':'');
  const energy=c.camped?'Resting':strain?'Fatigue '+strain+'%':'Fresh';
  const stock=c.type==='siege'?' · '+(c.ammo??SHOTS)+'/'+SHOTS+' shots'+(c.reload!==undefined?' · Reloading '+Math.max(1,Math.ceil(SUPPLY.reload-c.reload))+'s':''):'';
  const oath=c.honors?.oath;
  const promise=oath&&level<2?'<small>Oath · '+oath.kept+'/2 '+vows[oath.kind]+' deeds'+'</small>':'';
  return serviceLine(c)+promise+challenge+'<small class="readiness'+(wear(c)>.2||c.ammo===0?' tired':'')+'">'+xp+' · '+energy+stock+(c.billet?' · To tower':'')+'</small>';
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

function oathChoice(s:State,c:Company){
  const oath=c.honors?.oath;
  if(!oath&&!canSwear(s,c))return '';
  if(oath&&rank(c)===2)return '';
  const goals={away:'Win away from the general',beside:'Win within 4 tiles of the general',rescues:oath?.kept?'Stop a raid or recover a sack':'Guard a farm for 45s or stop a raid'};
  if(oath){
    const previous=s.priorDeeds?.[oath.kind];
    // Suggest a destination only after the player has uncovered it.
    const d=(v:{x:number;y:number})=>Math.hypot(c.x-v.x-.5,c.y-v.y-.5);
    const camp=s.camps?.filter(v=>v.kind==='camp'&&v.hp>0&&s.explored[v.y*s.w+v.x])
      .sort((a,b)=>d(a)-d(b))[0];
    const farm=oath.kind==='rescues'&&!oath.kept?s.buildings.filter(b=>b.owner===0&&b.type==='farm'&&b.hp>0&&isDone(b)).sort((a,b)=>d(a)-d(b))[0]:undefined;
    const guarding=c.order.kind==='guard'&&c.order.id&&getB(s,c.order.id)?.type==='farm';
    const post=farm&&!guarding&&wardens(s)===c?
      `<button id="watch-farm" data-a="watch-farm:${c.id},${farm.id}">Guard nearest farm</button>`:'';
    const opportunity=oath.kind==='rescues'?post:camp?
      `<button data-a="camp:${camp.id}" id="oath-camp">Show discovered camp · ${Math.ceil(d(camp))} tiles</button>`:
      '<button data-a="oath-scout" id="oath-scout">Send general to explore</button>';
    const tactics={
      away:'Scout a camp. Send the Vanguard to clear it while the general holds home.',
      beside:'Move the general beside this company before engaging the enemy.',
      rescues:oath.kept?'Use Send Wardens on a raid warning, or hit a band carrying stolen supplies.':
        `Farm watch · ${Math.ceil((WATCH_TICKS-(oath.watch??0))*DT)}s left. Stand within 2 tiles on guard. Recovering a sack also counts.`,
    };
    return `<section class="oath-choice sworn" role="status">
      <strong>✓ ${escapeText(oath.title)}</strong>
      <b>${goals[oath.kind]}</b>
      <span>${tactics[oath.kind]}</span>
      ${previous&&!oath.kept&&s.time<previous.at?`<small>Beat ${escapeText(previous.name)} · First deed before ${fmtTime(previous.at)}</small>`:''}
      <small>${oath.kept?'1 of 2 · One more deed for Veteran':'First deed → at least Seasoned. Earn 2 renown the first time you fulfil this role.'}</small>
      ${opportunity}
    </section>`;
  }
  const paths=contests.filter(key=>c.type!=='siege'||key!=='rescues').map(key=>`<button data-a="swear:${key},${c.id}">${vows[key]}${key===s.standardTrial?.kind?' · Annals':''}<small>${goals[key]}${s.priorDeeds?.[key]?' · Best '+fmtTime(s.priorDeeds[key]!.at):''}</small></button>`);
  return `<section class="oath-choice"><strong>Company oath · Choose one role for life ↓</strong><small>First deed → Seasoned · Second → Veteran</small>${paths.join('')}</section>`;
}

export function fieldDuty(s:State,sel:Company[]){
  const empty={html:'',priority:false};
  if(s.multiplayer)return empty;
  const crews=s.buildings.filter(b=>!b.owner&&b.garrison).map(towerRow).join('');
  if(!crews&&!sel.length)return empty;
  const actions=[];
  const cart=villageCart(s,sel);
  const spent=sel.length?s.sites?.find(v=>v.sk==='village'&&v.friend===0&&v.next!==undefined&&v.next>s.time+60.000001&&
    s.explored[v.y*s.w+v.x]&&sel.some(c=>Math.hypot(c.x-v.x-.5,c.y-v.y-.5)<=2)):undefined;
  let cost='';
  if(cart){
    const {gold,food}=delivery(s.kingdoms[0]);
    cost=`<small id="cart-cost">Give up ${escapeText(cart.village.name)}’s next delivery of ${gold} gold, ${food} food. Nothing leaves storage.</small>`;
    actions.push(`<button aria-describedby="cart-cost" data-a="provision:${cart.village.id}">Refresh now · ${cart.troops.length} ${cart.troops.length===1?"company":"companies"}</button>`);
  }
  if(sel.some(c=>c.fatigue&&!c.camped))actions.push('<button data-a="encamp">Rest'+(cart?'<small>Free</small>':'')+'</button>');
  // Repeated taps on Rest must never land on an expanded cart purchase.
  else if(cart)actions.push('<button disabled>Resting</button>');
  if(sel.some(c=>c.type==='siege'&&(c.ammo??SHOTS)<SHOTS))actions.push('<button data-a="rearm">Resupply</button>');
  if(sel.some(foot)&&s.buildings.some(b=>slot(s,b)))actions.push('<button data-a="station">Garrison nearest tower</button>');
  const village=cart?.village??spent;
  const oath=sel.length===1?oathChoice(s,sel[0]):'';
  const note=sel.length?`<b>Field orders · ${sel.length} selected</b>
    <small>${sel.length===1?readinessLabel(sel[0]):'Veterans hit harder. Fatigue above 40% slows marching and weakens attacks.'}</small>
    ${spent?`<small class="cart-paid" role="status">${escapeText(spent.name)} · Cart spent<br>Delivery skipped · Next in ${Math.ceil(spent.next!-s.time)}s</small>`:''}
    ${cost}
    ${actions.length?'<div class="duty-actions">'+actions.join('')+'</div>':''}
    <small>${sel.some(c=>c.type==='siege')?`Spearmen or archers beside a trebuchet reload it in ${SUPPLY.reload}s. A keep or barracks reloads at once. `:''}${sel.some(c=>c.fatigue)?'Rest clears fatigue 3× faster while safe.':''}</small>`:'';
  const tag=village?` data-village="${village.id}"`:'';
  return {html:`<section class="field-duty"${tag}>${note}${oath}${crews}</section>`,priority:!!village};
}

export function giveDuty(s:State,sel:Company[],action:string,arg?:string){
  if(s.multiplayer||s.over)return '';
  if(action==='swear'){
    const [kind,id]=(arg??'').split(',');
    const c=sel[0];
    return c&&sel.length===1&&c.id===Number(id)&&swear(s,c,kind)?c.honors!.oath!.title+' · Sworn to the Crown':'Choose one eligible company.';
  }
  if(action==='provision'){
    if(!villageCart(s,sel,Number(arg)))return 'No cart available. Tired troops must be nearby and clear of combat.';
    useVillageCart(s,sel,Number(arg));
    return ''; // The updated order shows the cost and next delivery inline.
  }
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
