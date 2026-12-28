// What goes bad and what gets ready. Plain functions, so they can be tested without a page.

export const DAY = 24000, SOON = 2 * DAY;
export const NUTRIENTS = ['Grain', 'Fruit', 'Vegetables', 'Protein', 'Dairy'];
const LIVE_NAMES = ['grain', 'fruit', 'vegetables', 'protein', 'dairy'];
export const KINDS = { barrel: 'Barrel', kiln: 'Pit kiln', charcoal: 'Charcoal pit', bloomery: 'Bloomery', compost: 'Compost', egg: 'Nest box', crop: 'Crops', bricks: 'Drying bricks', sapling: 'Sapling', drying: 'Drying mat', smoking: 'Smoking' };

/** Ticks as time in the game, with the time it takes to play that long: "3 days (1 h)". */
export function duration(ticks) {
  const t = Math.max(0, ticks), days = t / DAY, hours = t / 1000;
  const game = days >= 9.95 ? `${Math.round(days)} days` : days >= 1 ? `${(Math.round(days * 10) / 10)} ${Math.round(days * 10) === 10 ? 'day' : 'days'}` : hours >= 1 ? `${Math.floor(hours)} ${Math.floor(hours) === 1 ? 'hour' : 'hours'}` : 'under an hour';
  const seconds = t / 20, minutes = Math.round(seconds / 60);
  const real = seconds < 60 ? `${Math.round(seconds)} s` : minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h${minutes % 60 && minutes < 600 ? ` ${minutes % 60} min` : ''}`;
  return `${game} (${real})`;
}

/** All food the companion knows of, what rots first at the top. Rotten comes before everything, what keeps forever last. */
export function foodList(state) {
  const all = (state.carriedFood || []).map(f => ({ ...f, place: null }));
  for (const c of Object.values(state.containers || {})) for (const f of c.food || []) all.push({ ...f, place: c });
  return all.sort((a, b) => order(a.rot) - order(b.rot) || a.id.localeCompare(b.id));
}
const order = rot => (rot < 0 ? Infinity : rot);
/** Containers remembered by a version that did not look at food yet. */
export const undated = state => Object.values(state.containers || {}).filter(c => !c.food).length;

export const isRotten = (food, tick) => food.rot >= 0 && food.rot <= tick;
export const isUrgent = (food, tick) => food.rot > tick && food.rot - tick < SOON;

/** TerraFirmaGreg adds effects to food. Nobody should be sent to eat these. */
const HARMFUL = new Set(['toxins', 'microplastics', 'parasites', 'deadly', 'radiating', 'nauseating', 'blazing', 'freezing']);
export const harms = food => (food.fx || []).filter(x => HARMFUL.has(x));

/** The nutrient you are lowest in, and what you own that has most of it. Of equals, what rots first. */
export function mealFor(state) {
  if (!state.nutrition) return null;
  const known = LIVE_NAMES.map((k, i) => [i, state.nutrition[k]]).filter(x => x[1] !== undefined);
  if (!known.length) return null;
  const [index, value] = known.reduce((a, b) => (b[1] < a[1] ? b : a));
  const best = new Map();
  for (const f of foodList(state)) if (f.hunger > 0 && f.nut[index] > 0 && !isRotten(f, state.tick) && !harms(f).length && !best.has(f.id)) best.set(f.id, f);
  return { nutrient: NUTRIENTS[index], value, foods: [...best.values()].sort((a, b) => b.nut[index] - a.nut[index]).slice(0, 3) };
}

/** Finished things first, then by what is done next. */
export const timerList = state => Object.entries(state.timers || {}).map(([key, t]) => ({ key, ...t })).sort((a, b) => b.ready - a.ready || a.end - b.end);

/** Watched machines, stopped ones first. */
export const machineList = state => Object.entries(state.machines || {}).map(([key, m]) => ({ key, ...m })).sort((a, b) => (b.state === 'stopped') - (a.state === 'stopped') || a.name.localeCompare(b.name));
export const machineText = m => ({ running: 'Running', stopped: `Stopped${m.reason ? `: ${m.reason}` : ''}`, off: 'Switched off', idle: 'Has not run yet' })[m.state];

export const remaining = (timer, tick) => (timer.ready ? timer.about ? `Should be ${timer.kind === 'crop' ? 'ripe' : 'ready'}` : 'Ready' : timer.end <= tick ? 'Any time now' : `${timer.about ? 'about ' : ''}${duration(timer.end - tick)}`);

// ---- The timeline. Minutes of play, on a square root scale so that the next few minutes get the most room.
const STOPS = [5, 15, 30, 60, 120, 180, 240, 360, 480, 720, 1440, 2880, 5760, 11520, 23040, 46080, 92160];
export const minutes = ticks => Math.max(0, ticks) / 1200;
/** The first round time that holds everything, so the scale does not move with every second. */
export const timeSpan = longest => STOPS.find(m => m >= 15 && m >= longest) ?? longest;
export const timeAt = (m, span) => Math.min(1, Math.sqrt(m / span));
/** Labels for the scale: [minutes, text], leaving out those that would touch the next one. */
export function timeTicks(span) {
  const text = m => (m < 60 ? `${m} min` : m < 1440 ? `${m / 60} h` : `${m / 1440} d`), ticks = [];
  for (const m of STOPS.filter(m => m <= span).reverse()) if (timeAt(m, span) > .1 && (!ticks.length || timeAt(ticks[0][0], span) - timeAt(m, span) > .13)) ticks.unshift([m, text(m)]);
  return [[0, 'Now'], ...ticks];
}

export const placeText = (p, dim) => `${p.x}, ${p.y}, ${p.z}${p.dim === dim ? '' : ` in ${p.dim.split(':').pop().replace(/_/g, ' ')}`}`;
/**
 * Where to fetch something a goal needs, as [{ n, place }], place null for what is carried. If that is enough, there is
 * nothing to fetch. Containers in this dimension come first, then the fullest. Not by distance: the list would jump about.
 */
export function placesOf(state, { ids, count, have, fluid }) {
  if (!have) return [];
  const sum = items => ids.reduce((n, id) => n + (items?.[id] || 0), 0), carried = fluid ? 0 : sum(state.inventory);
  const on = carried ? [{ n: carried, place: null }] : [];
  if (carried >= count) return on;
  return [...on, ...Object.values(state.containers || {}).map(c => ({ n: sum(fluid ? c.fluids : c.items), place: c })).filter(x => x.n)
    .sort((a, b) => (b.place.dim === state.dim) - (a.place.dim === state.dim) || b.n - a.n)];
}
/**
 * One round for all of it: [{ place, parts: [{ id, name, n }] }], leaving out what is carried. The next stop is always the container
 * with the most kinds still wanted, this dimension first. Not by distance, for the same reason as above.
 */
export function fetchList(state, rows) {
  const want = rows.map(r => ({ ids: r.ids, name: r.name, n: Math.min(r.have, r.count) })), list = [];
  const take = (r, items) => r.ids.reduce((got, id) => { const n = Math.min(r.n, items[id] || 0); items[id] -= n; r.n -= n; return got + n; }, 0);
  const carried = { ...state.inventory };
  for (const r of want) take(r, carried);
  const places = Object.values(state.containers || {}).map(place => ({ place, items: { ...place.items } }));
  for (;;) {
    let best = null;
    for (const p of places) {
      const amounts = want.map(r => Math.min(r.n, r.ids.reduce((n, id) => n + (p.items[id] || 0), 0))), kinds = amounts.filter(Boolean).length;
      const rank = [p.place.dim === state.dim, kinds, amounts.reduce((a, b) => a + b, 0)], ahead = best ? rank.map((x, i) => x - best.rank[i]).find(Boolean) : 1;
      if (kinds && ahead > 0) best = { ...p, rank };
    }
    if (!best) return list;
    list.push({ place: best.place, parts: want.map(r => ({ id: r.ids[0], name: r.name, n: take(r, best.items) })).filter(p => p.n) });
  }
}
const TRAITS = { preserved: 'in a sealed vessel', cellared: 'in a cellar', shelved: 'on a shelf', hung: 'hanging', burnt_to_a_crisp: 'burnt' };
export const traitText = traits => (traits || []).map(t => TRAITS[t] || t.replace(/_/g, ' ').replace(/ \d+$/, '')).join(', ');
