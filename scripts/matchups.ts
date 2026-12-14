// Same starting map, pace, personalities and planner for seat zero.
// Decisions and cards are automated. This compares pressure and reveals
// stuck games, but cannot estimate win rates for people.
// Run with SEED=77877 node_modules/.bin/tsx scripts/matchups.ts
import {newGame, step, getB, aiHook, aiEconomy, resolveEvent, EVENTS, canAfford, fmtTime, companiesOf} from '../src/sim/sim';
import {aiProjects} from '../src/sim/projects';
import {chapterObjectives, chooseRoad, missionState, roadOpen, skipObjective} from '../src/sim/missions';
import '../src/sim/ai';

const seed = Number(process.env.SEED || 77877);
const pace = 'standard';
const roads = ['learning','conquest','cathedral'] as const;
for (const road of roads) for (const difficulty of [0,1,2]) {
  const s = newGame({seed,difficulty,pace,tutorial:false,size:'small',personalities:['expansionist','warlord','expansionist']});
  const [h, ...others] = s.kingdoms;
  h.ai.aim=road;
  h.autoAb=true;
  const hp=s.kingdoms.map(k=>getB(s,k.keepId)!.hp);
  let prevWars = '00', hits = Infinity, maxEngaged=0, minHP=hp[0];
  let events: string[]=[], times: string[]=[];
  const add = (label:string) => events.push(fmtTime(s.time)+' '+label);
  while(!s.over && s.tick < 34000) {
    step(s);
    if (s.over) break;
    if (s.event) {
      const e=s.event;
      const chosen=EVENTS[e.id].choices.findIndex(c=> {
        const cost=c.costFn?.(e.data) ?? c.cost;
        return !c.why?.(s,h,e.data) && (!cost || canAfford(h,cost))
      });
      if (chosen < 0) throw Error(e.id);
      if (/league|tribu|pact|lastpush|peace|wedding|raid/.test(e.id)) add(e.id+'#'+chosen);
      resolveEvent(s,chosen);
    }
    if(s.time>=h.ai.next) {
      if (!missionState(s).road && roadOpen(s)) chooseRoad(s,road);
      for (const objective of chapterObjectives(s)) if(objective.canSkip && !objective.opt && missionState(s).ch < 4) skipObjective(s,objective.id);
      // All other seats use the actual match difficulty. Run the decisions
      // for seat zero under one constant profile across all three trials.
      const level=s.difficulty;
      try {
        s.difficulty=1;
        aiHook(s,h);
        const committed=h.road;
        aiEconomy(s,h);
        h.road=committed;
        aiProjects(s,h);
      } finally {s.difficulty=level;}
    }
    const wars=s.war[0].slice(1).join('');
    if (wars !== prevWars) {add('war='+wars); prevWars=wars}
    if (s.tick%5 === 0) {
      const hpNow=getB(s,h.keepId)!.hp;
      if(hpNow < hp[0] && hits===Infinity) {hits=s.time; add('keep hurt')}
      const engaged=s.companies.filter(c=>c.owner>0 && s.war[0][c.owner] && Math.hypot(c.x-h.hx,c.y-h.hy)<8).length;
      maxEngaged=Math.max(maxEngaged,engaged);
      minHP=Math.min(minHP,hpNow);
      if(s.tick%3000===0) times.push(fmtTime(s.time)+' '+s.kingdoms.map(k=>[companiesOf(s,k.id).length,k.techs.length,k.stats.lost,k.stats.keeps||0].join('/')).join(' '));
    }
  }
  if(!s.over) throw Error('Unfinished game '+[seed,road,difficulty]);
  console.log(JSON.stringify({seed,pace,road,difficulty,planner:'Knight',hp,aims:others.map(k=>k.ai.aim),times,events,maxEngaged,minHP,end:fmtTime(s.time),winner:s.over?.winner,win:s.over?.type,stats:s.kingdoms.map(k=>k.stats)}));
}
