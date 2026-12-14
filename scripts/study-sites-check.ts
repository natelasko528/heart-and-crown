import assert from 'node:assert/strict';
import { newGame } from '../src/sim/sim';
import { T, type BType } from '../src/sim/data';
import { practicalStudy, previewStudy } from '../src/sim/studies';

const s = newGame({seed:40565, size:'small', tutorial:false, difficulty:1});
const k = s.kingdoms[0];
const tile = (x: number, y: number) => y * s.w + x;
const clear = () => {
  s.terrain.fill(T.GRASS);
  s.bAt.fill(0);
  s.explored.fill(1);
  s.buildings.length = 1;
  k.techs = [];
};
function place(type: BType, x: number, y: number) {
  const b = {...s.buildings[0], type, x, y, id: s.buildings.length+1, owner:k.id, prog:1, hp:100};
  s.buildings.push(b);
  s.bAt[tile(x,y)] = b.id;
  return b;
}
for (const [type,id] of [['farm','crop_rotation'],['lumber','forestry'],['quarry','masonry'],['harbor','guilds']] as const) {
  clear();
  if (type === 'farm') {
    s.terrain[tile(6,5)] = T.FORD;
    assert.equal(previewStudy(s,k,type)(5,5).gain,undefined);
    s.terrain[tile(5,5)] = T.FERTILE;
  } else if (type === 'harbor') {
    s.terrain[tile(5,5)] = T.WATER;
  } else {
    if (type === 'quarry') s.terrain[tile(5,5)] = T.HILL;
    for (const y of [4,5,6]) s.terrain[tile(6,y)] = type === 'lumber' ? T.FOREST : T.HILL;
  }
  const sight = tile(type === 'harbor' ? 5 : 6,5);
  s.explored[sight] = 0;
  assert.equal(previewStudy(s,k,type)(5,5).gain,undefined);
  s.explored[sight] = 1;
  const before = JSON.stringify(s);
  assert.equal(previewStudy(s,k,type)(5,5).gain,id);
  assert.equal(JSON.stringify(s),before);
  const b = place(type,5,5);
  b.prog = .1;
  assert.equal(practicalStudy(s,k,id)?.active,false);
  assert.equal(previewStudy(s,k,type)(5,5).gain,undefined);
  b.prog = 1;
  assert.equal(practicalStudy(s,k,id)?.active,true);
  b.hp = 0;
  assert.equal(practicalStudy(s,k,id)?.active,false);
  k.techs.push(id);
  assert.equal(previewStudy(s,k,type)(5,5).gain,undefined);
}
clear();
for (const x of [5,11]) {
  place('quarry',x,5);
  for (const y of [4,5,6]) s.terrain[tile(x+1,y)] = T.HILL;
}
assert.equal(previewStudy(s,k,'mine')(6,5).loss,undefined);
place('mine',6,5);
assert.ok(practicalStudy(s,k,'masonry')?.active);
assert.equal(previewStudy(s,k,'mine')(12,5).loss,'masonry');
place('mine',12,5);
assert.equal(practicalStudy(s,k,'masonry')?.active,false);
console.log('Placement matches active research for four subjects, fog, construction, and redundant quarries.');
