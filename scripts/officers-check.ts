// Run with npx tsx scripts/officers-check.ts
import assert from 'node:assert/strict';
import { canResume, looksLikeSave } from '../src/sim/checkpoint';
import { DT } from '../src/sim/data';
import { generals, generalName } from '../src/sim/generals';
import { appointOfficer, MIN_TERM, NAME_LIMIT, officerBonus, officerRoster, renameOfficer, validOfficer } from '../src/sim/officers';
import { newGame, step, type State } from '../src/sim/sim';

const realm = () => newGame({seed: 4242, difficulty: 1, size: 'small', tutorial: false});
const save = (s: State): State => JSON.parse(JSON.stringify(s));
function wait(s: State, seconds: number) {
  for (let i = 0; i < Math.round(seconds / DT); i++) step(s);
}

// A legacy game has its original commander until the player makes a change.
{
  const s = realm(), before = JSON.stringify(s);
  const {current, candidates} = officerRoster(s);
  assert.equal(current.name, generalName(s, 0));
  assert.equal(current.id, 'rowan');
  assert.equal(candidates.length, 3);
  assert.deepEqual(officerBonus(s, 0), current.bonus);
  assert.equal(JSON.stringify(s), before);
  assert.equal(appointOfficer(s, 'constructor'), 'That officer is unavailable.');
  assert(appointOfficer(s, current.id));
  for (const bad of ['', ' ', 'A'.repeat(NAME_LIMIT + 1), '<img src=x>', 'Y & Co', 'A\u202eB', 'HUGH IRONWOOD']) {
    assert(renameOfficer(s, bad), bad);
  }
  assert.equal(JSON.stringify(s), before);
  assert.equal(renameOfficer(s, "  A\u0301ine  O'Faoláin  "), '');
  assert.equal(generalName(s, 0), "Áine O'Faoláin");
  const o = generals(s)[0].officer;
  assert(validOfficer(o));
  assert(looksLikeSave(s) && canResume(s));
  for (const bad of [null, [], {}, {...o, id:'invalid'}, {...o, availableAt:-1}, {...o, availableAt:Infinity},
    {...o, name:'Different'}, {...o, aliases:null}, {...o, aliases:{...o.aliases, rogue:'Name'}},
    {...o, aliases:{...o.aliases, maud:'<b>bad</b>'}}, {...o, aliases:{...o.aliases, hugh:'Edith Bell'}}]) {
    assert(!validOfficer(bad));
  }
}

// Dismissal costs nothing and keeps control possible even with an empty purse.
{
  const s = realm(), g = generals(s)[0], treasury = s.kingdoms[0].res;
  treasury.gold = 0;
  assert(appointOfficer(s, 'hugh'));
  assert.equal(appointOfficer(s, 'captain'), '');
  assert.equal(treasury.gold, 0);
  assert.equal(officerBonus(s, 0).radius, 0);
  assert.equal(officerRoster(s).candidates.length, 4);
  assert(appointOfficer(s, 'captain'));
  assert(appointOfficer(s, 'rowan'));
  assert(validOfficer(g.officer) && canResume(s));
  treasury.gold = 32;
  assert.equal(appointOfficer(s, 'hugh'), '');
  assert.equal(treasury.gold, 0);
  assert.equal(officerBonus(s, 0).cohesion, .6);
  assert(appointOfficer(s, 'captain'));
}

// One paid commission per term, exact costs and no reset of field state.
{
  const s = realm(), g = generals(s)[0], rival = generals(s)[1];
  const k = s.kingdoms[0];
  k.res.gold = 160.75;
  g.hp = 47;
  g.order = 'follow';
  g.readyAt = 45;
  g.strikeAt = 1;
  assert.equal(renameOfficer(s, 'Brynn Grey'), '');
  const before = save(s);
  assert.equal(appointOfficer(s, 'edith'), '');
  assert.equal(generalName(s, 0), 'Edith Bell');
  assert.equal(k.res.gold, 128.75);
  assert.equal(officerBonus(s, 0).morale, .65);
  assert.equal(officerBonus(s, 0).cohesion, 0);
  assert.equal(generals(s)[0], g);
  assert.equal(generals(s)[1], rival);
  before.kingdoms[0].res.gold -= 32;
  generals(before)[0].officer = g.officer;
  assert.deepEqual(save(s), before);
  assert.equal(renameOfficer(s, 'Nessa Reed'), '');
  assert.match(appointOfficer(s, 'maud'), /30s/);
  assert(appointOfficer(s, 'captain'));
  assert.equal(k.res.gold, 128.75);
  assert(looksLikeSave(s) && canResume(s));

  const resumed = save(s);
  assert.equal(generalName(resumed, 0), 'Nessa Reed');
  wait(resumed, MIN_TERM - DT);
  assert(appointOfficer(resumed, 'rowan'));
  wait(resumed, DT);
  assert.equal(appointOfficer(resumed, 'rowan'), '');
  assert.equal(generalName(resumed, 0), 'Brynn Grey');
  wait(resumed, MIN_TERM);
  assert.equal(appointOfficer(resumed, 'captain'), '');
  assert.equal(appointOfficer(resumed, 'edith'), '');
  assert.equal(generalName(resumed, 0), 'Nessa Reed');
  assert(looksLikeSave(resumed) && canResume(resumed));
}

// Being hurt or recovering blocks personnel changes, including dismissal.
{
  const s = realm(), g = generals(s)[0];
  g.hurtAt = s.time;
  assert.match(appointOfficer(s, 'maud'), /8s/);
  assert(appointOfficer(s, 'captain'));
  g.hp = 0;
  g.downUntil = s.time + 24;
  assert.match(appointOfficer(s, 'hugh'), /recover/);
  assert(appointOfficer(s, 'captain'));
  assert.equal(renameOfficer(s, 'Alys du Pré'), '');
  assert.equal(g.hp, 0);
  s.kingdoms[0].alive = false;
  assert(renameOfficer(s, 'Eleanor'));
  assert(appointOfficer(s, 'captain'));
}
console.log('Officers passed · names and saves, hire and dismiss, costs, command continuity and cooldowns.');
