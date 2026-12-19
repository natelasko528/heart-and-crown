import assert from 'node:assert/strict';
import { fieldDefaults,frameSummary,readFieldSettings,weatherGain } from '../src/field-preferences';
assert.deepEqual(readFieldSettings({hud:'bad',rendering:'__proto__',zoomSpeed:0}),fieldDefaults);
assert.deepEqual(readFieldSettings({...fieldDefaults,weatherMix:'mute',panSpeed:'slow'}),{...fieldDefaults,weatherMix:'mute',panSpeed:'slow'});
assert.equal(weatherGain.mute,0);
assert.deepEqual(frameSummary(Array(50).fill(20)),{fps:50,p95:20});
assert.equal(frameSummary([64,50,...Array(18).fill(15)]).p95,50);
console.log('PASS invalid preference fallback and rolling frame statistics');
