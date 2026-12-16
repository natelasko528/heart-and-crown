// An optional story threaded through one live reign. Only the host advances the
// simulation. The other seat has a narrow set of story actions, never RTS orders.
import { TECH, type Cost } from './data';
import { errandTile, onBank } from './errand';
import { generalName } from './generals';
import { armyRoster, chronicle, countOf, isDone, noteRel, storeCap, toast, type State } from './sim';
import { SAGA_ACTS, SAGA_INTRO, SAGA_TITLE, sagaAid, sagaEnding, sagaGuestOption, sagaScene } from './saga-story';

type Bond = 'unknown' | 'neutral' | 'ally' | 'broken' | 'war' | 'fallen';
export interface SagaContext {
  act: number; choices: string[]; decisions: string[]; side: string[];
  ally: string; ruler: string; bond: Bond; breaches: number; trust: number;
  road: string; general: string; realm: string; cooperative: boolean;
}
export type SagaGoal = 'explore' | 'build' | 'study' | 'trade' | 'battle' | 'travel' | 'pact'
  | 'contact' | 'peace' | 'gift' | 'donate' | 'companies' | 'homes' | 'bells' | 'fleet' | 'loyalty' | 'guard';
export type SagaReward = Cost & { loyalty?: number; goodwill?: number };
export interface SagaOption {
  id: string; label: string; detail: string; goal: SagaGoal; target: number;
  reward: SagaReward; success: string; trust?: number;
}
export interface SagaScene {
  title: string; body: string; speaker: string; art: string; choices: SagaOption[];
}
export interface SagaEntry {
  title: string; body: string; time: number; art: string;
}
export interface SagaAction {
  id: string; label: string; detail: string; goal?: string; reward?: string; disabled?: string;
}
export interface SagaTask {
  label: string; hint: string; now: number; target: number; reward: string;
  tab?: 'build' | 'army' | 'learn' | 'realm'; tile?: [number, number]; ready: boolean; required?: boolean; ride?: boolean;
}
export interface SagaView {
  title: string; intro: string; act: number; total: number;
  phase: 'offer' | 'choice' | 'council' | 'quest' | 'ending';
  heading: string; body: string; art: string; speaker: string;
  token: string; cooperative: boolean; role: 'crown' | 'council';
  trust: number; ally: string; bond: string; breaches: number;
  actions: SagaAction[]; recap?: string; pledge?: string; task?: SagaTask; side?: SagaTask; journal: SagaEntry[];
}

type Council = 'witness' | 'envoy' | 'stores';
type Errand = 'lanterns' | 'names' | 'watch';
type Goal = SagaGoal | 'vigil' | 'shore';
interface Pledge {
  id: string; start: number; base: number; target: number; goal: Goal; notified?: boolean; decision?: Council;
  // Count finished sites over this baseline so abandoned orders never pay.
  built?: number[];
  done?: boolean; extra?: boolean;
}
interface Saga {
  v: 1; rev: number; cooperative: boolean; challenge?: string;
  court: number; recap?: string; bond: Bond; breaches: number; trust: number; joined: boolean;
  peaceSince: number; outlaws: number;
  choices: string[]; decisions: string[]; side: string[]; journal: SagaEntry[];
  pledge?: Pledge;
}
declare module './sim' { interface State { saga?: Saga } }

const bondStates: Bond[] = ['unknown', 'neutral', 'ally', 'broken', 'war', 'fallen'];
const dated = (s: State, title: string, body: string, art: string) => {
  const j = s.saga!.journal;
  j.push({ title, body, time: s.time, art });
  if (j.length > 64) j.shift();
};
const tokenOf = (s: State) => s.seed + '-' + (s.saga?.rev ?? 0);
const visibleTiles = (s: State) => s.explored.reduce((sum, v) => sum + (v ? 1 : 0), 0);
const completed = (s: State) => s.buildings.filter(b => b.owner === 0 && isDone(b)).map(b => b.id);
const allyKnown = (s: State, i: number) => !!s.met?.includes(i);
function bondOf(s: State, i: number): Bond {
  if (!i) return 'unknown';
  const other = s.kingdoms[i];
  if (!other.alive) return 'fallen';
  if (s.war[0][i]) return 'war';
  if (s.pact[0][i] || (other.ai.wed && s.rel[i][0] >= 0)) return 'ally';
  if (s.saga?.court === i && s.saga.breaches) return 'broken';
  return allyKnown(s, i) ? 'neutral' : 'unknown';
}

function context(s: State, g: Saga): SagaContext {
  const k = s.kingdoms[0], court = s.kingdoms[g.court];
  return { act:g.choices.length, choices:g.choices, decisions:g.decisions, side:g.side,
    realm:k.name, road:k.road ?? '', general:generalName(s, 0), trust:g.trust,
    ally:g.court ? court.name : '', ruler:g.court ? court.ruler : '',
    cooperative:g.cooperative, breaches:g.breaches, bond:bondOf(s, g.court) };
}

// Observe even a pact signed and torn up between two simulation steps. Signing
// again repairs the relationship but does not farm trust or erase the breach.
export function sagaDiplomacy(s: State) {
  const g = s.saga;
  if (!g?.court || g.choices.length === SAGA_ACTS || s.over) return;
  const next = bondOf(s, g.court);
  const was = g.bond;
  if (next === was) return;
  const name = s.kingdoms[g.court].name;
  g.bond = next;
  delete g.challenge;
  if (next === 'war' || was === 'war') g.peaceSince = s.time;
  if (next === 'fallen') {
    dated(s, 'An empty chair', name + ' has fallen. Its refugees carry a scrap of the register. No more oaths can be sworn there. Change course if your errand needs its court.', 'saga_bell');
  } else if (was === 'ally') {
    g.breaches++;
    g.trust--;
    dated(s, 'A seal cut in two', name + ' withdraws its escort. Kit hides the witnesses in the reeds. A fresh pact can reopen the crossing, but the families remember. −1 trust.', 'saga_council');
    toast(s, 0, 'The Drowned Bell · ' + name + ' broke with you. −1 trust.', 'warn');
  } else if (next === 'ally') {
    if (!g.joined) g.trust++;
    dated(s, 'Two seals', name + ' agrees to hear the ferrymen. ' + (g.joined
      ? 'The old breach remains on the record.' : 'A second court has put its word behind yours. +1 trust.'), 'saga_council');
    g.joined = true;
  } else if (was === 'war') {
    dated(s, 'An unarmed boat', 'The shooting stops. The first boat from ' + name + ' brings back two missing children and a basket of shoes.', 'saga_kit');
  }
}

export function councilActions(bond: string, act = 0): SagaAction[] {
  return [
    {id:'witness', label:'Send a witness', detail:sagaAid(act,'witness') ?? 'Put a ferryman beside the Crown to swear to what he sees.', reward:'+1 trust'},
    {id:'envoy', label:'Open a channel', detail:sagaAid(act,'envoy') ?? 'Send the other court a private letter, even across enemy lines.',
      reward:'+5 goodwill', disabled:bond === 'fallen' ? 'That court has fallen.' : undefined},
    {id:'stores', label:'Release timber', detail:sagaAid(act,'stores') ?? 'Lend the ferrywrights oak for the crossings.', reward:'+12 timber'},
  ];
}

// A remote player reconstructs this scene from public act and option IDs.
// No journal, campaign seed, officer name or free-form prose is needed.
export function councilScene(act: number, id: string, bond: string, ally: string): {heading:string; body:string} | null {
  if (!Number.isInteger(act) || act < 1 || act > SAGA_ACTS || !bondStates.includes(bond as Bond)) return null;
  const c: SagaContext = {act:act-1, choices:[], decisions:[], side:[], ally, ruler:'the other court',
    bond:bond as Bond, breaches:0, trust:0, road:'', general:'the general', realm:'the realm', cooperative:true};
  const scene = sagaScene(c);
  const option = sagaGuestOption(c,id);
  if (!option) return null;
  return {
    heading: 'Council · ' + scene.title,
    body: 'The Crown chose “' + option.label + '”. ' + option.detail + ' Which help will you promise? It arrives when the Crown finishes the errand.',
  };
}

function metric(s: State, g: Saga, goal: Goal) {
  const k = s.kingdoms[0];
  switch (goal) {
    case 'explore': return visibleTiles(s);
    case 'study': return k.techs.length;
    case 'trade': return k.stats.trades ?? 0;
    case 'battle': return k.stats.kills + g.outlaws;
    case 'gift': return s.rel[g.court][0];
    default: return 0;
  }
}
function targetFor(s: State, g: Saga, o: SagaOption) {
  const room = o.goal === 'explore' ? s.explored.length - visibleTiles(s)
    : o.goal === 'study' ? Object.keys(TECH).length - s.kingdoms[0].techs.length
    : o.goal === 'gift' ? Math.floor(100 - s.rel[g.court][0])
    : o.target;
  return Math.max(0, Math.min(o.target, room));
}
function startPledge(s: State, g: Saga, o: SagaOption): Pledge {
  return { id:o.id, goal:o.goal, start:s.time, base:metric(s,g,o.goal), target:targetFor(s,g,o),
    built:o.goal === 'build' ? completed(s) : undefined };
}
function progress(s: State, g: Saga, p: Pledge, goal: Goal): number {
  const k = s.kingdoms[0], h = s.generals?.[0];
  const fromHome = (u: {x:number;y:number}) => Math.hypot(u.x-k.hx-.5, u.y-k.hy-.5);
  switch (goal) {
    case 'shore': return Number(!!(h && h.hp > 0 && onBank(s,h.x,h.y)) ||
      s.companies.some(c => c.owner === 0 && c.hp > 0 && onBank(s,c.x,c.y)));
    case 'travel': return h && h.hp > 0 ? fromHome(h) : 0;
    case 'guard': return s.companies.filter(c => c.owner === 0 && c.hp > 0 && fromHome(c) <= 4).length;
    case 'companies': return armyRoster(s,0).filter(c => c.hp > 0).length;
    case 'homes': return countOf(s,0,'cottage',true);
    case 'bells': return countOf(s,0,'monastery',true);
    case 'fleet': return s.ships?.filter(v => v.owner === 0 && v.hp > 0).length ?? 0;
    case 'build': return completed(s).filter(i => !p.built?.includes(i)).length;
    case 'donate': return k.res.food;
    case 'loyalty': return k.loyalty;
    case 'contact': return Number(allyKnown(s,g.court) && s.kingdoms[g.court].alive);
    case 'pact': return Number(!!s.pact[0][g.court] && s.kingdoms[g.court].alive);
    case 'peace': return s.war[g.court][0] || !s.kingdoms[g.court].alive ? 0 : s.time - Math.max(g.peaceSince,p.start);
    case 'vigil': return s.time - p.start;
    case 'gift': if (!s.kingdoms[g.court].alive || !allyKnown(s,g.court)) return 0;
  }
  return metric(s,g,goal)-p.base;
}

const errands: Partial<Record<number,{ id: Errand; label:string; hint:string; goal:Goal; target:number; success:string }>> = {
  2: {id:'lanterns', label:'Lanterns on the bank', goal:'shore', target:1,
    hint:'Take your general or a company to a ford or a tile beside the river. Light the old ferry landing for Kit.',
    success:'Kit lights the first wick. Out on the bank, a second lantern answers.'},
  4: {id:'names', label:'Names on the lintels', goal:'homes', target:3,
    hint:'Have three finished cottages. Give each family a place to cut its own name in oak.',
    success:'Three families sign in the wood. The men who tampered with the register will need an axe to erase them again.'},
  6: {id:'watch', label:'Watch the ford', goal:'peace', target:45,
    hint:'Keep peace with the chosen court for 45 seconds during this act so the witnesses can cross.',
    success:'The last witness steps ashore at dawn. Neither sentry raised the alarm.'},
};
const vigil: Omit<SagaOption,'goal'> & {goal:'vigil'} = {
  id:'vigil', label:'Stand vigil', detail:'Let the petition go unanswered. Hold your keep for 30 seconds. The families will remember.',
  target:30, goal:'vigil', reward:{}, trust:-1,
  success:'The Crown keeps its walls. Outside, a boatload of petitioners turns away in silence.',
};
type Plan = SagaOption | typeof vigil;
const councilEffects: Record<Council,{trust?:number; reward?:SagaReward; text:string}> = {
  witness: {trust:1, text:'A ferryman puts his own name to the testimony.'},
  stores: {reward:{timber:12}, text:'The first beams arrive from the ferrywrights.'},
  envoy: {reward:{goodwill:5}, text:'A private letter crosses the border.'},
};
const planFor = (scene: SagaScene, p: Pledge): Plan =>
  p.id === vigil.id ? vigil : scene.choices.find(o => o.id === p.id)!;
function measure(s: State, g: Saga, p: Pledge, goal: Goal, target: number, recorded?: boolean) {
  const now = recorded ? target : Math.max(0, Math.floor(progress(s,g,p,goal) + 1e-7));
  return { target, now:Math.min(target,now), ready:now >= target };
}

function direction(s: State, g: Saga, goal: Goal, n: number): Pick<SagaTask,'label'|'hint'|'tab'|'tile'> {
  const k = s.kingdoms[0], ally = s.kingdoms[g.court].name;
  const h = s.generals?.[0];
  const hero: [number,number] = h ? [Math.floor(h.x),Math.floor(h.y)] : [k.hx,k.hy];
  switch (goal) {
    case 'explore': return {label:'Reveal ' + n + ' new tiles', hint:'Move the general into the mist or send scouts beyond the explored ground.',tile:hero};
    case 'build': return {label:n === 1 ? 'Finish a new building' : 'Finish ' + n + ' new buildings', hint:'Place new buildings or let work finish on existing sites. Completed buildings must still stand.',tab:'build'};
    case 'study': return {label:n === 1 ? 'Finish a study' : 'Finish ' + n + ' studies', hint:'Choose a study in Learn. Monasteries in quiet places speed it up.',tab:'learn'};
    case 'trade': return {label:n === 1 ? 'Trade at a market' : 'Make ' + n + ' market trades', hint:'Build a market, then buy or sell an actual lot of goods.',tab:countOf(s,0,'market',true) ? 'realm' : 'build'};
    case 'battle': return {label:'Defeat ' + (n === 1 ? 'a company' : n + ' companies'), hint:'Lead your troops against bandits. Outlaws count, so no declaration of war is needed.',tab:'army'};
    case 'travel': return {label:'Take your general ' + n + ' tiles from home', hint:'Measure from the keep, in any direction. Give a map order or move in first person.',tile:hero};
    case 'pact': return {label:'Trade pact with ' + ally, hint:'Scout until you meet. Gifts improve goodwill. Ask for a trade pact under Realm and keep it through this act.',tab:'realm'};
    case 'contact': return {label:'Meet ' + ally, hint:'Send scouts out to find their lands. Watch for their banner in the mist.',tab:'army'};
    case 'peace': return {label:'Stay at peace with ' + ally + ' for ' + n + 's', hint:'Make peace in Realm if needed, then resume play. War resets the count.',tab:'realm'};
    case 'gift': return {label:'Gain ' + n + ' goodwill with ' + ally, hint:'Meet their ruler. Send a gift or sign a pact in Realm to improve relations.',tab:'realm'};
    case 'donate': return {label:'Deliver ' + n + ' food', hint:'Farms fill your stores. Food leaves the larder only when you confirm delivery here.',tab:'build'};
    case 'companies': return {label:'Field ' + (n === 1 ? 'a company' : n + ' companies'), hint:'Train troops in Army. Build barracks if your roster is full.',tab:'army'};
    case 'homes': return {label:'Have ' + (n === 1 ? 'a cottage' : n + ' cottages'), hint:'Finish homes near markets or monasteries. Existing cottages count.',tab:'build'};
    case 'bells': return {label:'Have ' + (n === 1 ? 'a monastery' : n + ' monasteries'), hint:'Finish a monastery near trees or water. Existing monasteries count.',tab:'build'};
    case 'fleet': return {label:'Have ' + (n === 1 ? 'a ship' : n + ' ships') + ' afloat', hint:'Build a harbor on river water beside land. Select it to launch a cutter or barge.',tab:'build'};
    case 'loyalty': return {label:'Reach ' + n + ' loyalty', hint:'Lower taxes, lay on a feast or found a monastery near your cottages.',tab:'realm'};
    case 'guard': return {label:'Bring ' + (n === 1 ? 'a company' : n + ' companies') + ' home', hint:'Keep your companies within four tiles of the keep until you report back.',tile:[k.hx,k.hy]};
    case 'shore': return {label:'Reach the bank', hint:'Visit the river.',tile:hero};
    case 'vigil': return {label:'Hold the keep for 30s', hint:'Return to the map and let thirty seconds pass.',tile:[k.hx,k.hy]};
  }
}

function missionReward(o: Plan, decision?: Council) {
  const help = decision && councilEffects[decision];
  const reward = {...o.reward};
  if (help?.reward) for (const [r,n] of Object.entries(help.reward)) {
    const key = r as keyof SagaReward;
    reward[key] = (reward[key] ?? 0) + n;
  }
  return {reward, trust:(o.trust ?? 0) + (help?.trust ?? 0)};
}
function benefits({reward,trust}: ReturnType<typeof missionReward>) {
  const list = Object.entries(reward).map(([key,n]) => (n > 0 ? '+' : '') + n + ' ' + key);
  if (trust) list.push((trust > 0 ? '+' : '−') + Math.abs(trust) + ' trust');
  return list.join(' · ');
}
function pay(s: State, g: Saga, o: Plan, p: Pledge) {
  const k = s.kingdoms[0];
  // Donations and rewards settle in one transaction. Overflow is sold in whole
  // lots, without deducting any existing surplus held between economy steps.
  if (o.goal === 'donate') k.res.food -= p.target;
  const {reward,trust} = missionReward(o,p.decision);
  g.trust += trust;
  let overflow = 0;
  for (const [key,n] of Object.entries(reward)) {
    if (key === 'goodwill') {
      if (s.kingdoms[g.court].alive) noteRel(s,g.court,n,SAGA_TITLE + ' · ' + o.label);
      else overflow += n;
    } else if (key === 'loyalty') k.loyalty = Math.min(100,k.loyalty+n);
    else if (key === 'gold') k.res.gold += n;
    else {
      const r = key as 'food'|'timber'|'stone'|'iron';
      const room = Math.max(0,Math.floor((r === 'food' ? k.rates.foodCap : storeCap(s,k))-k.res[r]));
      k.res[r] += Math.min(n,room);
      if (room < n) overflow += n-room;
    }
  }
  const sale = Math.ceil(overflow/5);
  k.res.gold += sale;
  return benefits({reward,trust}) + (sale ? ' · Surplus exchanged for ' + sale + ' gold.' : '');
}

function routeProblem(s: State, g: Saga, o: SagaOption, target: number) {
  if (!target) return o.goal === 'explore' ? 'The whole map is known.' :
    o.goal === 'study' ? 'You finished every study.' : 'Goodwill is already at its highest.';
  if (!s.kingdoms[g.court].alive && ['gift','contact','peace','pact'].includes(o.goal)) return 'That court has fallen.';
  return undefined;
}
function choice(s: State, g: Saga, o: SagaOption): SagaAction {
  const n = targetFor(s,g,o);
  return {id:o.id,label:o.label,detail:o.detail,goal:direction(s,g,o.goal,n || o.target).label,
    reward:benefits(missionReward(o)),disabled:routeProblem(s,g,o,n)};
}
// Three acts need both a personal errand and evidence of a growing realm.
// Trade, scholarship and a complete investigation are equal paths to a seal.
function milestone(s: State, g: Saga): SagaTask | undefined {
  const k = s.kingdoms[0];
  const duty = (label: string, hint: string, tab: SagaTask['tab'], now: number, target=1): SagaTask =>
    ({label,hint,tab,now:Math.min(target,now),target,reward:'',required:true,ready:now >= target});
  switch (g.choices.length+1) {
    case 5: {
      const signal = countOf(s,0,'monastery',true) || countOf(s,0,'tower',true) ||
        s.ships?.some(v => v.owner === 0 && v.hp > 0);
      return duty('Answer the bell','Send a signal from a finished monastery or watchtower, or have a ship afloat.', 'build', Number(!!signal));
    }
    case 7: return duty('Call the hearing','Reach 12 people or enter the Feudal Age. Build cottages and provide food and jobs.', 'build', k.era ? 12 : k.pop,12);
    case 8: {
      const seal = k.era > 0 || (s.kingdoms[g.court].alive && s.pact[g.court][0]) || g.side.length === 3;
      const pact = s.kingdoms[g.court].alive ? ', a trade pact with ' + s.kingdoms[g.court].name + ',' : '';
      return duty('Secure the seal','You need the Feudal Age' + pact + ' or all three clues (' + g.side.length + ' found). In Learn finish three studies, then Swear the Oaths.', 'learn', Number(!!seal));
    }
  }
}

function sideQuest(s: State, g: Saga, p: Pledge): SagaTask | undefined {
  const e = errands[g.choices.length+1];
  if (p.id === vigil.id) return;
  if (!e) return milestone(s,g);
  if (e.id === 'watch' && !s.kingdoms[g.court].alive) {
    return {...direction(s,g,'guard',2), ...measure(s,g,p,'guard',2), label:e.label,
      hint:'The other court has fallen. Keep two companies within four tiles of home to shelter the witnesses.',
      reward:'+1 trust · finish before reporting back'};
  }
  const d = direction(s,g,e.goal,e.target);
  return {...d, ...measure(s,g,p,e.goal,e.target,p.extra), label:e.label, hint:e.hint, reward:'+1 trust · finish before reporting back'};
}

function phase(s: State): SagaView['phase'] {
  const g = s.saga;
  if (!g) return 'offer';
  if (g.choices.length === SAGA_ACTS) return 'ending';
  if (!g.pledge) return 'choice';
  if (g.cooperative && !g.pledge.decision && g.pledge.id !== vigil.id) return 'council';
  return 'quest';
}

export function sagaBrief(s: State) {
  const g = s.saga, stage = phase(s);
  const act = Math.min(SAGA_ACTS, (g?.choices.length ?? 0)+1);
  const brief = {act,title:SAGA_TITLE,phase:stage,cooperative:!!g?.cooperative};
  if (stage !== 'quest' || !g?.pledge) return {...brief,ready:false,goal:undefined};
  const p = g.pledge;
  const m = measure(s,g,p,p.goal,p.target,p.done);
  const check = p.id !== vigil.id && m.ready ? milestone(s,g) : undefined;
  if (check && !check.ready) return {...brief,ready:false,goal:check.label};
  return {...brief,ready:m.ready,goal:direction(s,g,p.goal,p.target).label};
}

const courtDetails = {
  merchant:'The port keeps a copy of every toll paid on the river.',
  warlord:'The Jarl’s guards saw the last boat pass beneath the gate.',
  expansionist:'The Duchess has a claim on the ground the flood left bare.',
};
export function sagaView(s: State): SagaView {
  const g = s.saga;
  const v: SagaView = {
    title:SAGA_TITLE,intro:SAGA_INTRO,act:Math.min((g?.choices.length ?? 0)+1,SAGA_ACTS),total:SAGA_ACTS,
    phase:phase(s),heading:SAGA_TITLE,body:SAGA_INTRO,art:'saga_kit',speaker:'Kit, the ferryman’s daughter',
    token:tokenOf(s),cooperative:!!g?.cooperative,role:'crown',trust:g?.trust ?? 0,
    ally:g?.court ? s.kingdoms[g.court].name : '',bond:g?.court ? bondOf(s,g.court) : 'unknown',breaches:g?.breaches ?? 0,
    actions:[],journal:g?.journal ?? [],
  };
  if (!g) {
    v.actions = [
      {id:'solo',label:'Play solo', detail:'Rule the realm and follow Kit’s trail. Your decisions change the investigation and its ending.'},
      {id:'coop',label:'Share the story', detail:'One realm, two players. The Crown commands it. A second player pledges aid each act, here or by letter.'},
    ];
    return v;
  }
  if (!g.pledge && g.recap) v.recap = g.recap;
  if (!g.court) {
    v.heading = 'A seal beside yours';
    v.speaker = 'Chancellor Alys';
    v.art = 'saga_council';
    v.body = '“A register can be altered. Two copies in two kingdoms are harder to bury. Whose doors shall we knock on?”\nChoose one court for this investigation. You must still meet its ruler and negotiate a pact in the world. A first alliance wins trust. Breaking it costs trust.';
    v.actions = s.kingdoms.slice(1).map(k => ({
      id:'court-'+k.id, label:k.name, detail:k.ruler + ' · ' + courtDetails[k.personality],
      disabled:k.alive ? undefined : 'This court has fallen.',
    }));
    return v;
  }
  if (v.phase === 'ending') {
    const end = g.journal[g.journal.length-1];
    v.heading = end.title; v.body = end.body; v.art = end.art;
    v.speaker = 'From the register';
    v.bond = g.bond;
    return v;
  }
  const scene = sagaScene(context(s,g));
  v.heading = scene.title; v.body = scene.body; v.art = scene.art; v.speaker = scene.speaker;
  const p = g.pledge;
  if (!p) {
    const gate = milestone(s,g);
    if (gate && !gate.ready) v.body += '\n' + gate.label + ' · ' + gate.hint;
    v.actions = scene.choices.map(o => choice(s,g,o));
    if (v.actions.every(a => a.disabled)) v.actions.push({id:vigil.id,label:vigil.label,detail:vigil.detail});
    return v;
  }
  v.pledge = p.id;
  const o = planFor(scene,p);
  if (v.phase === 'council') {
    v.role = 'council';
    const dispatch = councilScene(v.act,p.id,v.bond,v.ally);
    v.heading = dispatch?.heading ?? scene.title;
    v.body = dispatch?.body ?? o.detail;
    v.speaker = 'From the Crown';
    v.art = 'saga_council';
    v.actions = councilActions(v.bond,v.act);
    return v;
  }
  const q = measure(s,g,p,o.goal,p.target,p.done);
  const d = direction(s,g,o.goal,p.target);
  const blocked = o.goal !== 'vigil' && routeProblem(s,g,o,p.target);
  if (blocked) d.hint = blocked + ' Choose another course below.';
  const pledge = p.decision && councilActions(v.bond,v.act).find(a => a.id === p.decision);
  v.speaker = o.label;
  v.body = o.detail + (pledge ? '\nCouncil pledge · ' + pledge.label : '');
  v.task = {...q,...d,reward:benefits(missionReward(o,p.decision))};
  v.side = sideQuest(s,g,p);
  // Resolve waypoints only in the open folio. The per-tick tracker uses the
  // cheap progress summary and never runs a route search.
  const waypoint = (task: SagaTask, goal: 'travel'|'shore') => {
    if (task.ready) return;
    const tile = errandTile(s,goal,task.target);
    if (!tile) {
      if (s.generals?.[0]?.hp === 0) task.hint += ' Your general is recovering.';
      else task.hint += goal==='shore' ? ' Scout a riverbank first.' : ' Scout farther from home first.';
      return;
    }
    task.tile=tile;
    task.ride=true;
  };
  if (o.goal==='travel') waypoint(v.task,'travel');
  if (v.act===2 && v.side) waypoint(v.side,'shore');
  const pending = v.side?.required && !v.side.ready;
  const deliver = o.goal === 'donate';
  v.actions = [
    {id:'claim',label:deliver ? 'Deliver ' + p.target + ' food' : 'Report back',
      detail:v.side && !v.side.required && !v.side.ready ? 'Reporting now leaves the side quest unfinished.' : 'Enter the result in the register.',
      disabled:!q.ready ? 'Finish the main quest first.' : pending ? 'Both requirements must be met.' : undefined},
    {id:'change', label:'Change course', detail:'Choose again. This resets the errand and any council pledge.'},
  ];
  // A route that turns impossible after acceptance can always be abandoned.
  if (p.id !== vigil.id && (!q.ready || pending) && (blocked || s.time-p.start >= 30)) {
    v.actions.push({id:vigil.id,label:vigil.label,detail:vigil.detail});
  }
  return v;
}

function settle(s: State, g: Saga, v: SagaView) {
  const p = g.pledge!, scene = sagaScene(context(s,g));
  const o = planFor(scene,p);
  const receipt = pay(s,g,o,p);
  sagaDiplomacy(s);
  const e = errands[v.act];
  if (v.side?.ready && e) {
    g.side.push(e.id);
    g.trust++;
    dated(s,e.label,e.success + ' +1 trust.',v.art);
  }
  const answer = p.decision ? ' ' + councilEffects[p.decision].text : '';
  const result = o.success + answer;
  g.recap = result;
  dated(s,v.act + ' · ' + scene.title,scene.body + '\n' + o.label + '\n' + result + '\n' + receipt,v.art);
  chronicle(s,SAGA_TITLE + ' · ' + o.label + '. ' + receipt);
  delete g.pledge;
  g.choices.push(p.id);
  g.decisions.push(p.decision ?? '');
  if (g.choices.length === SAGA_ACTS) {
    const end = sagaEnding(context(s,g));
    dated(s,end.title,end.body,end.art);
    chronicle(s,SAGA_TITLE + ' · ' + end.title);
  }
}

// Actions are resolved only against the current state. No amount, progress,
// reward or quest definition is accepted from a view, guest or checkpoint.
export function sagaAct(s: State, token: string, action: string): string {
  if (s.over || s.headless || !s.kingdoms[0]?.alive || !s.kingdoms[0].human) return 'This reign cannot take petitions.';
  if (token !== tokenOf(s)) return 'That page has turned. Read the new decision.';
  const g = s.saga;
  if (g) sagaDiplomacy(s);
  const v = sagaView(s);
  if (v.phase === 'ending') return 'The register has been sealed.';
  if (g && action === 'mode') {
    g.cooperative = !g.cooperative;
  } else {
    const a = v.actions.find(x => x.id === action);
    if (!a || a.disabled) return a?.disabled ?? 'That choice is no longer available.';
    if (!g) {
      s.saga = {v:1,rev:1,cooperative:action === 'coop',court:0,bond:'unknown',breaches:0,
        joined:false,trust:0,peaceSince:s.time,outlaws:0,choices:[],decisions:[],side:[],journal:[]};
      dated(s,SAGA_TITLE,SAGA_INTRO,'saga_kit');
      return '';
    }
    if (!g.court) {
      g.court = Number(action.slice(6));
      dated(s,'A seal beside yours',s.kingdoms[g.court].name + ' holds the second copy. ' + courtDetails[s.kingdoms[g.court].personality],v.art);
      sagaDiplomacy(s);
    } else if (v.phase === 'council') {
      g.pledge!.decision = action as Council;
    } else if (action === 'change') {
      delete g.pledge;
    } else if (action === vigil.id) {
      g.pledge = { id:vigil.id, goal:'vigil', target:vigil.target, base:0, start:s.time };
    } else if (v.phase === 'choice') {
      const option = sagaScene(context(s,g)).choices.find(o => o.id === action)!;
      g.pledge = startPledge(s,g,option);
    } else if (action === 'claim') {
      settle(s,g,v);
    } else return 'That choice is no longer available.';
  }
  delete g.challenge;
  g.rev++;
  return '';
}

// A river visit or a long ride counts even if the unit returns before the
// player opens the journal. Other standing commitments must still hold.
export function tickSaga(s: State) {
  const g = s.saga;
  if (!g?.court || s.over || g.choices.length === SAGA_ACTS) return;
  sagaDiplomacy(s);
  const p = g.pledge;
  if (!p) return;
  if (p.goal === 'travel' && !p.done && progress(s,g,p,'travel') >= p.target) p.done = true;
  const lantern = g.choices.length === 1 && p.id !== vigil.id && !p.extra && progress(s,g,p,'shore');
  if (lantern) {
    p.extra = true;
    toast(s,0,'Kit lights the ferry lantern. A second light answers from the reeds.','good',undefined,undefined,undefined,undefined,{a:'saga',label:'Story'});
  }
  if (s.tick % 5 === 0 && !p.notified && sagaBrief(s).ready) {
    p.notified = true;
    if (!lantern) toast(s,0,SAGA_TITLE + ' · Your errand is ready.','good',undefined,undefined,undefined,undefined,{a:'saga',label:'Report'});
  }
}

// Resolve each saved choice on its actual branch. A save cannot splice a quest
// definition from another path into the middle of a campaign.
export function validSaga(s: State): boolean {
  const g = s.saga;
  const int = Number.isSafeInteger;
  const past = (time: number) => Number.isFinite(time) && time >= 0 && time <= s.time;
  const council = (id: string) => ['witness','envoy','stores'].includes(id);
  if (!g || g.v !== 1 || !int(g.rev) || g.rev < 1 || g.rev === Number.MAX_SAFE_INTEGER || typeof g.cooperative !== 'boolean'
    || !int(g.court) || g.court < 0 || g.court >= s.kingdoms.length
    || !bondStates.includes(g.bond) || !int(g.breaches) || g.breaches < 0 || typeof g.joined !== 'boolean'
    || !past(g.peaceSince) || !int(g.outlaws) || g.outlaws < 0 || !int(g.trust)
    || !Array.isArray(g.choices) || g.choices.length > SAGA_ACTS
    || !Array.isArray(g.decisions) || g.decisions.length !== g.choices.length
    || g.decisions.some((d,i) => d !== '' && (!council(d) || g.choices[i] === vigil.id))
    || !Array.isArray(g.side) || new Set(g.side).size !== g.side.length
    || g.side.some(id => !g.choices.some((choice,i) => choice !== vigil.id && errands[i+1]?.id === id))
    || (g.recap !== undefined && typeof g.recap !== 'string')
    || !Array.isArray(g.journal) || !g.journal.length || g.journal.length > 64
    || g.journal.some(e => !e || !past(e.time) || typeof e.title !== 'string' || typeof e.body !== 'string'
      || typeof e.art !== 'string' || !/^(saga|ev|screen)_[a-z_]+$/.test(e.art))
    || (g.challenge !== undefined && (phase(s) !== 'council' || typeof g.challenge !== 'string'
      || !/^[\w-]{1,128}$/.test(g.challenge)))) return false;
  if (!g.court) return !g.choices.length && g.pledge === undefined;
  const c = context(s,g);
  for (let act=0; act<g.choices.length; act++) {
    if (g.choices[act] === vigil.id) continue;
    const scene = sagaScene({...c,act,choices:g.choices.slice(0,act),decisions:g.decisions.slice(0,act)});
    if (!scene.choices.some(o => o.id === g.choices[act])) return false;
  }
  const p = g.pledge;
  if (p === undefined) return true;
  if (!p || c.act >= SAGA_ACTS || !past(p.start) || !Number.isFinite(p.base)
    || !int(p.target) || p.target < 1 || (p.decision !== undefined && !council(p.decision))
    || [p.done,p.extra,p.notified].some(v => v !== undefined && typeof v !== 'boolean')
    || (p.id === vigil.id && p.decision !== undefined)
    || (p.done && p.goal !== 'travel') || (p.extra && c.act !== 1)
    || (p.built !== undefined && (!Array.isArray(p.built) || !p.built.every(id => int(id) && id > 0 && id < s.nextId)))) return false;
  const o = planFor(sagaScene(c),p);
  return !!o && p.goal === o.goal && p.target <= o.target &&
    (['explore','study','gift'].includes(p.goal) || p.target === o.target) &&
    (p.goal === 'build') === (p.built !== undefined);
}
