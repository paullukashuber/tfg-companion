import test from 'node:test';
import assert from 'node:assert/strict';
import { mix, most } from '../../../src/main/resources/companion_web/js/alloy.js';

const bronze = [{ min: .88, max: .92 }, { min: .08, max: .12 }];
test('the next total that whole ingots can make', () => {
  assert.deepEqual(mix(bronze, 10), [9, 1]);
  assert.deepEqual(mix(bronze, 8), [8, 1], '8 does not divide, 9 does');
});
test('what you own changes the mix, as long as it works', () => {
  assert.deepEqual(mix(bronze, 25, [22, 9]), [22, 3], 'without the limit it takes 23 copper');
  assert.deepEqual(mix(bronze, 25, [1, 1]), mix(bronze, 25), 'too little: the plain recipe');
});
test('the most your ingots make', () => {
  assert.deepEqual(most(bronze, [100, 3]), [34, 3]);
  assert.deepEqual(most(bronze, [9, 500]), [9, 1]);
  assert.equal(most(bronze, [100, 0]), null);
  assert.equal(most(bronze, [3, 3]), null);
  assert.deepEqual(most([{ min: .5, max: .5 }, { min: .5, max: .5 }], [40000, 30000]), [30000, 30000]);
});
