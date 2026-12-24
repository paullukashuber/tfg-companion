import test from 'node:test';
import assert from 'node:assert/strict';
import { Planner, planSteps } from '../../../src/main/resources/companion_web/js/planner.js';
import { findMakeable, usefulness } from '../../../src/main/resources/companion_web/js/finder.js';

const categories = ['minecraft:crafting', 'gtceu:assembler', 'tfc:casting', 'gtceu:macerator_recycling', 'tfc:anvil'].map(id => ({ id }));
const ids = ['m:oak_board', 'm:pine_board', 'm:box', 'm:steel_hammer', 'm:thing', 'm:mold', 'm:mold', 'm:bar', 'gtceu:programmed_circuit', 'm:gadget', 'm:glue', 'm:glued', 'm:tfc/anvil', 'm:blade', 'm:gear', 'm:frame'];
const [oak, pine, box, hammer, thing, mold, filled, bar, circuit, gadget, glue, glued, anvil, blade, gear, frame] = ids.keys();
const stacks = ids.map((id, i) => [id, id, i === glue ? 1 : 0]);
stacks[filled].push(1);
const lists = [['#item:x:boards', [oak, pine]], ['#item:forge:tools/hammers', [hammer]]], boards = -2, hammers = -3;
const recipes = [
  [0, 'box', [boards, 4, 1, oak, 2, 1], [box, 1, 1], []],
  [0, 'thing', [oak, 1, 1, hammers, 1, 1], [thing, 2, 1], []],
  [2, 'bar', [filled, 1, 1], [bar, 1, 1], []],
  [1, 'gadget', [pine, 1, 1], [gadget, 1, 1], [circuit], { eu: 120, volt: 120, ticks: 20 }],
  [1, 'glued', [oak, 1, 1, glue, 100, 1], [glued, 1, 1], [circuit], { eu: 7, volt: 7, ticks: 20 }],
  [4, 'blade', [bar, 1, 1], [blade, 1, 1], [anvil]],
  [0, 'gear', [box, 1, 1, bar, 1, 1], [gear, 1, 1], []],
  [0, 'frame', [thing, 3, 1, oak, 1, 1], [frame, 1, 1], []],
];
const byOutput = new Map();
recipes.forEach((r, i) => byOutput.set(r[3][0], [i]));
const db = { stacks, lists, recipes, categories, byOutput, defaults: new Map() }, planner = new Planner(db);
const find = (have, tier = 1) => new Map(findMakeable(db, planner, { tier, own: id => have[id] || 0 }).map(f => [f.stack, f]));

test('a tag and a direct ingredient never share an item', () => {
  assert.equal(find({ 'm:oak_board': 5 }).get(box).missing.amount, 1);
  assert.equal(find({ 'm:oak_board': 6 }).get(box).made, 1);
  assert.equal(find({ 'm:oak_board': 2, 'm:pine_board': 4 }).get(box).made, 1);
  assert.equal(find({ 'm:oak_board': 7, 'm:pine_board': 5 }).get(box).made, 2);
});
test('tools are needed once and not used up', () => {
  assert.equal(find({ 'm:oak_board': 5, 'm:steel_hammer': 1 }).get(thing).made, 10);
  assert.equal(find({ 'm:oak_board': 5 }).get(thing).missing.ref, hammers);
  assert.ok(!find({ 'm:steel_hammer': 1 }).has(thing), 'a tool alone is no start');
});
test('an empty mold is not a filled one', () => assert.ok(!find({ 'm:mold': 3 }).has(bar)));
test('tier, circuits, fluids and stations', () => {
  assert.ok(!find({ 'm:pine_board': 1 }, 1).has(gadget));
  assert.equal(find({ 'm:pine_board': 1 }, 2).get(gadget).made, 1);
  assert.equal(find({ 'm:oak_board': 1 }).get(glued).missing.ref, glue);
  assert.equal(find({ 'm:oak_board': 1, 'm:glue': 100 }).get(glued).missing.ref, glue, 'an item with the same id is no fluid');
  assert.equal(find({ 'm:oak_board': 1, 'fluid|m:glue': 30 }).get(glued).missing.amount, 70);
  assert.equal(find({ 'm:oak_board': 9, 'fluid|m:glue': 250 }).get(glued).made, 2);
  assert.ok(!find({ 'm:oak_board': 1 }, 0).has(glued));
  assert.deepEqual(find({ 'm:bar': 2 }).get(blade).unseen, [anvil]);
});
test('two missing things are not almost there', () => {
  assert.ok(!find({ 'm:pine_board': 9 }).has(gear));
  assert.equal(find({ 'm:box': 1 }).get(gear).missing.ref, bar);
  assert.equal(find({ 'm:thing': 1, 'm:oak_board': 1 }).get(frame).missing.amount, 2);
});
test('usefulness counts recipes that ask for an item', () => assert.ok(usefulness(db).get('m:oak_board') > usefulness(db).get('m:bar')));
test('a plan as steps points forward only and keeps every branch', () => {
  const meta = { idOf: s => ids[s], nameOf: s => ids[s], isFluid: s => stacks[s][2] === 1, own: s => (s === frame ? 2 : 0) };
  const steps = planSteps(planner.plan([[frame, 2]], { tier: 1 }), planner, meta);
  assert.deepEqual([steps[0].id, steps[0].root, steps[0].base, steps[0].made], ['m:frame', 2, 2, 1]);
  steps.forEach((s, i) => s.in?.forEach(([to, n]) => { assert.ok(to > i && to < steps.length); assert.ok(n > 0); }));
  assert.deepEqual(steps.find(s => s.id === 'm:thing').in.map(([to, n]) => [steps[to].id, n]), [['m:oak_board', 1]]); // no hammer
  assert.ok(planSteps(planner.plan([[glued, 1]], { tier: 1 }), planner, meta).find(s => s.id === 'm:glue').fluid);
});
test('a made fluid passes on its ingredients, a filled mold is marked', () => {
  const names = ['m:head', 'm:mold', 'm:mold', 'm:metal', 'm:ore_lump'], [head, full, empty, metal, lump] = names.keys();
  const s = names.map((id, i) => [id, id, i === metal ? 1 : 0, ...(i === full ? [1] : [])]);
  const r = [[0, 'cast', [full, 1, 1], [head, 1, 1], []], [0, 'pour', [metal, 144, 1, empty, 1, 1], [full, 1, 1], []], [0, 'melt', [lump, 1, 1], [metal, 144, 1], []]];
  const p = new Planner({ stacks: s, lists: [], recipes: r, categories, byOutput: new Map([[head, [0]], [full, [1]], [metal, [2]]]), defaults: new Map() });
  const meta = { idOf: i => names[i], nameOf: i => names[i], isFluid: i => i === metal, isSpecial: i => i === full, own: () => 0 };
  const steps = planSteps(p.plan([[head, 1]], { tier: 1 }), p, meta), reached = new Set([0]);
  steps.forEach((x, i) => reached.has(i) && x.in?.forEach(([to]) => reached.add(to)));
  assert.deepEqual([...reached].map(i => steps[i].id).sort(), [...names].sort());
  assert.equal(steps.filter(x => x.special).length, 1);
  assert.equal(steps.filter(x => x.fluid).length, 1);
  assert.ok(!planSteps(p.plan([[full, 1]], { tier: 1 }), p, meta)[0].special, 'a goal itself can always be completed');
});
