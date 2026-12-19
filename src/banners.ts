import type { State, Company } from './sim/sim';
import { shapes, bannerMembers, selectedBanner } from './sim/banners';
import { isFine, img } from './app';
import './banners.css';
import { generalMap } from './hero-view';

export const bannerNames=['Wolf','Stag','Hawk'];
const layout={
  Ranks:[[1,1],[3,1],[5,1],[2,3],[4,3]],
  Line:[[1,2],[2,2],[3,2],[4,2],[5,2]],
  Column:[[3,0],[3,1],[3,2],[3,3],[3,4]],
  Wedge:[[3,0],[2,1.5],[4,1.5],[1,3],[5,3]]
};
const effect={
  Ranks:'Keep melee troops in front of archers and siege crews.',
  Line:'Spread across the direction of travel to cover a wide front.',
  Column:'Finish the march in single file along your route.',
  Wedge:'Lead with a point and spread the wings behind it.'
};
export function bannerSheet(s:State,sel:Company[]){
  const k=s.kingdoms[0],b=k.banners,slot=selectedBanner(s,k,sel);
  const current=b?.shapes?.[slot]??b?.shape??'Ranks';
  const groups=bannerNames.map((name,i)=>{
    const n=bannerMembers(s,k,i).length,join=b?.join===i;
    const away=(s.ships??[]).filter(v=>v.owner===0 && v.passenger && b?.groups[i].includes(v.passenger.id)).length;
    return `<div class="banner-row">
      <button data-a="bannerpick:${i}" aria-label="Select ${name}, ${n} on land, ${away} aboard" ${n?'':'disabled'}>${isFine()?i+4+' · ':''}${name}${n||away?' · '+(b?.shapes?.[i]??b?.shape??'Ranks'):''}<small>${n||away?n+' on land'+(away?' · '+away+' at sea':''):'Empty'}</small></button>
      <button data-a="bannersave:${i}" aria-label="Save selection to ${name}" ${sel.length?'':'disabled'}>${n||away?'Replace':'Save'}</button>
      <button data-a="bannerjoin:${i}" aria-label="Assign recruits to ${name}" aria-pressed="${join}">${join?'✓ ':''}Recruits</button>
    </div>`;
  }).join('');
  const buttons=shapes.map(name=>`<button data-a="shape:${name}" aria-pressed="${name===current}">
    <svg aria-hidden="true" viewBox="0 0 36 30">${layout[name].map(([x,y])=>`<circle cx="${x*6}" cy="${y*6+3}" r="2.4"/>`).join('')}</svg>${name}</button>`).join('');
  return `<section id="banners">
    <div class="banner-head"><b>${generalMap.army===s?'General + ':''}${sel.length} selected</b><button data-a="bannerall">Select all</button></div>
    <button data-a="marchboard" id="plot-route" ${sel.length?'':'disabled'}><img src="${img('ui_compass')}" alt="">${sel.some(c=>c.order.trip)?'Edit route':'Plot route'} · Waypoints &amp; patrols</button>
    <p>Save selected companies, then choose a banner to recall them. ${isFine()?'Shift + 4–6 saves. Press 4–6 to select.':''}</p>
    ${groups}
    <p aria-live="polite">${b?.join===undefined?'Choose Recruits to add newly trained troops to one banner.':'New troops join '+bannerNames[b.join]+'. Press Recruits again to stop.'}</p>
    <div class="banner-head"><b>${slot>=0?bannerNames[slot]+' formation':'Formation'}</b><span>Move &amp; attack-move</span></div>
    <div class="banner-shapes" role="group" aria-label="March formation">${buttons}</div>
    <p aria-live="polite">${effect[current]} Troops adjust to the ground at their destination.</p>
    <div class="banner-head"><button data-a="bannerrally"><img src="${img('banner_0')}" alt="">${k.rally?'Move':'Set'} rally point</button>${k.rally?'<button data-a="rallyclr">Clear</button>':''}</div>
    <button data-a="rallyhero" aria-pressed="${!!b?.reinforce}">${b?.reinforce?'✓ ':''}Rally to general</button>
    <p>${b?.reinforce?'Recruits follow your general until they reach the army. Choose a fixed point to stop.':'Set a fixed point or send new recruits to your general.'}</p>
  </section>`;
}
