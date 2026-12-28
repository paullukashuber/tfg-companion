import { db, fluidKey, fmt, h, heatColor, icon, live, needRow, onLive, owned, post, slot, stackOf, toast } from '../data.js';
import { anvilPanel } from './smithing.js';
import { verdict } from './crops.js';
import { itemName } from './storage.js';
import { fetchList, foodList, duration, isRotten, isUrgent, KINDS, machineList, machineText, mealFor, minutes, placesOf, placeText, remaining, timeAt, timerList, timeSpan, timeTicks } from '../keep.js';

const FOOD = [['grain', 'Grain'], ['fruit', 'Fruit'], ['vegetables', 'Veg'], ['protein', 'Protein'], ['dairy', 'Dairy']];

/** The crafting page for a goal, or for all of them at once so that they share batches. */
function planLink(g, current) {
  const plans = (current ? [current] : g.list).map(x => x.plan);
  if (plans.some(p => !p)) return null;
  const sum = new Map();
  for (const part of plans.join(',').split(',')) { const [id, n] = part.split('*'); sum.set(id, (sum.get(id) || 0) + +n); }
  const name = current ? current.name.replace(/^Parts for /, '') : 'All goals together';
  return h('a', { className: 'btn', href: `#/crafting?t=${[...sum].map(([id, n]) => `${encodeURIComponent(id)}*${n}`).join(',')}&n=${encodeURIComponent(name)}${current ? '' : '&joint=1'}` }, current ? 'Open plan' : 'Plan together');
}

export default function (root) {
  const anvil = h('div'), goal = h('div'), place = h('div'), body = h('div'), watch = h('div', { className: 'watch' }), path = h('div'), machines = h('div');
  const title = h('h1', { className: 'sr' }, 'Now');
  root.append(h('div', { className: 'page' }, anvil, title, watch, machines, h('div', { className: 'split' }, goal, body), path, place));

  const drawAnvil = s => {
    const panel = anvilPanel(s);
    anvil.replaceChildren(panel || '');
    anvil.hidden = !panel;
  };

  const PLACES = 3;
  const wherePlaces = (r, s, text = fmt) => {
    const all = placesOf(s, r), more = all.length - PLACES;
    return [...all.slice(0, PLACES).map(({ n, place: p }) => `${text(n)} ${p ? `in ${p.name} at ${placeText(p, s.dim)}` : 'on you'}`), ...(more > 0 ? [`and in ${more} more ${more === 1 ? 'place' : 'places'}`] : [])];
  };
  const partItem = (id, text) => h('li', null, icon(db.byId.get(id)?.[0] ?? -1, 24), h('span', null, text));
  const craftList = (name, parts, note) => (parts.length ? h('div', { className: 'stack' }, h('h3', null, name),
    h('ol', { className: 'todo' }, parts.slice(0, 12).map(r => partItem(r.ids[0], `${r.now < r.count - r.have ? `${fmt(r.now)} of ` : ''}${fmt(r.count - r.have)} ${r.name}`)), parts.length > 12 ? h('li', { className: 'muted' }, `and ${parts.length - 12} more`) : null),
    note ? h('p', { className: 'muted' }, note) : null) : null);
  const STOPS = 8;
  const toFetch = s => fetchList(s, [...(s.goals?.items || []), ...(s.goals?.made || [])]);
  const fetchBox = (stops, s) => (stops.length ? h('div', { className: 'stack' }, h('h3', null, 'Fetch from your containers'),
    stops.slice(0, STOPS).map(({ place: p, parts }) => h('div', null, h('p', null, h('b', null, p.name), h('span', { className: 'muted' }, ` at ${placeText(p, s.dim)}`)), h('ul', { className: 'todo' }, parts.map(x => partItem(x.id, `${fmt(x.n)} ${x.name}`))))),
    stops.length > STOPS ? h('p', { className: 'muted' }, `and from ${stops.length - STOPS} more`) : null) : null);
  const mB = n => `${fmt(n)} mB`;
  const drawGoal = s => {
    const g = s.goals, all = g?.shown === 'all', rows = g?.items || [], current = g?.list.find(x => x.id === g.shown);
    const missing = rows.filter(r => r.have < r.count).length, fluids = g?.fluids || [], dry = fluids.some(r => r.have < r.count), todo = g?.todo || [];
    // Redrawing must not throw the keyboard out of the goals.
    const focused = goal.contains(document.activeElement) ? document.activeElement.dataset.goal : undefined;
    goal.replaceChildren(h('section', { className: 'stack', style: { gap: '22px' } },
      rows.length || todo.length || fluids.length || current ? [
        g.list.length > 1 ? h('div', { className: 'goals', role: 'group', 'aria-label': 'Goals' },
          [...g.list, { id: 'all', name: 'All together' }].map(x => h('button', { className: 'goal', 'data-goal': x.id, 'aria-pressed': String(x.id === g.shown), onclick: () => post('api/goals', { show: x.id }) }, h('span', null, x.name),
            x.total === undefined ? null : h('small', null, x.done === x.total ? 'all collected' : `${x.done} of ${x.total}`)))) : null,
        h('div', { className: 'head' }, h('div', null, h('h2', { style: { fontSize: '1.7rem' } }, all ? 'All goals together' : current.name),
          h('p', { className: missing || dry ? 'muted' : 'good' }, missing ? `${missing} of ${rows.length} still missing${all ? '. Nothing you have is counted twice.' : ''}` : dry ? 'Only fluids are still missing' : todo.length ? 'Everything collected, now craft it' : 'Done')),
        h('div', { className: 'row', style: { gap: '4px' } }, planLink(g, current),
          all ? null : h('button', { className: 'btn quiet', 'data-goal': ' unpin', onclick: async () => { if (await post('api/goals', { remove: current.id })) toast(`${current.name} removed`); } }, 'Unpin'))),
        rows.length ? h('ul', { className: 'needs' }, [...rows].sort((a, b) => (a.have >= a.count) - (b.have >= b.count)).map(r => needRow(db.byId.get(r.ids[0])?.[0] ?? -1, r.name, r.have, r.count, fmt, wherePlaces(r, s)))) : null,
        fluids.length ? h('div', { className: 'stack' }, h('h3', null, 'Fluids'), h('ul', { className: 'needs' }, fluids.map(r => needRow(stackOf(fluidKey(r.ids[0])), r.name, r.have, r.count, mB, wherePlaces(r, s, mB)))),
          dry ? h('p', { className: 'muted' }, 'Counted in drums, super tanks and barrels you have looked at.') : null) : null,
        fetchBox(toFetch(s), s),
        craftList('Craft now', todo.filter(r => r.now), 'Machines, tools and filled molds are not checked.'), craftList('Waiting for parts', todo.filter(r => !r.now))]
        : [h('h2', { style: { fontSize: '1.7rem' } }, 'What are you building?'), h('p', { className: 'lead' }, 'Pin a crafting plan or a structure. What is still missing then shows here and on your screen in the game.'),
          h('div', { className: 'row' }, h('a', { className: 'btn primary', href: '#/structures' }, 'Choose a structure'), h('a', { className: 'btn', href: '#/crafting' }, 'Plan an item'), h('a', { className: 'btn', href: '#/make' }, 'See what I can make'))]));
    if (focused) [...goal.querySelectorAll('[data-goal]')].find(b => b.dataset.goal === focused)?.focus();
  };

  // ---- What is finished, what is still running and what is about to rot
  const CARDS = 6, LANES = 8;
  let allCards = false, allLanes = false, span = 15;
  const stack = id => db.byId.get(id)?.[0] ?? -1;
  const rotting = s => {
    const places = new Map();
    for (const f of foodList(s)) {
      const rotten = isRotten(f, s.tick);
      if (!rotten && !isUrgent(f, s.tick)) continue;
      const where = f.place ? `${f.place.name} at ${placeText(f.place, s.dim)}` : 'On you', key = `${where}|${rotten || f.id}`;
      const row = places.get(key);
      if (row) row.n += f.n; else places.set(key, { ...f, where, rotten, kinds: 0 });
      places.get(key).kinds++;
    }
    return [...places.values()];
  };
  const drawWatch = s => {
    const focused = watch.contains(document.activeElement) ? document.activeElement.dataset.watch : undefined;
    const timers = s.inWorld ? timerList(s) : [], ready = timers.filter(t => t.ready), running = timers.filter(t => !t.ready), food = s.inWorld ? rotting(s) : [], rotten = food.filter(f => f.rotten);
    const label = t => (t.name ? `${t.count > 1 ? `${t.count} ` : ''}${t.name}` : KINDS[t.kind]), where = t => `${t.name ? `${KINDS[t.kind]} at ` : ''}${placeText(t, s.dim)}`;
    const cards = [
      ...ready.map(t => h('li', null, icon(stack(t.item), 64), h('span', { className: 'grow' }, h('b', null, label(t)), h('small', null, t.about ? `${remaining(t, s.tick)}. ${where(t)}` : where(t))),
        h('button', { className: 'btn', 'data-watch': t.key, 'aria-label': `Dismiss ${label(t)}`, onclick: () => post('api/timers', { dismiss: t.key }) }, 'Dismiss'))),
      ...rotten.map(f => h('li', { className: 'rotten' }, icon(stack(f.id), 64), h('span', { className: 'grow' }, h('b', null, f.kinds > 1 ? `${fmt(f.n)} rotten items` : `${fmt(f.n)} rotten ${itemName(f.id)}`), h('small', null, f.where)))),
    ];
    const lanes = [
      ...running.map(t => ({ end: t.end, item: t.item, name: label(t), where: where(t), props: { 'data-end': t.key } })),
      ...food.filter(f => !f.rotten).map(f => ({ end: f.rot, rots: true, item: f.id, name: `${fmt(f.n)} ${itemName(f.id)}`, where: f.where, props: { 'data-rot': f.rot } })),
    ].sort((a, b) => a.end - b.end);
    const shown = allLanes ? lanes : lanes.slice(0, LANES);
    span = timeSpan(minutes(Math.max(0, ...shown.map(l => l.end)) - s.tick));
    const more = (key, open, n, flip) => (n > 0 ? h('div', null, h('button', { className: 'btn', 'data-watch': key, onclick: () => { flip(); drawWatch(live.state); clock(live.state); } }, open ? 'Show fewer' : `Show ${n} more`)) : null);
    watch.hidden = !cards.length && !lanes.length;
    title.className = watch.hidden || !cards.length ? 'sr' : '';
    title.textContent = ready.length ? `${ready.length} ${ready.length === 1 ? 'thing is' : 'things are'} ready` : rotten.length ? 'Some food is rotten' : 'Now';
    watch.replaceChildren(...[
      cards.length ? h('section', { className: 'stack' }, h('ul', { className: 'cards' }, allCards ? cards : cards.slice(0, CARDS)), more('cards', allCards, cards.length - CARDS, () => { allCards = !allCards; })) : null,
      lanes.length ? h('section', { className: 'stack' }, h('h2', null, 'Coming up'), h('div', { className: 'time' },
        h('div', { className: 'axis', 'aria-hidden': 'true' }, timeTicks(span).map(([m, text]) => h('span', { style: { left: `${timeAt(m, span) * 100}%` } }, text))),
        h('ul', null, shown.map(l => h('li', { className: `lane${l.rots ? ' rots' : ''}`, 'data-at': l.end }, h('i'), h('div', { className: 'at' }, slot(stack(l.item)), h('span', null, h('b', null, l.name), h('small', null, h('span', l.props), `, ${l.where}`))))))),
        h('div', { className: 'row' }, more('lanes', allLanes, lanes.length - LANES, () => { allLanes = !allLanes; }), food.length ? h('a', { href: '#/storage/food' }, 'All food') : null)) : null,
    ].filter(Boolean));
    if (focused) [...watch.querySelectorAll('[data-watch]')].find(b => b.dataset.watch === focused)?.focus();
  };
  /** Counting down changes only the text, so buttons stay where they are. */
  const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const clock = s => {
    if (watch.hidden) return;
    for (const el of watch.querySelectorAll('[data-end]')) { const t = s.timers?.[el.dataset.end]; if (t) say(el, remaining(t, s.tick)); }
    for (const el of watch.querySelectorAll('[data-at]')) { const x = timeAt(minutes(el.dataset.at - s.tick), span); el.style.setProperty('--x', `${x * 100}%`); el.classList.toggle('flip', x > .5); }
    for (const el of watch.querySelectorAll('[data-rot]')) say(el, `rots in ${duration(el.dataset.rot - s.tick)}`);
  };

  // ---- Machines picked in the game
  const drawMachines = s => {
    const list = s.inWorld ? machineList(s) : [], focused = machines.contains(document.activeElement);
    machines.hidden = !list.length;
    machines.replaceChildren(h('section', { className: 'stack' }, h('h2', null, 'Machines you watch'), h('ul', { className: 'needs' }, list.map(m => h('li', { className: 'watchrow' }, slot(stack(m.item)),
      h('span', { className: 'grow' }, h('b', null, m.name), h('small', null, h('span', { className: m.state === 'stopped' ? 'bad' : '' }, machineText(m)), `, ${placeText(m, s.dim)}`)),
      h('button', { className: 'btn quiet', 'aria-label': `Stop watching ${m.name} at ${placeText(m, s.dim)}`, onclick: () => post('api/machines', { remove: m.key }) }, 'Stop watching'))))));
    if (focused) machines.querySelector('button')?.focus();
  };

  // ---- The way to the next age, from the pack's quest book
  let allSteps = false;
  const has = t => t.done || t.ids?.reduce((n, id) => n + owned(id), 0) >= t.n;
  // The book names tags and blocks by their id: "#tfc:small_ore_pieces" reads "small ore pieces".
  const taskName = t => `${t.n > 1 && !/^\d/.test(t.title) ? `${fmt(t.n)} × ` : ''}${t.title.replace(/#?[a-z0-9_]+:([a-z0-9_/]+)/g, (_, name) => name.replace(/[_/]/g, ' '))}`;
  const drawPath = s => {
    const p = s.inWorld ? s.path : null, focused = path.contains(document.activeElement);
    path.hidden = !p;
    if (!p) { path.replaceChildren(); return; }
    const next = p.ages[p.at + 1], ready = p.steps.filter(x => x.ready), later = p.steps.filter(x => !x.ready);
    const row = step => {
      const open = step.tasks.filter(t => !t.done), items = open.filter(t => t.ids?.length), tick = open.some(t => t.tick), have = open.length > 0 && open.every(t => t.ids?.length && has(t));
      const missing = items.filter(t => !has(t)), plan = missing.every(t => t.ids.length === 1 && db.byId.get(t.ids[0])?.some(x => db.byOutput.has(x))) ? missing : [];
      const what = open.filter(t => !t.tick).map(taskName).join(', ');
      return h('li', { className: 'watchrow' }, slot(stack(items[0]?.ids.find(id => id.startsWith('tfc:')) ?? items[0]?.ids[0] ?? 'ftbquests:book')), h('span', { className: 'grow' }, h('b', null, step.title),
        what && what !== step.title ? h('small', null, what) : null, step.waits ? h('small', null, `The quest book wants ${step.waits} first`) : tick ? h('small', null, 'Tick it off in the quest book') : null),
      have ? h('span', { className: 'num good' }, 'You have it') : plan.length ? h('a', { className: 'btn quiet', 'aria-label': `Plan ${step.title}`, href: `#/crafting?t=${plan.map(t => `${encodeURIComponent(t.ids[0])}*${t.n}`).join(',')}&n=${encodeURIComponent(step.title)}` }, 'Plan') : null);
    };
    const shown = allSteps ? ready : ready.slice(0, 6), more = p.steps.length - Math.min(6, ready.length);
    path.replaceChildren(h('section', { className: 'stack', style: { gap: '20px' } },
      h('div', null, h('h2', { style: { fontSize: '1.7rem' } }, p.ages[p.at]), h('p', { className: 'muted' }, next ? `${p.steps.length} ${p.steps.length === 1 ? 'step' : 'steps'} left to ${next}, by the pack's quest book` : 'The way in the quest book ends here for now.')),
      h('ol', { className: 'ages', 'aria-label': 'Ages' }, p.ages.map((a, i) => h('li', { className: i <= p.at ? 'on' : '', 'aria-current': i === p.at ? 'step' : null }, a))),
      ready.length ? h('div', { className: 'stack' }, h('h3', null, 'You can do these now'), h('ul', { className: 'needs' }, shown.map(row))) : null,
      allSteps && later.length ? h('div', { className: 'stack' }, h('h3', null, 'After that'), h('ul', { className: 'needs' }, later.map(row))) : null,
      more > 0 ? h('div', null, h('button', { className: 'btn', onclick: () => { allSteps = !allSteps; drawPath(live.state); } }, allSteps ? 'Show fewer' : `Show ${more} more`)) : null));
    if (focused) path.querySelector('button')?.focus();
  };

  const drawAround = s => {
    if (!s.inWorld) {
      place.replaceChildren(h('section', { className: 'stack' }, h('h2', null, live.connected ? 'You are in the menu' : 'The game is not running'), h('p', { className: 'lead' }, 'Recipes, structures and calculators still work. Your position, items and anvil appear once you are in a world.')));
      body.replaceChildren();
      return;
    }
    const grows = db.tfc.crops.filter(c => c.minTemp > -100 && !verdict(c, s.temperature, s.hydration).length);
    place.replaceChildren(h('section', { className: 'stack', style: { gap: '20px' } },
      h('div', { className: 'head' }, h('div', null, h('h2', null, 'Grows where you stand'), h('p', { className: 'muted' }, `${fmt(Math.round(s.temperature * 10) / 10)} °C now, ${fmt(Math.round(s.avgTemperature * 10) / 10)} °C on average, soil hydration ${s.hydration} %, rainfall ${fmt(Math.round(s.rainfall))} mm`)), h('a', { href: '#/crops' }, 'Compare all crops')),
      grows.length ? h('div', { className: 'growing' }, grows.map(c => h('span', null, slot(c.icon), c.name))) : h('p', { className: 'muted' }, 'No crop would grow here right now.')));

    const bar = (name, value, text) => h('li', { className: value < .25 ? 'low' : '' }, h('span', { className: 'fill', 'aria-hidden': 'true' }, h('i', { style: { height: `${Math.min(1, value) * 100}%` } })), h('b', null, text), h('small', null, name));
    const low = mealFor(s);
    body.replaceChildren(h('section', { className: 'stack', style: { gap: '20px' } }, h('h2', null, low?.value < .25 ? `Short on ${low.nutrient.toLowerCase()}` : 'Your body'),
      h('ul', { className: 'vitals' }, bar('Food', s.food / 20, `${s.food}/20`), s.thirst !== undefined ? bar('Water', s.thirst / 100, `${Math.round(s.thirst)} %`) : null,
        s.nutrition ? FOOD.filter(([k]) => s.nutrition[k] !== undefined).map(([k, name]) => bar(name, s.nutrition[k], `${Math.round(s.nutrition[k] * 100)} %`)) : null),
      mealLine(s),
      s.held?.temperature > 1 ? h('p', { className: 'item' }, icon(db.byId.get(s.held.id)?.[0] ?? -1), h('span', null, `Holding ${itemName(s.held.id)} at `, h('span', { className: 'swatch', style: { background: heatColor(s.held.temperature), margin: '0 6px 0 2px' } }), `${fmt(Math.round(s.held.temperature))} °C`)) : null));
  };
  function mealLine(s) {
    const meal = mealFor(s);
    if (!meal || meal.value > .8) return null;
    return h('p', { className: 'lead' }, `You are lowest on ${meal.nutrient.toLowerCase()}. `, meal.foods.length ? ['Of what you have, these give the most: ', meal.foods.map((f, i) => [i ? ', ' : '', h('b', null, itemName(f.id)), f.place ? ` in ${f.place.name} at ${placeText(f.place, s.dim)}` : ' on you']), '.'] : 'None of the food you have seen gives any.');
  }

  // Each part redraws only for what it shows. On a server the temperature alone changes with every update.
  const tenth = n => Math.round(n * 10);
  const parts = [
    [drawAnvil, s => [s.anvil, s.earnGuide]],
    [drawGoal, s => [s.goals, s.inWorld, [...(s.goals?.items || []), ...(s.goals?.fluids || [])].map(r => wherePlaces(r, s)), toFetch(s).map(f => [f.place.name, f.place.x, f.place.y, f.place.z, f.parts])]],
    [drawWatch, s => [s.inWorld, s.dim, s.timers, s.inWorld && rotting(s)]],
    [drawMachines, s => [s.inWorld, s.dim, s.machines]],
    [drawPath, s => [s.inWorld, s.path, s.path?.steps.map(x => x.tasks.map(has))]],
    [drawAround, s => [live.connected, s.inWorld, tenth(s.temperature), tenth(s.avgTemperature), s.hydration, Math.round(s.rainfall), s.food, s.thirst, s.nutrition, s.held && [s.held.id, Math.round(s.held.temperature)], mealFor(s)]],
  ].map(([draw, shows]) => ({ draw, shows, last: null }));
  const update = s => { for (const p of parts) { const key = JSON.stringify(p.shows(s)); if (key !== p.last) { p.last = key; p.draw(s); } } clock(s); };
  update(live.state);
  return { destroy: onLive(update) };
}
