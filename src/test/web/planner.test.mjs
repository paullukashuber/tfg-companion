import test from 'node:test';
import assert from 'node:assert/strict';
import { Planner, overclock, tierOf } from '../../../src/main/resources/companion_web/js/planner.js';

const cats = ['minecraft:crafting', 'gtceu:assembler', 'gtceu:macerator_recycling'].map(id => ({ id }));
const T = { machine: 0, plate: 1, ingot: 2, log: 3, planks: 4, hammer: 5, block: 6, byproduct: 7, a: 8, b: 9 };
const stacks = [['m:machine'], ['m:iron_plate'], ['m:iron_ingot'], ['m:oak_log'], ['m:oak_board'], ['m:steel_hammer'], ['m:iron_block'], ['m:slag'], ['m:aaa'], ['m:bbb']].map(([id]) => [id, id, 0]);
const lists = [['#item:forge:tools/hammers', [5]], ['#item:x:any', [1, 4]]];
const recipes = [
  [0, 'machine', [1, 3, 1, 4, 2, 1, -2, 1, 1], [0, 1, 1], []],
  [0, 'plate', [2, 2, 1], [1, 1, 1], []],
  [0, 'boards', [3, 1, 1], [4, 4, 1], []],
  [0, 'unpack', [6, 1, 1], [2, 9, 1], []],
  [0, 'pack', [2, 9, 1], [6, 1, 1], []],
  [2, 'scrap', [0, 1, 1], [1, 3, 1], []],
  [1, 'machine_mv', [1, 1, 1], [0, 1, 1], [], { eu: 120, volt: 120, ticks: 100 }],
  [0, 'a_from_b', [9, 1, 1], [8, 1, 1], []],
  [0, 'b_from_a', [8, 1, 1], [9, 1, 1], []],
  [1, 'slag', [2, 3, 1], [1, 1, 1, 7, 1, 0.25], [], { eu: 30, volt: 30, ticks: 40 }],
];
const byOutput = new Map();
recipes.forEach((r, i) => { for (let k = 0; k < r[3].length; k += 3) byOutput.set(r[3][k], [...(byOutput.get(r[3][k]) || []), i]); });
const planner = new Planner({ stacks, lists, recipes, categories: cats, byOutput, defaults: new Map() });

test('rounds batches and totals raw materials', () => {
  const p = planner.plan([[T.machine, 2]], { tier: 1 });
  assert.equal(p.nodes.get(T.plate).need, 6);
  assert.equal(p.nodes.get(T.planks).runs, 1); // 4 boards from one log cover both machines
  assert.equal(p.raw.get(T.log), 1);
  assert.deepEqual([...p.tools.keys()], [-2]);
});
test('never picks recycling, packing loops or recipes above the tier', () => {
  const p = planner.plan([[T.machine, 1]], { tier: 1 });
  assert.equal(p.nodes.get(T.machine).recipe, 0);
  assert.equal(p.nodes.get(T.plate).recipe, 1);
});
test('owned items reduce intermediates but not the goal', () => {
  const p = planner.plan([[T.machine, 1]], { tier: 1, have: s => ({ [T.plate]: 2, [T.machine]: 5 })[s] || 0 });
  assert.equal(p.nodes.get(T.plate).make, 1);
  assert.equal(p.nodes.get(T.machine).make, 1);
});
test('cycles end as raw material instead of looping', () => {
  const p = planner.plan([[T.a, 1]], { tier: 1 });
  assert.ok(p.raw.size > 0);
});
test('stop at materials keeps ingots raw; an explicit choice overrides', () => {
  const p = planner.plan([[T.machine, 1]], { tier: 1, stopAtMaterials: true });
  assert.equal(p.raw.get(T.ingot), 6);
  const q = planner.plan([[T.machine, 1]], { tier: 1, stopAtMaterials: true, choices: { [T.ingot]: 3 } });
  assert.equal(q.raw.get(T.block), 1);
});
test('chance outputs need more runs', () => {
  const p = planner.plan([[T.byproduct, 2]], { tier: 1 });
  assert.equal(p.nodes.get(T.byproduct).runs, 8);
  assert.equal(p.eu, 30 * 40 * 8);
});
test('overclock matches GregTech', () => {
  assert.equal(tierOf(32), 1);
  assert.deepEqual(overclock(30, 30, 400, 3), { ticks: 100, eu: 480 });
  assert.deepEqual(overclock(7, 7, 400, 2), { ticks: 200, eu: 28 });
});
