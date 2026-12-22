import type { State } from './sim/sim';
import type { General } from './sim/generals';
import { level, weaponIds, weapon, weapons, upgradeCost, type Weapon } from './sim/armory';
import { strikeFactor } from './sim/marshal';
import { pov } from './hero-view';
import './armory.css';

export const shortName={sword:'Sword',spear:'Spear',axe:'Axe',bow:'Bow',crossbow:'Crossbow'};
const tactics={
  sword:'Chain three strikes. A timed shield block opens a counterattack.',
  spear:'Thrust from beyond sword reach. Keep the enemy at the tip.',
  axe:'A heavy blow at close range. Commit early and allow time to recover.',
  bow:'Hold Draw to nock an arrow. Aim, then release at full draw. Arrows refill automatically.',
  crossbow:'Hold Wind to load a bolt. Aim, then release when loaded. Bolts refill automatically.',
};
export const medal=(id:Weapon|'forge')=>`<i class="arm-medal" data-weapon="${id}" aria-hidden="true"></i>`;
export function cameraDefault(){
  try{
    const value=localStorage.getItem('hc_steady');
    if(value!==null)return value==='1';
  }catch{ /* Preferences can stay in memory. */ }
  return matchMedia('(prefers-reduced-motion:reduce)').matches;
}
export function steadyCamera(){
  pov.reduced=!pov.reduced;
  try{localStorage.setItem('hc_steady',pov.reduced?'1':'0')}catch{}
}
export function nextWeapon(id:Weapon,offset=1){
  return weaponIds[(weaponIds.indexOf(id)+offset+weaponIds.length)%weaponIds.length];
}
export function armoryView(s:State,g:General,id:Weapon,padHelp:string){
  const w=weapons[id],r=level(g,id),price=upgradeCost[r],gold=Math.floor(s.kingdoms[g.owner].res.gold);
  const base=w.damage*strikeFactor(s,g,false);
  const hit=(rank:number)=>Number((base*(1+rank*.1)).toFixed(2));
  const equipped=weapon(g);
  return `<div class="arm-panel">
    <div class="arm-header">${medal('forge')}<div><small>${s.multiplayer?'Match in progress':'General’s equipment'}</small><h2 id="arm-title">Armory</h2></div>
    <b id="arm-gold">${gold} gold</b>
    <button type="button" data-hero="close-kit" aria-label="Close armory">×</button></div>
    <div class="arm-slots" role="group" aria-label="Choose a weapon">
    ${weaponIds.map((item,i)=>`<button type="button" aria-pressed="${item===id}" data-hero="inspect:${item}" aria-label="${weapons[item].name}${item===equipped?', equipped':''}">${medal(item)}<span>${shortName[item]}</span><sup>${i+1}</sup></button>`).join('')}
    </div>
    <section class="arm-detail">
      <div class="arm-name"><h3>${w.name}</h3><span>Rank ${r} / 3</span></div>
      <p>${tactics[id]}</p>
      <div class="arm-stats">
        <span><b>${hit(r)}</b>Damage</span><span><b>${w.reach}</b>Tiles</span>
        <span><b>${w.impact}s</b>${id==='bow'?'Draw':id==='crossbow'?'Load':'Windup'}</span>
        <span><b>${w.recovery}s</b>Recovery</span>
      </div>
      <div class="arm-actions">
        <button data-hero="equip:${id}" ${id===equipped?'disabled':''}>${id===equipped?'Equipped':'Equip'}</button>
        <button data-hero="upgrade:${id}" ${!price||price>gold?'disabled':''}>${price?'Upgrade · '+price+' gold':'Fully upgraded'}<small>${price?hit(r)+' → '+hit(r+1)+' damage':'+30% base damage'}</small></button>
      </div>
    </section>
    <div class="arm-footer"><button id="arm-steady" aria-pressed="${pov.reduced}" data-hero="steady">Steady camera <b>${pov.reduced?'On':'Off'}</b></button><span id="arm-feedback" role="status"></span></div>
    ${padHelp?'<p class="arm-help">'+padHelp+'</p>':''}
  </div>`;
}
