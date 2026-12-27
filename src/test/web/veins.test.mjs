import test from 'node:test';
import assert from 'node:assert/strict';
import { byOre, findOres, generating, heightText, mineral, oresGiving, readVeins, signPlaces, volume } from '../../../src/main/resources/companion_web/js/veins.js';

test('mineral names lose rock, grade, colour and block', () => {
  for (const [name, rocks, want] of [['Granite Copper Ore', ['Raw Granite'], 'Copper'], ['Block of Raw Copper', ['Raw Granite'], 'Copper'], ['Poor Marble Malachite', ['Raw Marble'], 'Malachite'],
    ['Pink Garnet Sand Ore', [], 'Garnet Sand'], ['Red Garnet Ore', [], 'Red Garnet'], ['Mars Stone Copper Ore', ['Mars Stone'], 'Copper'], ["White Fuller's Earth Ore", [], "Fuller's Earth"]]) assert.equal(mineral(name, rocks), want);
});
const names = ['Raw Granite', 'Granite Copper Ore', 'Block of Raw Copper', 'Granite Tin Ore', 'Small Native Copper'];
const vein = (id, rarity, ores) => ({ id, minY: 0, maxY: 9, rarity, density: .5, rocks: [0], ores, indicators: [4] });
const veins = [vein('tfg:earth/vein/rare_copper', 200, [[2, .1], [1, .9]]), vein('tfg:earth/vein/common_mix', 50, [[1, .5], [3, .5]]), vein('tfc:vein/surface_native_copper', 5, [[1, 1]]), vein('tfg:venus/terrain/column', 5, [[1, 1]])];
test('veins the pack switched off are left out, unless there is nothing else', () => {
  assert.equal(generating(veins).length, 2);
  assert.equal(generating([veins[2]]).length, 1);
});
test('an ore lists its veins by yield and prefers the ore block as icon', () => {
  const copper = byOre(readVeins(veins, s => names[s])).get('Copper');
  assert.deepEqual(copper.veins.map(x => x.vein.name), ['Common mix', 'Rare copper']);
  assert.equal(copper.veins[1].share, 1);
  assert.equal(copper.stack, 1);
});
test('searching a metal finds its ores by word start', () => {
  const ores = ['Platinum', 'Cassiterite', 'Tin', 'Cooperite'].map(name => ({ name, veins: [1] }));
  assert.deepEqual(findOres(ores, ['tin']).map(o => o.name), ['Tin', 'Cassiterite']);
});
test('veins that follow the ground are described by depth', () => {
  assert.equal(heightText({ minY: -50, maxY: 0, surface: true }), 'up to 50 blocks below the ground');
  assert.equal(heightText({ minY: -20, maxY: -5, surface: true }), '5 to 20 blocks below the ground');
  assert.equal(heightText({ minY: -50, maxY: 20 }), 'height -50 to 20');
});
test('surface signs are only promised where they can appear', () => {
  const v = { indicators: [1], signDepth: 15, caveSigns: true, minY: -50, maxY: 20 };
  assert.deepEqual(signPlaces(v, 'Overworld'), { ground: false, below: null, caves: true });
  assert.deepEqual(signPlaces({ ...v, maxY: 70, signDepth: 70 }, 'Overworld'), { ground: true, below: 140, caves: true });
  assert.deepEqual(signPlaces({ ...v, maxY: -5, signDepth: 35, surface: true }, 'Overworld'), { ground: true, below: null, caves: false });
  assert.deepEqual(signPlaces({ ...v, maxY: 140, signDepth: 1 }, 'Beneath'), { ground: false, below: null, caves: true });
  assert.deepEqual(signPlaces({ ...v, indicators: [] }, 'Overworld'), { ground: false, below: null, caves: false });
});
test('size counts for the amount, and height limits cut it off', () => {
  assert.ok(volume({ size: 40, minY: -50, maxY: 50 }) > 10 * volume({ size: 15, minY: -50, maxY: 50 }));
  assert.ok(volume({ size: 40, minY: 0, maxY: 9 }) < volume({ size: 40, minY: -50, maxY: 50 }) / 4);
});
test('a raw material leads to its ores, and only to those', () => {
  const ores = ['Cassiterite', 'Tin', 'Hematite', 'Lapis', 'Redstone', 'Smoky Quartz', 'Quartz', 'Platinum'].map(name => ({ name, veins: [1] }));
  const names = item => oresGiving(ores, item).map(o => o.name);
  for (const item of ['Tin Ingot', 'Tin Dust', 'Small Pile of Tin Dust', 'Liquid Tin']) assert.deepEqual(names(item), ['Tin', 'Cassiterite'], item);
  for (const item of ['Cast Iron Ingot', 'Wrought Iron Ingot', 'Iron Dust']) assert.deepEqual(names(item), ['Hematite'], item);
  assert.deepEqual(names('Rich Raw Lapis'), ['Lapis']);
  for (const item of ['Refined Tin Ore', 'Crushed Tin Ore', 'Rich Raw Tin']) assert.deepEqual(names(item), ['Tin'], `${item} comes from that ore alone`);
  assert.deepEqual(names('Rich Raw Iron'), [], 'no other ore gives it');
  assert.deepEqual(names('Smoky Quartz Dust'), ['Smoky Quartz']);
  for (const item of ['Tin Alloy Ingot', 'Red Alloy Ingot', 'Steel Ingot', 'Water', 'Redstone Tri-p-Toluenesulfonate', '']) assert.deepEqual(names(item), [], item);
});
