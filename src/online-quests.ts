import { img } from './app';
import { DT } from './sim/data';
import { armyRoster, chronicle, fmtTime, isDone, type Kingdom, type State } from './sim/sim';

// One tale per five minutes. The second chapter follows what actually happened
// in the first. A fast win leaves breathing room without spawning more prizes.
const SECOND = Math.round(1 / DT);
const SPAN = 150 * SECOND;
const WINDOW = 120 * SECOND;
const prize = (wins: number) => [10, 6, 4][wins] ?? 2;

const goals = {
  hearth: { n: 3, label: 'Shelter', task: 'Add farms, cottages or granaries.' },
  works: { n: 3, label: 'Supplies', task: 'Add lumber camps, farms or quarries.' },
  ink: { n: 2, label: 'Learning', task: 'Finish studies or add monasteries or universities.' },
  port: { n: 2, label: 'Trade', task: 'Add markets, granaries, harbors or ships.' },
  levy: { n: 2, label: 'Muster', task: 'Add companies, barracks or watchtowers.' },
  steel: { n: 2, label: 'Defense', task: 'Defeat rival companies, raze sites or add watchtowers or barracks.' },
  guild: { n: 2, label: 'Craft', task: 'Finish building upgrades or add quarries, mines or markets.' },
  watch: { n: 40, label: 'Watch', task: 'Order companies to Hold at least 4 tiles from their own keep.' },
  road: { n: 50, label: 'Patrol', task: 'Keep companies at least 7 tiles from their own keep.' },
};
type Goal = keyof typeof goals;
type Chapter = [title: string, goal: Goal, story: string, success: string, miss: string];
type Tale = [image: string, opening: Chapter, won: Chapter, lost: Chapter];

// Each third of a 15-minute match draws from its own pool. Longer matches
// visit the other tales in each pool, without consuming the combat RNG.
const tales: Tale[] = [
  ['wanderers',
    ['The empty cradles', 'hearth', 'Carts reach the gates with cradles tied to their roofs. The families have walked since the first frost.', 'A chimney smokes for every family.', 'The carts turn toward the moor.'],
    ['A school for Linn', 'ink', 'Linn scratches letters in the soot of her new hearth. Her mother offers to teach the whole village.', 'Linn signs the first page of the village register.', 'Linn keeps writing in soot.'],
    ['Lanterns on the moor', 'road', 'A wheel has broken in the mist. Search the outer roads for the missing carts.', 'Every lantern comes home in pairs.', 'By dawn the wheel tracks are under snow.']],
  ['masons',
    ['The broken span', 'works', 'The river has taken three arches of the old bridge. Master Eda needs beams, stone and bread for her crew.', 'Eda sets the keystone at dusk.', 'Only the ferry still crosses.'],
    ['The first crossing', 'watch', 'A procession waits on the new bridge. Set a watch along the road before the toll thieves return.', 'Children run across ahead of the wagons.', 'The procession waits for daylight.'],
    ['Two copper pennies', 'port', 'The ferry costs two pennies. Find merchants to buy passage for the families stranded on the bank.', 'A grain factor buys every seat.', 'The boatman takes his oars indoors.']],
  ['scholar',
    ['The salt book', 'ink', 'Sister Nell has one night to copy a sea chart before the salt eats through the vellum.', 'The last shoal goes down in blue ink.', 'The coastline crumbles to dust.'],
    ['A harbor in the reeds', 'port', 'The copy shows a sheltered inlet. Merchants gather with ropes and folded sails.', 'A new quay opens beside the reeds.', 'The merchants seek another shore.'],
    ['Footprints in the salt', 'road', 'With the chart lost, Nell asks scouts to follow the old salt road on foot.', 'They return with a sack of shells and a better map.', 'The tracks end in a salt marsh.']],
  ['bandits',
    ['Black feathers', 'road', 'An arrow tipped with crow feathers pins a ransom note to the gate. Follow the raiders beyond the fields.', 'The trail leads to a charcoal kiln.', 'The riders vanish in the rain.'],
    ['The charcoal kiln', 'steel', 'The prisoners tap a rhythm on the kiln wall. Break the siege before the signal stops.', 'The captives step out blinking.', 'Only smoke escapes the kiln.'],
    ['A second arrow', 'watch', 'A second note names the next farmhouse. Post guards beyond the gates.', 'The farmer finds a snapped bow in the rye.', 'The family abandons the farm.']],
  ['merchant',
    ['The silent fair', 'port', 'A bell hangs over an empty square. Old Ren promises a silver penny to the first trader to ring it.', 'A shipwright claims the penny.', 'Ren carries the bell home.'],
    ['The bronze guild', 'guild', 'The fair attracts founders who can cast a bell for every town, if the workshops can bear the heat.', 'Nine bells sound together at noon.', 'The founders run short of bronze.'],
    ['A supper for strangers', 'hearth', 'With no trade to pay their way, the last peddlers ask for shelter.', 'Ren serves hot broth in the market square.', 'The peddlers sleep beneath their stalls.']],
  ['deserters',
    ['The ash company', 'levy', 'A captain brings back a banner singed at the edges. She asks for volunteers to carry it again.', 'New hands lift the old colors.', 'The captain rolls up the banner.'],
    ['A hill of cinders', 'road', 'The company sets out to recover the names of those who fell beyond the farms.', 'The captain returns with a long list of names.', 'The hill keeps its secrets.'],
    ['Names in the margin', 'ink', 'The captain offers a torn muster roll to the scribes. Half the names are lost to fire.', 'Every family gets a letter.', 'The torn roll goes into the archive.']],
  ['fire',
    ['Night of sparks', 'watch', 'Brush fires run along the ridge. Station lookouts where they can warn the sleeping farms.', 'The alarm sounds in time.', 'The shepherds flee through sparks.'],
    ['A line of buckets', 'levy', 'The fields are clear of people. Raise a bucket line to save their barns.', 'The last ember hisses out.', 'The barns burn until morning.'],
    ['Ash and apples', 'hearth', 'The shepherds carry their last apples in a shawl. Give them somewhere to plant the seeds.', 'An orchard takes root by the gate.', 'They leave the seeds beside the road.']],
  ['relic',
    ['The copper saint', 'guild', 'A hollow statue washes ashore. A voice inside asks a smith to cut the copper open.', 'A young stowaway tumbles out.', 'The hinges hold fast.'],
    ['The stowaway’s oath', 'steel', 'The child names the men who sank the pilgrim ship. Protect the witness from their blades.', 'The child gives evidence before the court.', 'The witness disappears into the crowd.'],
    ['Under the gilding', 'ink', 'Faint lettering runs around the locked base. Find someone who can read the catchword.', 'One whispered word springs the lock.', 'The last letter remains a mystery.']],
  ['laststand',
    ['The red ford', 'steel', 'A scout brings back a strip of red cloth. The ford has fallen and the rear guard needs relief.', 'The rear guard crosses under cover.', 'The red pennant still flies over the ford.'],
    ['The long way home', 'works', 'The survivors have a bridge to mend and hungry mouths to feed.', 'They carry the last wounded rider home.', 'The riders make camp on the bank.'],
    ['A road through barley', 'road', 'The ford is lost. Seek another way back through the high fields.', 'The scouts find a track behind the mill.', 'The barley bends over an empty road.']],
];

interface RoomQuest {
  round: number;
  tale: number;
  chapter: 1 | 2 | 3;
  base: number[];
  progress: number[];
  wins: number[];
  result?: { tick: number; participants: number[]; winners: number[] };
}
declare module './sim/sim' {
  interface State { roomQuest?: RoomQuest }
}
export const questDigest = (s: State) => s.roomQuest ?? null;
const chapter = (q: RoomQuest) => tales[q.tale][q.chapter];
const timed = (g: Goal) => g === 'watch' || g === 'road';
const start = (q: RoomQuest) => q.round * SPAN;
const goalSize = (g: Goal) => goals[g].n * (timed(g) ? SECOND : 1);

// Only completed, standing assets count toward net growth. Boarding a ship,
// starting an upgrade, selling a gift or laying a wall cannot earn points.
function score(s: State, k: Kingdom, g: Goal) {
  let n = 0;
  if (timed(g)) {
    const d = g === 'watch' ? 4 : 7;
    for (const c of s.companies) {
      if (c.owner !== k.id || c.hp <= 0 || c.route !== undefined) continue;
      if (g === 'watch' && c.order.kind !== 'hold') continue;
      if ((c.x-k.hx-.5)**2 + (c.y-k.hy-.5)**2 >= d*d && ++n === 2) break;
    }
    return n;
  }
  if (g === 'ink') n = k.techs.length;
  if (g === 'steel') n = k.stats.kills + k.stats.razed;
  if (g === 'levy') n = armyRoster(s,k.id).length;
  if (g === 'port') n = s.ships?.filter(v => v.owner === k.id && v.hp > 0).length ?? 0;
  for (const b of s.buildings) {
    if (b.owner !== k.id || b.hp <= 0 || !isDone(b)) continue;
    const t = b.type;
    switch (g) {
      case 'hearth': if (t === 'cottage' || t === 'farm' || t === 'granary') n++; break;
      case 'works': if (t === 'lumber' || t === 'farm' || t === 'quarry') n++; break;
      case 'ink': if (t === 'monastery' || t === 'university') n++; break;
      case 'port': if (t === 'harbor' || t === 'market' || t === 'granary') n++; break;
      case 'levy': case 'steel': if (t === 'tower' || t === 'barracks') n++; break;
      case 'guild':
        if (t === 'quarry' || t === 'mine' || t === 'market') n++;
        n += (b.tier ?? 1) - 1;
        break;
    }
  }
  return n;
}

function begin(s: State, round: number): RoomQuest {
  const old = s.roomQuest;
  const pair = Math.floor(round / 2);
  const pool = pair % 3;
  const tale = pool*3 + (Math.floor(s.seed / 3**pool) + Math.floor(pair/3)) % 3;
  const part = round % 2 === 0 ? 1 : old?.result?.winners.length ? 2 : 3;
  const g = tales[tale][part][1];
  const base = s.kingdoms.map(k => k.human && k.alive && !timed(g) ? score(s,k,g) : 0);
  return { round, tale, chapter: part, base, progress: base.map(() => 0), wins: old?.wins ?? base.map(() => 0) };
}

export function tickQuests(s: State) {
  if (!s.multiplayer || s.over) return;
  const round = Math.floor(s.tick / SPAN);
  if (round !== s.roomQuest?.round) {
    s.roomQuest = begin(s,round);
    chronicle(s,questNotice(s),'quest');
    return;
  }
  const q = s.roomQuest;
  if (q.result) return;
  const g = chapter(q)[1];
  const alive = s.kingdoms.filter(k => k.human && k.alive);
  if (!alive.length) return;
  for (const k of alive) {
    const n = score(s,k,g);
    q.progress[k.id] = timed(g) ? q.progress[k.id]+n : Math.max(0,n-q.base[k.id]);
  }
  // Settle after every seat has played this tick, including the deadline.
  // Only surviving allies supply progress and raise the shared requirement.
  const n = goalSize(g);
  const winners = s.coop ? (alive.reduce((a,k) => a+q.progress[k.id],0) >= n*alive.length ? alive : [])
    : alive.filter(k => q.progress[k.id] >= n);
  if (!winners.length && s.tick < start(q)+WINDOW) return;
  q.result = {tick:s.tick,participants:alive.map(k => k.id),winners:winners.map(k => k.id)};
  for (const k of winners) {
    k.res.gold += prize(q.wins[k.id]);
    q.wins[k.id]++;
  }
  chronicle(s,questNotice(s),'quest');
}

const left = (s: State, tick: number) => fmtTime(Math.max(0,Math.ceil((tick-s.tick)/SECOND)));
const next = (s: State,q: RoomQuest) => start(q)+SPAN < s.limit*SECOND ? 'Next in '+left(s,start(q)+SPAN) : 'Final chapter';
const value = (g: Goal, n: number) => timed(g) ? Math.floor(n/SECOND)+'s' : String(n);
function tally(s: State, q: RoomQuest, seat: number) {
  const g = chapter(q)[1];
  const ids = s.coop ? q.result?.participants ?? s.kingdoms.filter(k => k.human && k.alive).map(k => k.id) : [seat];
  const count = ids.reduce((n,i) => n+q.progress[i],0);
  const target = goalSize(g)*ids.length;
  return { count, target, text: value(g,count)+'/'+value(g,target) };
}

export function questNotice(s: State) {
  const q = s.roomQuest;
  if (!q || s.over) return '';
  const [title,g] = chapter(q);
  if (!q.result) return title+' · '+goals[g].task+' 2 min';
  const winners = q.result.winners;
  if (!winners.length) return title+' · Time ran out';
  return title+' · '+(s.coop ? 'Team success' : winners.length > 1 ? 'Tied finish' : s.kingdoms[winners[0]].name+' wins');
}

export function questLine(s: State, seat: number) {
  const q = s.roomQuest;
  if (!q || s.over) return 'Quests';
  if(s.escorted!==undefined)return 'Escorts '+s.escorted+'/3 · Quests';
  if (q.result) {
    const won = q.result.winners.includes(seat);
    return (won ? '+'+prize(q.wins[seat]-1)+' gold' : q.result.winners.length ? 'Claimed' : 'Expired')+' · '+next(s,q);
  }
  const g = chapter(q)[1];
  return goals[g].label+' '+tally(s,q,seat).text+' · '+left(s,start(q)+WINDOW);
}

export function questShortcut(s: State, hasCompany: boolean) {
  const q=s.roomQuest;
  if(!q||q.result||s.over)return '';
  const g=chapter(q)[1];
  if(timed(g))return hasCompany?'Army':'Recruit';
  if(g==='ink')return 'Study';
  if(g==='levy')return 'Recruit';
  if(g==='steel'&&hasCompany)return 'Army';
  return 'Build';
}

export function questPanel(s: State, seat: number, player: (id: number) => string) {
  const q = s.roomQuest;
  if (!q) return '';
  const [title,g,story,success,miss] = chapter(q);
  const result = q.result;
  const won = !!result?.winners.length;
  const payout = (id: number) => prize(q.wins[id]-Number(!!result?.winners.includes(id)));
  const status = !result ? left(s,start(q)+WINDOW)+' left' : !won ? 'Expired' :
    !s.coop && result.winners.length>1 ? 'Tie' : 'Complete';
  const rows = s.kingdoms.filter(k => k.human).map(k => {
    const id = k.id, winner = result?.winners.includes(id);
    const playing = result ? result.participants.includes(id) : k.alive;
    const award = winner ? '+'+payout(id)+' gold' : !playing ? 'Fallen' :
      result ? '—' : payout(id)+' gold';
    return `<div class="mq-row${winner?' mq-win':''}"><span>${player(id)}${id===seat?' · You':''}</span>
      <b>${playing ? value(g,q.progress[id]) : '—'}</b><span>${award}</span></div>`;
  }).join('');
  const { count,target,text } = tally(s,q,seat);
  const rules = s.coop ? 'Surviving allies pool their progress and each earn gold.' :
    'First to the target wins. Finish on the same game tick (0.2s) to share victory. Each earns full gold.';
  const scoring = timed(g) ? 'Up to two companies per realm earn time together. Routing troops and passengers don’t count.' :
    'Each adds one point. Only net gains this chapter count. Finish construction to earn points.';
  const escort=s.escorted===undefined?'':`<div class="mq-goal">
    <b>Escort · ${s.escorted}/3 guarded deliveries</b>
    <span>Open Realms and arrange a trade with an ally. Station troops on the middle of the road.
    Keep a general or company from either trading realm within 2½ tiles of the wagon for one second during the middle half of its journey.
    Only successful exchanges count. Escort three for an early team win, or win by conquest or prestige.</span>
    <progress aria-label="Escorted deliveries" value="${s.escorted}" max="3"></progress>
  </div>`;
  return `<article class="mq"><section>${escort}
    <header><img alt="" src="${img('ev_'+tales[q.tale][0])}"><div>
      <small>${s.coop?'Team quest':'Race'} · Part ${q.chapter===1?1:2} of 2</small><b>${title}</b></div><strong>${status}</strong></header>
    <p>${story}</p>
    ${result ? `<div class="mq-end">${won?success:miss}<small>${next(s,q)}</small></div>` :
      `<div class="mq-goal"><b>${goals[g].task}</b>
      <div>${s.coop?'Team':'You'} · ${text}</div><progress aria-label="Quest progress" value="${count}" max="${target}"></progress>
      <span>${scoring}</span></div>`}
    </section><section><small>${result?'Final progress':'Progress'} · ${s.coop?'Shared goal':'Individual goal'} ${value(g,target)}</small>
    ${rows}
    <footer>${rules} Wins pay 10, 6, 4, then 2 gold each. Quests give no prestige.</footer>
  </section></article>`;
}
