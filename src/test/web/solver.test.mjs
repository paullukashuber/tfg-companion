import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeSolver } from '../../../src/main/resources/companion_web/js/solver.js';

test('website solver gives exactly the in-game solver\'s sequences', () => {
  const fixtures = JSON.parse(readFileSync(new URL('../../../build/solver-fixtures.json', import.meta.url)));
  assert.ok(fixtures.length > 1000);
  for (const f of fixtures) assert.deepEqual(makeSolver(f.target, f.rules).solve(f.work, ...f.last), f.steps, JSON.stringify(f));
});
