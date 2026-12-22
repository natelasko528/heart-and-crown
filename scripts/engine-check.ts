// npx tsx scripts/engine-check.ts — versions: a newer build's save or recording is kept and named, never called damaged.
import assert from 'node:assert/strict';
import { isNewer, looksLikeSave } from '../src/sim/checkpoint';
import { CONTENT, DT } from '../src/sim/data';
import { newGame, step } from '../src/sim/sim';
import { Journal, Playback } from '../src/online-journal';
import { createMatch, defaults } from '../src/online-match';

const s = newGame({ pace: 'standard', difficulty: 1, size: 'small', seed: 11, tutorial: false, headless: true });
for (let i = 0; i < 20 / DT; i++) step(s);
const plain = JSON.parse(JSON.stringify(s));
assert.equal(isNewer(plain), false, 'saves without a stamp are old, not new');
assert.ok(looksLikeSave(plain));
assert.equal(isNewer({ ...plain, content: CONTENT }), false);
assert.ok(looksLikeSave({ ...plain, content: CONTENT }));
assert.equal(isNewer({ ...plain, content: CONTENT + 1 }), true);
assert.equal(isNewer({ v: 2 }), true);
assert.equal(looksLikeSave({ ...plain, content: 'x' as unknown as number }), false);
console.log('PASS  old and current saves load; newer content is recognised');

const data = new Journal(4, 2, defaults).snapshot(createMatch({ ...defaults, players: 2, seed: 4 }));
new Playback(data);
const book = JSON.parse(data);
assert.equal(book.format, 'hc-replay-3');
assert.equal(book.content, CONTENT);
book.content = CONTENT + 1;
assert.throws(() => new Playback(JSON.stringify(book)), /newer version/);
console.log('PASS  a recording from a newer build is refused politely');
