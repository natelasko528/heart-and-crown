import { B, DT, RES, U, type Cost, type ResKey } from './sim/data';
import { canAfford, costOfB, trainingSeconds, type Kingdom, type State } from './sim/sim';
import { adjustPlan, entry, forgeCheck, jobs, KIT, orderKits, PLAN_MAX, setPriority, siteIssue, trades, trainingLanes, waitingForBuilders } from './sim/steward';
import './steward.css';

type CostHtml = (k: Kingdom, c: Cost) => string;
const title = (name: string) => name[0].toUpperCase() + name.slice(1);
const amount = (n: number) => Number(n.toFixed(1));
const tabs = { jobs:'Workers', plots:'Build', forge:'Smithy', history:'Trends' };

function button(a: string, text: string, pressed?: boolean, disabled = false, label = '') {
  return `<button data-a="steward:${a}"${pressed === undefined ? '' : ' aria-pressed="'+pressed+'"'}${disabled ? ' disabled' : ''}${label ? ' aria-label="'+label+'"' : ''}>${text}</button>`;
}
export function stewardAction(s: State, k: Kingdom, arg: string) {
  const [action, value] = arg.split('-');
  if (action === 'job') return setPriority(s,k,value);
  if (action === 'batch') return orderKits(s,k,+value);
  return adjustPlan(s,k,action,+value);
}
export function stewardSheet(s: State, k: Kingdom, key: string, bill: CostHtml) {
  const [tab, resource] = key.split('-');
  const nav = Object.entries(tabs).map(([id, text]) => button(id,text,tab===id)).join('');
  const body = tab === 'history' ? history(s,k,resource) : tab === 'plots' ? plots(s,k,bill) : tab === 'forge' ? forge(s,k,bill) : workers(s,k);
  return `<section id="steward"><div class="sw-nav">${nav}</div>${body}</section>`;
}
function workers(s: State, k: Kingdom) {
  const rows = trades.map(t => {
    const { count, filled } = jobs(s,k,t);
    const fraction = count ? Math.round(filled / count * 100) : 0;
    return button('job-'+t,`<b>${title(t)}</b><span>${amount(filled)} / ${count} jobs</span><span class="sw-bar"><i style="width:${fraction}%"></i></span>`,k.priority===t);
  });
  const need = k.rates.need;
  return `<h3>${k.pop} people · ${need} jobs</h3>
    <p>${need > k.pop ? 'Choose which jobs to fill first.' : 'All jobs are filled. Set a priority for future shortages.'} The remaining workers split their time across all other jobs.</p>
    <div class="sw-jobs">${rows.join('')}</div>
    ${button('job-equal','Share workers evenly', !k.priority)}
    <p class="note">Barracks and other support buildings take workers too. Extra people speed construction.</p>`;
}
function plots(s: State, k: Kingdom, bill: CostHtml) {
  const plan = k.worksPlan, q = plan?.sites ?? [], busy = waitingForBuilders(s,k);
  const why = q.length ? siteIssue(s,k,q[0]) : '';
  const status = !q.length ? '' : why || (!plan?.running ? 'Ready to review' : busy ? 'Building the '+B[busy.type].name
    : !canAfford(k,costOfB(s,k,q[0].type)) ? 'Waiting for materials' : 'Next crew ready');
  const rows = q.map((p,i) => {
    const tile = p.y*s.w+p.x, name = B[p.type].name;
    return `<li><div class="sw-line"><b>${i+1}. ${name} · ${p.x+1}, ${p.y+1}</b>${bill(k,costOfB(s,k,p.type))}</div>
      <div class="sw-nav">${button('up-'+tile,'Earlier',undefined,!i,'Move '+name+' earlier')}${button('down-'+tile,'Later',undefined,i===q.length-1,'Move '+name+' later')}${button('cancel-'+tile,'Remove',undefined,false,'Remove '+name+' from plan')}</div></li>`;
  }).join('');
  return `<h3>Building plan · ${q.length} / ${PLAN_MAX}</h3>
    ${q.length ? `<div class="sw-line"><b>${status}</b>${plan?.running ? button('pause','Pause plan') : button('start','Start plan',undefined,!!why)}</div>
    <p>Crews start one site at a time as materials become available. Prices are estimates. You pay the current price when work begins.</p>
    <ol>${rows}</ol>` : ''}
    <p>Choose a building and a site. Tap its info button, then <b>Plan this site</b>. Adding a site pauses the plan for review.</p>
    <button data-a="tab:build">Choose a building ›</button>`;
}

export function musterReport(s: State, k: Kingdom, playing: boolean) {
  const count = k.training.length;
  if (!count) return '';
  const active = Math.min(count,trainingLanes(s,k));
  let soonest = 0;
  for (let i = 1; i < active; i++) if (k.training[i].t < k.training[soonest].t) soonest = i;
  const waiting = count-active;
  const status = active > 1 ? active+' '+(playing?'training':'paused') : playing?'Training':'Paused';
  return `<strong id="recruit-status">${U[k.training[soonest].type].name} · ${status} · ${Math.ceil(trainingSeconds(k,soonest))}s left${waiting ? ' · '+waiting+' waiting' : ''}</strong><br>`;
}
function forge(s: State, k: Kingdom, bill: CostHtml) {
  const { kits, remaining, elapsed } = k.smithy ?? {kits:0,remaining:0,elapsed:0};
  const open = KIT.limit-kits-remaining, wait = forgeCheck(s,k), lanes = trainingLanes(s,k);
  const recruits = k.training.map((unit,i) => `<div class="kv"><span>${U[unit.type].name}</span><b>${i < lanes ? Math.ceil(trainingSeconds(k,i))+'s left' : 'Waiting'}</b></div>`).join('');
  return `<h3>Equipment · ${kits} ready · ${remaining} ordered</h3>
    <div class="sw-line"><b>One kit · ${KIT.ticks*DT}s</b>${bill(k,{iron:KIT.iron,timber:KIT.timber})}</div>
    <p>Each new company automatically uses one kit. Save ${KIT.saving} timber on spearmen or ${KIT.saving} gold on other recruits.</p>
    <p><b>${wait || (remaining ? 'Next kit in '+Math.ceil((KIT.ticks-elapsed)*DT)+'s.' : 'The smithy is ready.')}</b> Orders wait until ready. Materials are charged at completion.</p>
    <div class="sw-nav">${button('batch-1','Order 1',undefined,!open)}${button('batch-5','Order 5',undefined,open<5)}${button('batch-0','Stop',undefined,!remaining)}</div>
    <h3>Training · ${Math.min(k.training.length,lanes)} / ${lanes}</h3>
    <p>Each completed barracks trains one company at a time. Without a barracks the keep can still raise spearmen.</p>
    ${recruits}<button data-a="tab:army">Recruit troops ›</button>`;
}

function history(s: State, k: Kingdom, resource: string) {
  const res: ResKey = RES.find(r => r === resource) ?? 'food', idx = RES.indexOf(res);
  const rows = [...(k.ledger ?? [])], current = entry(s,k);
  if (rows[rows.length-1]?.tick === current.tick) rows.pop();
  rows.push(current);
  const start = rows[0].tick, span = current.tick-start;
  const clock = (t: number) => Math.floor(t*DT/60)+':'+String(Math.floor(t*DT%60)).padStart(2,'0');
  function chart(label: string, ...sets: number[][]) {
    const peak = Math.max(1,...sets.flat());
    const paths = sets.map((data,i) => {
      const points = data.map((v,j) => {
        const x = 8+284*(rows[j].tick-start)/(span||1), y = 73-64*v/peak;
        return x.toFixed(1)+','+y.toFixed(1);
      });
      const [cx,cy] = points[points.length-1].split(',');
      return `<g stroke="${i ? '#f4bb76' : '#92ecbf'}"><polyline points="${points.join(' ')}" stroke-width="2.5" fill="none"${i?' stroke-dasharray="5 3"':''}/><circle cx="${cx}" cy="${cy}" r="2.5" fill="white"/></g>`;
    });
    return `<figure><figcaption>${label}</figcaption>
      <svg viewBox="0 0 300 80" role="img" aria-label="${label} from ${clock(start)} to ${clock(current.tick)}, scale zero to ${amount(peak)}">
        <path d="M8 9H292 M8 41H292 M8 73H292" stroke="#ffffff40"/>${paths.join('')}</svg>
      <div class="sw-line"><span>${clock(start)}</span><span>0 – ${amount(peak)}</span><span>${clock(current.tick)}</span></div></figure>`;
  }
  return `<div class="sw-nav sw-res">${RES.map(r=>button('history-'+r,title(r),r===res)).join('')}</div>
    ${span < 1 ? '<p>Resume play to trace your economy. The steward records a point every ten seconds.</p>' : ''}
    ${chart(title(res)+' in store · '+amount(current.stock[idx]),rows.map(row=>row.stock[idx]))}
    ${chart('Income '+amount(current.income[idx])+' · Costs '+amount(current.expense[idx])+' / min',rows.map(row=>row.income[idx]),rows.map(row=>row.expense[idx]))}
    <p>Solid line for income, dashes for running costs. One-time purchases change stores only.</p>
    ${chart('People · '+current.population,rows.map(row=>row.population))}`;
}
