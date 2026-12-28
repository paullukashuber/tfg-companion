import test from 'node:test';
import assert from 'node:assert/strict';
import { duration, fetchList, foodList, isRotten, isUrgent, machineList, machineText, mealFor, minutes, placesOf, remaining, timeAt, timerList, timeSpan, timeTicks, undated } from '../../../src/main/resources/companion_web/js/keep.js';

const food = (id, rot, nut = [0, 0, 0, 0, 0], hunger = 4) => ({ id, n: 1, rot, nut, hunger });
test('time reads as game time and play time', () => {
  assert.equal(duration(72000), '3 days (1 h)');
  assert.equal(duration(24000), '1 day (20 min)');
  assert.equal(duration(36000), '1.5 days (30 min)');
  assert.equal(duration(8000), '8 hours (7 min)');
  assert.equal(duration(500), 'under an hour (25 s)');
  assert.equal(duration(-5), 'under an hour (0 s)');
  assert.equal(duration(240000), '10 days (3 h 20 min)');
});
test('rotten first, forever last', () => {
  const list = foodList({ carriedFood: [food('a', -1), food('b', 900)], containers: { x: { food: [food('c', 0), food('d', 500)] }, y: {} } });
  assert.deepEqual(list.map(f => f.id), ['c', 'd', 'b', 'a']);
  assert.equal(list[0].place.food.length, 2);
  assert.equal(undated({ containers: { x: { food: [] }, y: {} } }), 1);
});
test('forever is neither rotten nor urgent, and rot passes while the page is open', () => {
  assert.ok(!isRotten(food('a', -1), 10) && !isUrgent(food('a', -1), 10));
  assert.ok(isRotten(food('a', 0), 10) && isRotten(food('a', 10), 10) && !isUrgent(food('a', 10), 10));
  assert.ok(isUrgent(food('a', 11), 10) && !isUrgent(food('a', 48010), 10));
});
test('the meal fixes the weakest nutrient with edible food', () => {
  const nutrition = { grain: .5, fruit: .2, vegetables: .6, protein: .9, dairy: .3 };
  const meal = mealFor({ tick: 100, nutrition, food: 18, carriedFood: [food('late', 900, [0, 1, 0, 0, 0]), food('soon', 500, [0, 1, 0, 0, 0]), food('weak', 200, [0, .3, 0, 0, 0]), food('rotten', 0, [0, 2, 0, 0, 0]), { ...food('raw', 900, [0, 2, 0, 0, 0]), fx: ['parasites'] }, { ...food('mint', 0, [0, 0, 0, 0, 0]), fx: ['cooling'] }, food('seed', 900, [0, 3, 0, 0, 0], 0), food('bread', 900, [2, 0, 0, 0, 0])] });
  assert.equal(meal.nutrient, 'Fruit');
  assert.deepEqual(meal.foods.map(f => f.id), ['soon', 'late', 'weak']);
  assert.equal(mealFor({ tick: 1 }), null);
  assert.deepEqual(mealFor({ tick: 1, nutrition }).foods, []);
});
test('a goal says where to fetch what it counts', () => {
  const chest = (dim, items, fluids) => ({ dim, items, fluids }), far = chest('m:moon', { a: 50 }), few = chest('m:here', { a: 2 }), many = chest('m:here', { a: 3, b: 4 }), tank = chest('m:here', {}, { a: 900 });
  const state = { dim: 'm:here', inventory: { a: 5 }, containers: { far, few, tank, many } };
  assert.deepEqual(placesOf(state, { ids: ['a', 'b'], count: 9, have: 9 }), [{ n: 5, place: null }, { n: 7, place: many }, { n: 2, place: few }, { n: 50, place: far }]);
  assert.deepEqual(placesOf(state, { ids: ['a'], count: 5, have: 5 }), [{ n: 5, place: null }], 'enough on you');
  assert.deepEqual(placesOf(state, { ids: ['a'], count: 1000, have: 900, fluid: true }), [{ n: 900, place: tank }], 'a fluid may share its id with an item');
  assert.deepEqual(placesOf(state, { ids: ['a'], count: 5, have: 0 }), [], 'not counted, such as an empty mold');
  assert.deepEqual(placesOf({}, { ids: ['a'], count: 5, have: 1 }), []);
});
test('one round for everything a goal needs', () => {
  const chest = (dim, items) => ({ dim, items }), tin = chest('m:here', { tin: 60 }), both = chest('m:here', { tin: 10, steel: 8 }), far = chest('m:moon', { tin: 9, steel: 90, hull: 1 });
  const state = { dim: 'm:here', inventory: { tin: 4 }, containers: { far, tin, both } }, row = (id, count, have) => ({ ids: [id], name: id, count, have });
  const list = rows => fetchList(state, rows).map(({ place, parts }) => [place, parts.map(p => `${p.n} ${p.name}`).join(', ')]);
  assert.deepEqual(list([row('tin', 12, 12), row('steel', 5, 5)]), [[both, '8 tin, 5 steel']], 'one chest that has both, not the fullest one for each');
  assert.deepEqual(list([row('tin', 30, 30), row('steel', 20, 20), row('hull', 3, 1)]), [[both, '10 tin, 8 steel'], [tin, '16 tin'], [far, '12 steel, 1 hull']], 'other dimensions last');
  assert.deepEqual(list([row('tin', 4, 4), row('steel', 5, 0)]), [], 'on you, and not counted');
  assert.deepEqual(list([row('tin', 4, 4), { ...row('tin', 3, 3), name: 'more tin' }]), [[tin, '3 more tin']], 'what you carry counts once');
  assert.deepEqual(fetchList({}, [row('tin', 1, 1)]), []);
});
test('timers', () => {
  const timers = { a: { end: 900, ready: false, kind: 'kiln' }, b: { end: 500, ready: false, kind: 'crop', about: true }, c: { end: 950, ready: true, kind: 'barrel' } };
  assert.deepEqual(timerList({ timers }).map(t => t.key), ['c', 'b', 'a']);
  assert.equal(remaining(timers.c, 0), 'Ready');
  assert.equal(remaining(timers.b, 600), 'Any time now');
  assert.equal(remaining({ ...timers.b, end: 24000 }, 0), 'about 1 day (20 min)');
});
test('stopped machines come first and say why', () => {
  const list = machineList({ machines: { a: { name: 'A', state: 'running' }, b: { name: 'B', state: 'stopped', reason: 'No power' }, c: { name: 'C', state: 'stopped' } } });
  assert.deepEqual(list.map(m => `${m.key} ${machineText(m)}`), ['b Stopped: No power', 'c Stopped', 'a Running']);
  assert.deepEqual(machineList({}), []);
});
test('the timeline holds the longest wait and its labels stay apart', () => {
  assert.deepEqual([timeSpan(3), timeSpan(15), timeSpan(126), timeSpan(1e6)], [15, 15, 180, 1e6]);
  assert.equal(minutes(-1200), 0);
  for (const span of [15, 30, 60, 240, 1440, 92160]) {
    const ticks = timeTicks(span);
    assert.deepEqual([ticks[0], ticks.at(-1)[0]], [[0, 'Now'], span]);
    ticks.slice(1).forEach(([m], i) => assert.ok(timeAt(m, span) - timeAt(ticks[i][0], span) > .1, `${m} of ${span}`));
  }
  assert.ok(timeAt(500, 240) === 1);
});
