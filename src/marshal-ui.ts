import { allowance, branches, currentOfficer, emptyBook, hasTrait, kit, traits, type Asset, type Branch, type RecordBook } from './sim/marshal';
import { officerRoster } from './sim/officers';
import { fmtTime, type State } from './sim/sim';
import './marshal.css';

export function commandLink(s:State){
  const b=s.generals![0].command??emptyBook();
  const points=allowance(s)-b.marshal-b.vanguard;
  return `<button data-hero="career" id="hero-career">Command school <span>${points?points+' point'+(points===1?'':'s')+' available':'Skills · Retinue'} ›</span></button>`;
}

export function commandSchool(s:State,notice=''){
  const h=s.generals![0], b:RecordBook=h.command??emptyBook(), id=currentOfficer(h);
  const service=b.service?.[id];
  const companion=s.standards?.beside;
  const bond=companion?.first?`<p id="service-bond"><b>${companion.name}</b> · First victory with ${companion.first.officer} at ${fmtTime(companion.first.at)}</p>`:'';
  const {current,candidates,captain}=officerRoster(s), staff=[current,...candidates,captain];
  const points=allowance(s)-b.marshal-b.vanguard, gold=s.kingdoms[0].res.gold;
  const tree=(branch:Branch,title:string)=>`<section><h3>${title}</h3>${branches[branch].map((skill,i)=>{
    const rank=i+1, learned=b[branch]>=rank, enabled=!!points&&b[branch]===i;
    return `<button id="school-${branch}-${rank}" data-hero="train-${branch}" ${enabled?'':'disabled'} class="${learned?'learned':''}">
      <b>${learned?'✓ Learned':i?'Tier II':'Tier I'}</b>${skill}</button>`;
  }).join('')}</section>`;
  const asset=(key:Asset)=>{
    const item=kit[key],holder=staff.find(p=>p.id===b[key]), mine=b[key]===id;
    const reason=mine?'Assigned':holder?'Transfer':item.cost+' gold';
    return `<div class="school-asset"><div><strong>${item.name}</strong><br>${item.effect}
      ${holder?`<br>With ${holder.name}`:''}</div>
      <button id="school-${key}" data-hero="train-${key}" ${mine||id==='captain'||!holder&&gold<item.cost?'disabled':''}>${reason}</button></div>`;
  };
  return `<article id="command-school">
    <div class="school-head"><button id="school-back" data-hero="council">‹ Back</button><strong>Command school</strong><span>${Math.floor(gold)} gold</span></div>
    ${service?`<h3>${current.name} · Service record</h3>
      <p id="hero-service">Victories ${service.wins} · In first person ${service.personal}<br>Last stands ${service.stands} · Rescues ${service.rescues}<br>Rival generals defeated ${service.rivals}</p>`:''}
    ${bond}
    <p role="status">${notice||'Choose your next skill. Each tier costs one point.'}</p>
    <h3>Realm training · ${points} available</h3>
    <p>Start with one point. Earn one each for advancing an age, personally recovering supplies, and clearing a camp or defeating five companies.</p>
    <div class="school-trees">${tree('marshal','Marshal')}${tree('vanguard','Vanguard')}</div>
    ${b.marshal||b.vanguard?`<button data-hero="train-reset" id="school-reset">Refund training points</button>`:''}
    <h3>${current.name} · Personal traits</h3>
    ${id==='captain'?'<p>Hire a general to earn personal traits and assign equipment.</p>':
      Object.entries(traits).map(([key,t])=>{
        const earned=hasTrait(s,h,key as keyof typeof traits);
        return `<p><b>${earned?'✓ ':''}${t.label}</b> · ${earned?'Earned':t.goal}<br>${t.effect}</p>`;
      }).join('')}
    <h3>Equipment &amp; retinue</h3>
    <p>Buy once. Transfer to the current general for free. The previous holder loses the benefit.</p>
    ${asset('sword')}${asset('retinue')}
  </article>`;
}

export const fieldActions=`<div id="hero-finesse" role="group" aria-label="Dodge and target lock">
  <button id="hero-lock" data-hero="lock" aria-pressed="false" title="Lock on or release · L"><span>Lock</span> <kbd>L</kbd></button>
  <button id="hero-switch" data-hero="switch" title="Select next visible enemy · Q">Next <kbd>Q</kbd></button>
  <button id="hero-dodge" data-hero="dodge" title="Dodge in the movement direction, or backstep · Shift">Dodge <kbd>Shift</kbd><small id="hero-energy"></small></button>
  <output id="hero-target"></output>
</div>`;
