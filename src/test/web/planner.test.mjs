import test from 'node:test';
import assert from 'node:assert/strict';
import { generators, machineFor, machinesOf, Planner, overclock, tierOf } from '../../../src/main/resources/companion_web/js/planner.js';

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

// A line of its own, with the numbers of the pack's steel recipes.
const lineDb = (() => {
  const names = ['x:steel_ingot', 'x:steel_dust', 'x:wrought_iron_ingot', 'x:oxygen', 'x:ashes', 'gtceu:lv_bender', 'gtceu:mv_bender', 'gtceu:rotary_hearth_furnace', 'gtceu:electric_blast_furnace', 'x:plate',
    'gtceu:lv_combustion', 'gtceu:mv_combustion', 'gtceu:large_combustion_engine', 'x:diesel', 'x:oil', 'x:bucket', 'x:mold', 'x:gear', 'x:acid'];
  const stacks = names.map(id => [id, id, /oxygen|diesel|oil|acid/.test(id) ? 1 : 0]);
  const categories = [{ id: 'gtceu:electric_blast_furnace', machines: [7, 8] }, { id: 'gtceu:bender', machines: [5, 6] }, { id: 'minecraft:crafting', machines: [] }, { id: 'gtceu:combustion_generator', machines: [10, 11, 12] },
    { id: 'create:draining', machines: [] }, { id: 'gtceu:large_chemical_reactor', machines: [] }];
  const recipes = [
    [0, 'from_dust', [1, 1, 1], [0, 1, 1], [], { eu: 120, volt: 120, ticks: 800, coil: 1000 }],
    [0, 'from_iron', [2, 1, 1, 3, 200, 1], [0, 1, 1, 4, 1, .1111], [], { eu: 120, volt: 120, ticks: 300, coil: 1000 }],
    [1, 'bend', [0, 1, 1, 16, 1, 0], [9, 1, 1], [], { eu: 24, volt: 24, ticks: 56 }],
    [2, 'hammer', [0, 1, 1], [9, 1, 1], []],
    [2, 'gear', [9, 4, 1], [17, 1, 1], []],
    [4, 'pour', [15, 1, 1], [18, 1000, 1], []],
    [5, 'acid', [3, 10, 1], [18, 10, 1], [], { eu: 30, volt: 30, ticks: 160 }],
  ];
  const made = new Map();
  recipes.forEach((r, i) => { for (let k = 0; k < r[3].length; k += 3) made.set(r[3][k], [...(made.get(r[3][k]) || []), i]); });
  return { stacks, lists: [], recipes, categories, byOutput: made, defaults: new Map([[9, 3]]), fuels: [[3, [13, 1, 1], [], 32, 12, []], [3, [14, 64, 1], [], 32, 15, []]] };
})();
const line = new Planner(lineDb);

test('a line of 2 steel per second needs what a calculator says', () => {
  const dust = line.rate([[0, 2]], { tier: 2, stopAtMaterials: true, choices: { 0: 0 } });
  assert.equal(dust.steps[0].machines, 80);
  assert.equal(dust.peak, 9600);
  const iron = line.rate([[0, 2]], { tier: 2, stopAtMaterials: true, choices: { 0: 1 } });
  assert.equal(iron.steps[0].machines, 30);
  assert.equal(iron.peak, 3600);
  assert.equal(iron.external.get(3), 400);
  assert.ok(Math.abs(iron.surplus.get(4) - .2222) < 1e-9);
});
test('a line rounds only the machines, and adds up over its steps', () => {
  const r = line.rate([[9, 1]], { tier: 1, choices: { 0: 1 } }), [plate, steel] = r.steps;
  assert.equal(plate.recipe, 2); // a machine, even though the player's default is the hammer
  assert.ok(Math.abs(plate.exact - 2.8) < 1e-9);
  assert.equal(plate.machines, 3);
  assert.equal(steel.need, 1);
  assert.ok(steel.above); // the furnace needs MV
  assert.equal(steel.tier, 2);
  assert.ok(Math.abs(r.eu - (2.8 * 24 + 15 * 120)) < 1e-9);
  assert.equal(r.peak, 3 * 24 + 15 * 120);
  assert.deepEqual([...r.kept], [16]); // the mold stays, so it is not brought in
  assert.equal(r.external.has(16), false);
});
test('steps without a machine are by hand, and emptying buckets is not a step', () => {
  const [gear] = line.rate([[17, 1]], { tier: 1, stopAtMaterials: true }).steps;
  assert.ok(gear.untimed);
  assert.equal(gear.machines, 0);
  assert.equal(line.rate([[18, 10]], { tier: 1 }).steps[0].recipe, 6);
});
test('the large chemical reactor overclocks four times as fast', () => {
  const [step] = line.rate([[18, 10]], { tier: 3, choices: { 18: 6 } }).steps;
  assert.equal(step.ticks, 10);
  assert.equal(step.eu, 480);
});
test('generators cover the peak and burn for the average', () => {
  const [g, ...others] = generators(lineDb, { eu: 96, peak: 130 }, 1);
  assert.equal(others.length, 0);
  assert.equal(g.machine, 10);
  assert.equal(g.fuels[0].count, 5);
  assert.deepEqual(g.fuels[0].inputs, [[13, 5]]); // 1 mB of diesel is 384 EU, 96 EU/t are 1920 EU a second
  assert.equal(g.fuels[1].inputs[0][0], 14);
  const [mv] = generators(lineDb, { eu: 96, peak: 130 }, 4); // nothing between MV and the large engine
  assert.equal(mv.machine, 11);
  assert.equal(mv.fuels[0].output, 128);
  assert.equal(mv.fuels[0].count, 2);
  assert.deepEqual(mv.fuels[0].inputs, [[13, 5]]);
  assert.deepEqual(generators({ ...lineDb, fuels: undefined }, { eu: 1, peak: 1 }, 1), []);
});
test('names the machine of the tier, or the multiblock itself', () => {
  assert.equal(machineFor(lineDb.categories[1], 2, lineDb.stacks), 6);
  assert.equal(machineFor(lineDb.categories[0], 2, lineDb.stacks), 8);
  assert.equal(machineFor(lineDb.categories[2], undefined, lineDb.stacks), -1);
  const stacks = ['gtceu:hp_steam_oven', 'tfg:lv_food_oven', 'tfg:mv_food_oven'].map(id => [id]), oven = { id: 'gtceu:food_oven', machines: [0, 1, 2] };
  assert.deepEqual([1, 2, 9].map(t => machineFor(oven, t, stacks)), [1, 2, 2]);
});
test('what to build for a line adds up per machine and leaves out handwork', () => {
  const stacks = [['minecraft:crafting_table'], ['gtceu:lv_mixer'], ['gtceu:mv_mixer'], ['tfc:quern']];
  const categories = [{ id: 'minecraft:crafting', machines: [0] }, { id: 'gtceu:mixer', machines: [1, 2] }, { id: 'tfc:quern', machines: [3] }, { id: 'x:none', machines: [] }];
  const steps = [{ recipe: 0, untimed: true, machines: 0 }, { recipe: 1, tier: 1, machines: 3 }, { recipe: 1, tier: 1, machines: 2 }, { recipe: 1, tier: 2, machines: 1 }, { recipe: 2, untimed: true, machines: 0 }, { recipe: 3, tier: 1, machines: 4 }];
  assert.deepEqual([...machinesOf({ steps }, { stacks, categories, recipes: [[0], [1], [2], [3]] })], [[1, 5], [2, 1], [3, 1]]);
});
test('a line does not plan with what is cheap only from a bucket', () => {
  // Plastic from monomer, or from a catalyst that is dear unless you count a bucket of it.
  const names = ['x:plastic', 'x:monomer', 'x:catalyst', 'x:bucket', 'x:rare', 'x:log'], recipes = [
    [0, 'plain', [1, 1, 1], [0, 1, 1], [], { eu: 30, volt: 30, ticks: 20 }], [0, 'fancy', [2, 1, 1], [0, 1, 1], [], { eu: 30, volt: 30, ticks: 20 }],
    [0, 'monomer', [5, 20, 1], [1, 1, 1], [], { eu: 30, volt: 30, ticks: 20 }], [0, 'catalyst', [4, 90, 1], [2, 1, 1], [], { eu: 30, volt: 30, ticks: 20 }],
    [1, 'pour', [3, 1, 1], [2, 1000, 1], []], [0, 'rare', [5, 1, 1], [4, 1, 1], [], { eu: 30, volt: 30, ticks: 20 }], [1, 'fill', [5, 1, 1], [3, 1, 1], []]];
  const made = new Map();
  recipes.forEach((r, i) => made.set(r[3][0], [...(made.get(r[3][0]) || []), i]));
  const p = new Planner({ stacks: names.map(id => [id, id, 0]), lists: [], recipes, byOutput: made, categories: [{ id: 'gtceu:mixer', machines: [] }, { id: 'create:draining', machines: [] }], defaults: new Map() });
  assert.equal(p.plan([[0, 1]], { tier: 1 }).nodes.get(0).recipe, 1);
  assert.equal(p.rate([[0, 1]], { tier: 1 }).steps[0].recipe, 0);
});
