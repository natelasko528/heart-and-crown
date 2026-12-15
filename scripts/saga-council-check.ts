import assert from 'node:assert/strict';
import { newGame, type State } from '../src/sim/sim';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { sagaAct, sagaView, type SagaContext, councilScene } from '../src/sim/saga';
import { SAGA_ACTS, sagaScene, sagaEnding } from '../src/sim/saga-story';
import { councilEpilogue, readCouncilEpilogue, inviteCouncil, readCouncilLetter, councilReply } from '../src/sim/saga-council';

function play(s: State, action: string) {
  assert.equal(sagaAct(s,sagaView(s).token,action), '', action);
}
function game() {
  const s = newGame({ seed:641897, difficulty:1, size:'small', tutorial:false });
  assert(!inviteCouncil(s));
  play(s, 'coop');
  play(s, 'court-1');
  play(s, 'supper');
  return s;
}

const s = game();
assert(!councilEpilogue(s));
const before = s.rng;
const msg = inviteCouncil(s)!;
const info = readCouncilLetter(msg.hash)!;
assert.equal(info.body,sagaView(s).body);
assert.deepEqual(info.actions.map(a=>a.detail),sagaView(s).actions.map(a=>a.detail));
assert.equal(info.ally,s.kingdoms[1].name);
assert(!msg.hash.includes(sagaView(s).token) && !msg.hash.includes(info.body));
assert(msg.hash.length < 160);
assert.equal(s.rng,before);
assert.equal(info.actions.length,3);
const saved: State = JSON.parse(JSON.stringify(s));
assert(looksLikeSave(saved) && canResume(saved));
assert.deepEqual(inviteCouncil(saved),msg);
for (const a of info.actions) {
  assert.equal(councilReply(saved,a.code)?.action.id, a.id);
  assert.equal(councilReply(saved,' '+a.code.toLowerCase().replace(/-/g,' ')+' ')?.action.id, a.id);
}
const other = game();
inviteCouncil(other);
assert(!councilReply(other,info.actions[0].code),'a different match with the same seed');
for (const bad of ['','<script>',msg.hash+'.',msg.hash.replace('supper','ride'),
  msg.hash.slice(0,-1),msg.hash.replace('supper','__proto__'),'#council='+'1'.repeat(10000)]) {
  assert.equal(readCouncilLetter(bad),undefined);
}
for (const bad of [msg.hash,' ','witness','mode',info.actions[0].code.slice(1),info.actions[0].code.replace('HC-W','HC-E')]) {
  assert(!councilReply(s,bad));
}
const next = inviteCouncil(s, true)!;
assert(next.replaced);
const reply = readCouncilLetter(next.hash)!.actions[0];
assert(!councilReply(s,info.actions[0].code));
assert.equal(councilReply(s,reply.code)?.action.id,'witness');
const accepted = councilReply(s,reply.code)!;
assert.equal(sagaAct(s,accepted.token,accepted.action.id),'');
assert.equal(s.saga!.pledge!.decision,'witness');
assert(!s.saga?.challenge && !councilReply(s,reply.code));
assert(sagaAct(s,accepted.token,accepted.action.id),'replayed decision');
assert.equal(s.saga!.trust,0,'nothing paid until Crown completes');
play(s,'claim');
assert.equal(s.saga!.trust,2);
play(s,'table');
const second = readCouncilLetter(inviteCouncil(s)!.hash)!;
assert(second.passage.includes('witness'),'prior assistance in next act');
assert(!councilReply(s,reply.code));
play(s,'mode');
assert(!councilReply(s,second.actions[0].code) && !inviteCouncil(s));
play(s,'mode');
assert(!councilReply(s,second.actions[0].code));
const fallen = game();
const previous = readCouncilLetter(inviteCouncil(fallen)!.hash)!.actions[1].code;
fallen.kingdoms[1].alive = false;
assert(!councilReply(fallen,previous));
const blocked = readCouncilLetter(inviteCouncil(fallen)!.hash)!;
assert(!blocked.actions.find(a=>a.id==='envoy')!.code);
assert(councilReply(fallen,blocked.actions.find(a=>a.id==='stores')!.code));

// Every distinct valid branch is reconstructable without exporting history.
const visited = new Set<string>();
function visit(choices:string[]) {
  const c: SagaContext = {act:choices.length,choices,decisions:[],side:[],ally:'Staghold',ruler:'Duchess Isolde',
    bond:'neutral',breaches:0,trust:0,road:'',general:'the general',realm:'the realm',cooperative:true};
  const act = c.act+1;
  for (const option of sagaScene(c).choices) {
    const key = act+'-'+option.id;
    if (!visited.has(key)) {
      const scene = councilScene(act,option.id,c.bond,c.ally);
      assert(scene && scene.body.includes(option.label),key);
      visited.add(key);
    }
    if (act<SAGA_ACTS) visit([...choices,option.id]);
  }
}
visit([]);
visit(['vigil']);

// Every published verdict survives as a read-only ending. The receiver sees
// the effect of their choices even after the last playable chapter.
const finale = game(), g = finale.saga!;
delete g.pledge;
const court = finale.kingdoms[g.court];
let endings = 0;
for(const verdict of ['compact','charter','chapter','customs','crown','vigil']) {
  for (const bond of ['unknown','neutral','ally','war','broken','fallen'] as const) {
    for (const trust of [-2,1,4,8]) {
      g.bond = bond;
      g.breaches = trust === 8 ? 1 : 0;
      g.trust = trust;
      const opening = ['supper','ride','hire'][endings%3];
      const hearing = verdict === 'compact' ? 'parley' : verdict === 'customs' ? 'bailiff' : 'jury';
      g.choices = [opening,'psalter','courier','exile','signal','levy',hearing,verdict];
      g.decisions = ['witness','envoy','stores','witness','envoy','stores','',verdict==='vigil'?'':['witness','envoy','stores'][endings%3]];
      g.side = trust === 1 || trust === 4 ? ['lanterns','names','watch'] : [];
      const end = sagaEnding({...g,act:SAGA_ACTS,ally:court.name,ruler:court.ruler,realm:'Your Realm',general:'Secret',road:''});
      g.journal = [{...end,time:finale.time}];
      const link = councilEpilogue(finale)!;
      assert.deepEqual(readCouncilEpilogue(link),end);
      assert(!readCouncilEpilogue(link.slice(0,-1)) && !readCouncilLetter(link));
      assert(!link.includes('Secret') && !councilReply(finale,link));
      endings++;
    }
  }
}
console.log('Council passed',visited.size,'distinct pledges and',endings,'epilogues, one-use replies, save, broken links, turn changes and alliance loss.');
