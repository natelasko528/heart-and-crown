import './saga.css';
import { img } from './app';
import { escapeText } from './court';
import { STYLES } from './sim/data';
import { met, mood } from './sim/diplo';
import { fmtTime, type State } from './sim/sim';
import { sagaBrief, sagaView, type SagaView, type SagaTask } from './sim/saga';
import { councilPost } from './saga-council';
import { SAGA_TITLE as book } from './sim/saga-story';

const esc = (v:unknown) => escapeText(v).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const picture = (art:string) => img(/^(?:ev|saga|screen)_[a-z_]+$/.test(art) ? art : 'saga_bell');
const words = (text:string) => text.trim().split(/\n+/).map(t=>`<p>${esc(t)}</p>`).join('');
const relationship:Record<string,[string,string]> = {
  unknown:['Unmet','Send scouts to find this court. A trade pact or a friendly marriage will secure your first alliance and win the families’ trust.'],
  neutral:['In talks','A gift or a successful negotiation improves goodwill. Sign a trade pact in Realm to secure an ally.'],
  ally:['Allied','The other court will hear your witnesses. Keep its goodwill high to protect the pact. A broken alliance costs the families’ trust.'],
  broken:['Pact broken','The witnesses have gone into hiding. Rebuild goodwill and seek a fresh pact. The families still remember the breach.'],
  war:['At war','The other bank is closed. Negotiate peace in Realm or take another route through your investigation.'],
  fallen:['Keep fallen','You can still hear the families. Choose another course if your quest needs this court.'],
};

function invitation(s:State) {
  const v=sagaBrief(s);
  if(v.phase==='offer')return 'Kit found her name on the list of the dead.';
  if(v.phase==='ending')return 'Epilogue · Read your journal';
  const goal=v.phase==='council'?'Council turn':v.phase==='choice'?'A decision awaits':v.ready?'Quest ready':v.goal||'Your quest';
  return `Act ${v.act} · ${goal}`;
}

// The invitation is never a forced interstitial. A new reign still starts normally
// unless the player explicitly takes the story route from the briefing.
export function sagaInvite(s:State, from:'start'|'mission'|'menu'){
  const action = from==='menu' ? 'data-a="saga" id="menu-saga"' :
    from==='start' ? 'data-s="brief-saga" id="brief-saga"' : 'data-s="saga" id="mission-saga"';
  return `<button class="saga-invite" ${action}>
    <img src="${picture('saga_kit')}" alt="">
    <span><b>${book}</b><small>${esc(invitation(s))}</small></span>
    <strong>${from==='start'?'Start story':'Open'} ›</strong>
  </button>`;
}

export function sagaPin(s:State) {
  if(s.tut>=0)return '';
  const v=sagaBrief(s);
  if(v.phase==='offer' || v.phase==='ending')return '';
  const status=v.phase==='council'?'Ally':v.phase==='choice'?'Decide':v.ready?'Ready':'Quest';
  return `<button id="saga-pin" data-a="saga" class="${v.ready||v.phase!=='quest'?'lit':''}"
    title="${book} · ${esc(v.goal||status)} (K)" aria-label="${book}, act ${v.act}. ${status}. ${esc(v.goal||'')}" aria-keyshortcuts="K">
    <img src="${img('ui_letter')}" alt=""><b>${status}</b>
  </button>`;
}

function actLabel(v:SagaView) {
  return v.phase==='offer' ? 'A story in '+v.total+' acts' : v.phase==='ending' ? 'Epilogue' : `Act ${v.act} of ${v.total}`;
}
function hero(v:SagaView) {
  const offer=v.phase==='offer';
  const intro=offer && v.intro!==v.body && v.intro!==v.heading ? words(v.intro) : '';
  return `<article class="saga-reading">
    <div class="saga-view">
      <img src="${picture(v.art)}" alt="">
      <header>
        <div class="saga-overline">${actLabel(v)}</div>
        <h1>${esc(offer?v.title:v.heading)}</h1>
      </header>
    </div>
    <div class="saga-prose">
      ${v.recap?`<p class="saga-recap">${esc(v.recap)}</p>`:''}
      ${v.speaker?`<h2>${esc(v.speaker)}</h2>`:''}
      ${intro}${words(v.body)}
    </div>
  </article>`;
}

const stat = (n:number)=>String(Math.floor(n*10)/10);
function taskHtml(q:SagaTask, kind:'task'|'side'){
  const percent=Math.max(0,Math.min(100,100*q.now/Math.max(q.target,1)));
  const target = q.tile ? (q.ride ? 'Show destination' : 'Show on map') : q.tab ? 'Open ' + q.tab[0].toUpperCase() + q.tab.slice(1) : '';
  return `<section class="saga-task ${q.ready?'complete':''}" id="saga-${kind}">
    <div class="saga-tasktitle">
      <span class="saga-overline">${kind==='task'?'Main quest':q.required?'Also required':'Side quest'}</span>
      <strong>${q.ready?'Ready':stat(q.now)+' / '+stat(q.target)}</strong>
    </div>
    <h2>${esc(q.label)}</h2>
    <div class="saga-progress" aria-hidden="true"><i style="width:${percent}%"></i></div>
    <p>${esc(q.hint)}</p>
    <div class="saga-pay">
      ${q.reward?`<small>Reward · ${esc(q.reward)}</small>`:''}
      ${q.ride?`<button class="saga-jump ride" data-s="saga-ride:${kind}">Send general ›</button>`:''}
      ${!q.ready&&target?`<button class="saga-jump" data-s="saga-go:${kind}">${target} ›</button>`:''}
    </div>
  </section>`;
}

function mode(v:SagaView){
  if(v.phase==='offer'||v.phase==='ending')return '';
  return `<div class="saga-mode"><span>${v.cooperative?'Shared story':'Solo story'}</span>
    <button data-s="saga-act" data-id="mode" data-token="${esc(v.token)}">
      ${v.cooperative?'Return to solo':'Add an ally'} ›
    </button></div>`;
}

function courtImage(s:State, id:number) {
  const k=s.kingdoms[id];
  if (!k) return '';
  const portrait='ruler_'+Math.max(1,STYLES.findIndex(x=>x.color===k.color))+(s.war[0][id]?'_war':s.pact[0][id]?'_pact':'');
  return `<img src="${img(portrait)}" alt="">`;
}
function decision(s:State,v:SagaView) {
  const offer=v.phase==='offer', council=v.role==='council', end=v.phase==='ending';
  const guest=council&&v.cooperative&&v.phase==='council';
  const seat = offer?'Choose how to play':end?'Your legacy':guest?'Player 2 · Council':v.cooperative?'Player 1 · Crown':
    v.phase==='quest'?'Your orders':'Your decision';
  const tip = offer?'The realm waits while you read. Return through Menu at any time.':
    guest?'Pass the device to your ally or send a letter below. One decision binds both players.':
    end?'The tale is complete. Your reign continues until a kingdom claims the crown.':'';
  const actions=v.actions.map(a=>`<button class="saga-choice" id="saga-option-${esc(v.token)}-${esc(a.id)}" data-s="saga-act" data-token="${esc(v.token)}" data-id="${esc(a.id)}" ${a.disabled?'disabled':''}>
    ${a.id.startsWith('court-')?courtImage(s,Number(a.id.slice(6))):''}
    <b>${esc(a.label)}</b>
    ${a.detail?`<span>${esc(a.detail)}</span>`:''}
    ${a.goal?`<small>Quest · ${esc(a.goal)}</small>`:''}
    ${a.reward?`<small>Reward · ${esc(a.reward)}</small>`:''}
    ${a.disabled?`<small class="saga-disabled">${esc(a.disabled)}</small>`:''}
  </button>`).join('');
  return `<section class="saga-decisions${guest?' council-turn':''}">
    <h2 class="saga-overline">${seat}</h2>
    ${tip?`<p class="saga-note">${tip}</p>`:''}
    ${v.task?taskHtml(v.task,'task'):''}
    ${v.side?taskHtml(v.side,'side'):''}
    <div class="saga-choices">${actions}${guest||end?councilPost(s):''}</div>
    ${end?`<button class="saga-jump" data-s="saga:journal">Read your journal ›</button>`:''}
    ${mode(v)}
  </section>`;
}

function journal(v:SagaView) {
  const entries=v.journal.slice().reverse().map(e=>`<li>
    <img loading="lazy" src="${picture(e.art)}" alt="">
    <div><h2>${esc(e.title)}</h2>${words(e.body)}</div><span>${fmtTime(e.time)}</span>
  </li>`).join('');
  return `<section class="saga-page">
    <div class="saga-overline">${actLabel(v)}</div>
    <h1>The journal</h1>
    ${entries?`<ol class="saga-entries">${entries}</ol>`:'<p>When you make your first decision, the clerk will record it here.</p>'}
    <button class="saga-jump" data-s="saga">Return to the story ›</button>
  </section>`;
}

function bond(v:SagaView) {
  if(!v.ally)return '';
  return `<button class="saga-bond" data-s="saga:allies">
    <b>${esc(v.ally||'Rival courts')}</b>
    <span>${esc(relationship[v.bond]?.[0])} · Trust ${esc(v.trust)} ›</span>
  </button>`;
}

function alliances(s:State,v:SagaView) {
  const courts=s.kingdoms.slice(1).map(k=>{
    const id=k.id, war=s.war[0][id], pact=s.pact[0][id];
    const known=met(s,id)||war||pact;
    const status=!k.alive?'Keep fallen':war?'At war':pact?'Trade pact':s.truce[0][id]>s.time?'Truce · '+fmtTime(s.truce[0][id]-s.time):'At peace';
    const feeling=mood(s,k);
    return `<li>${courtImage(s,id)}
      <div><h2>${esc(k.name)}</h2><p>${esc(k.ruler)} · ${status}</p></div>
      <span>${!k.alive?'':known?esc(feeling.label)+' '+esc(feeling.v):'Unmet'}</span></li>`;
  }).join('');
  return `<article class="saga-reading">
    <div class="saga-view"><img src="${picture('saga_council')}" alt="">
      <header><div class="saga-overline">The alliance</div><h1>${esc(v.ally||'The ruling houses')}</h1></header>
    </div>
    <div class="saga-prose">
      ${v.ally?`<h2>${esc(relationship[v.bond]?.[0])}</h2>
        ${v.phase!=='ending'?`<p>${esc(relationship[v.bond]?.[1])}</p>`:''}
        <p>Families’ trust ${esc(v.trust)} · ${v.breaches===1?'1 broken agreement':esc(v.breaches)+' broken agreements'}</p>
        <p class="saga-note">Your choices and side quests change how much the families trust you. Their testimony shapes the ending.</p>`:
        '<p>Choose a court to join your search. Your dealings with its ruler can change your story.</p>'}
      ${mode(v)}
    </div>
  </article>
  <section class="saga-decisions">
    <h2 class="saga-overline">The courts</h2>
    <ul class="saga-entries saga-courts">${courts}</ul>
    <button class="saga-jump" data-s="saga-go:realm">Open diplomacy ›</button>
  </section>`;
}

export function sagaPage(s:State, page:string|undefined, error=''){
  const v=sagaView(s);
  const tab=page==='journal'||page==='allies'?page:'story';
  const content=tab==='allies'?alliances(s,v):tab==='journal'?journal(v):hero(v)+decision(s,v);
  const steps=Array.from({length:v.total},(_,i)=>`<i class="${v.phase==='ending'||i+1<v.act?'done':i+1===v.act?'now':''}"></i>`).join('');
  return `<section class="saga-book" aria-label="${esc(v.title)}">
    <div class="saga-bar">
      <span class="saga-name">${esc(v.title)}</span>
      ${v.phase!=='offer'?`<span class="saga-steps" aria-hidden="true">${steps}</span>`:''}
      ${(['story','allies','journal'] as const).map(t=>`<button data-s="saga:${t}" ${tab===t?'aria-current="page"':''}>${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}
      <button class="saga-close" data-s="saga-close">Map ›</button>
    </div>
    ${error?`<div role="alert" class="saga-error">${esc(error)}</div>`:''}
    <div class="saga-spread" data-phase="${v.phase}">${content}</div>
    ${tab==='story'?bond(v):''}
  </section>`;
}

// Fold the campaign result into the normal victory or defeat report. The player
// may end the reign before the last act and should still get a record of choices.
export function sagaResult(s:State) {
  const v=sagaView(s);
  if(v.phase==='offer'||!v.journal.length)return '';
  return `<section class="saga-result"><img src="${picture(v.art)}" alt="">
    <div><small>${esc(v.title)} · ${actLabel(v)}</small>
    <b>${esc(v.heading)}</b>
    ${words(v.phase==='ending'?v.body:v.journal[v.journal.length-1].body)}</div></section>`;
}
