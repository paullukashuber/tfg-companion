import { db, fmt, h, heatColor, icon, live, needRow, onLive, owned, post, slot, toast } from '../data.js';
import { anvilPanel } from './smithing.js';
import { verdict } from './crops.js';
import { itemName } from './storage.js';
import { foodList, duration, isRotten, isUrgent, KINDS, mealFor, placeText, remaining, timerList } from '../keep.js';

const FOOD = [['grain', 'Grain'], ['fruit', 'Fruit'], ['vegetables', 'Vegetables'], ['protein', 'Protein'], ['dairy', 'Dairy']];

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
  const anvil = h('div'), goal = h('div'), place = h('div'), body = h('div'), watch = h('div'), path = h('div');
  root.append(h('div', { className: 'page' }, h('h1', { className: 'sr' }, 'Now'), anvil, watch, h('div', { className: 'split' }, goal, body), path, place));

  const drawAnvil = s => {
    const panel = anvilPanel(s);
    anvil.replaceChildren(panel || '');
    anvil.hidden = !panel;
  };

  const drawGoal = s => {
    const g = s.goals, all = g?.shown === 'all', rows = g?.items || [], current = g?.list.find(x => x.id === g.shown);
    const missing = rows.filter(r => r.have < r.count).length, fluids = g?.fluids || [], todo = g?.todo || [];
    // Redrawing must not throw the keyboard out of the goals.
    const focused = goal.contains(document.activeElement) ? document.activeElement.dataset.goal : undefined;
    goal.replaceChildren(h('section', { className: 'stack', style: { gap: '22px' } },
      rows.length || todo.length || fluids.length || current ? [
        g.list.length > 1 ? h('div', { className: 'goals', role: 'group', 'aria-label': 'Goals' },
          [...g.list, { id: 'all', name: 'All together' }].map(x => h('button', { className: 'goal', 'data-goal': x.id, 'aria-pressed': String(x.id === g.shown), onclick: () => post('api/goals', { show: x.id }) }, h('span', null, x.name),
            x.total === undefined ? null : h('small', null, x.done === x.total ? 'all collected' : `${x.done} of ${x.total}`)))) : null,
        h('div', { className: 'head' }, h('div', null, h('h2', { style: { fontSize: '1.7rem' } }, all ? 'All goals together' : current.name),
          h('p', { className: missing ? 'muted' : 'good' }, missing ? `${missing} of ${rows.length} still missing${all ? '. Nothing you have is counted twice.' : ''}` : todo.length ? fluids.length ? 'All items collected. Check the fluids, then craft it' : 'Everything collected, now craft it' : 'Done')),
        h('div', { className: 'row', style: { gap: '4px' } }, planLink(g, current),
          all ? null : h('button', { className: 'btn quiet', 'data-goal': ' unpin', onclick: async () => { if (await post('api/goals', { remove: current.id })) toast(`${current.name} removed`); } }, 'Unpin'))),
        rows.length ? h('ul', { className: 'needs' }, [...rows].sort((a, b) => (a.have >= a.count) - (b.have >= b.count)).map(r => needRow(db.byId.get(r.ids[0])?.[0] ?? -1, r.name, r.have, r.count))) : null,
        fluids.length ? h('p', { className: 'muted' }, `Fluids, which the mod cannot count: ${fluids.map(r => `${fmt(r.count)} mB ${r.name}`).join(', ')}`) : null,
        todo.length ? h('div', { className: 'stack' }, h('h3', null, 'Still to craft'), h('ol', { className: 'todo' }, todo.slice(0, 12).map(r => h('li', null, icon(db.byId.get(r.ids[0])?.[0] ?? -1, 24), h('span', null, `${fmt(r.count - r.have)} ${r.name}`))), todo.length > 12 ? h('li', { className: 'muted' }, `and ${todo.length - 12} more`) : null)) : null]
        : [h('h2', { style: { fontSize: '1.7rem' } }, 'What are you building?'), h('p', { className: 'lead' }, 'Pin a crafting plan or a structure. What is still missing then shows here and on your screen in the game.'),
          h('div', { className: 'row' }, h('a', { className: 'btn primary', href: '#/structures' }, 'Choose a structure'), h('a', { className: 'btn', href: '#/crafting' }, 'Plan an item'), h('a', { className: 'btn', href: '#/make' }, 'See what I can make'))]));
    if (focused) [...goal.querySelectorAll('[data-goal]')].find(b => b.dataset.goal === focused)?.focus();
  };

  // ---- What is finished, what is still running and what is about to rot
  let showAll = false;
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
    const timers = s.inWorld ? timerList(s) : [], ready = timers.filter(t => t.ready), running = timers.filter(t => !t.ready), food = s.inWorld ? rotting(s) : [];
    const label = t => (t.name ? `${t.count > 1 ? `${t.count} ` : ''}${t.name}` : KINDS[t.kind]), where = t => `${t.name ? `${KINDS[t.kind]} at ` : ''}${placeText(t, s.dim)}`;
    const line = (item, name, note, right, extra) => h('li', { className: 'watchrow' }, slot(stack(item)), h('span', { className: 'grow' }, h('b', null, name), h('small', null, note)), right, extra);
    const total = ready.length + food.length;
    watch.hidden = !total && !running.length;
    watch.replaceChildren(watch.hidden ? '' : h('div', { className: 'watch' },
      total ? h('section', { className: 'stack' }, h('h2', null, 'Needs attention'), h('ul', { className: 'watchlist' },
        ready.map(t => line(t.item, label(t), where(t), h('div', { className: 'done' }, h('span', { className: 'good' }, remaining(t, s.tick)),
          h('button', { className: 'btn quiet', 'data-watch': t.key, 'aria-label': `Dismiss ${label(t)}`, onclick: () => post('api/timers', { dismiss: t.key }) }, 'Dismiss')))),
        food.slice(0, 6).map(f => line(f.id, f.rotten ? f.kinds > 1 ? `${fmt(f.n)} rotten items` : `${fmt(f.n)} rotten ${itemName(f.id)}` : `${fmt(f.n)} ${itemName(f.id)}`, f.where,
          f.rotten ? h('span', { className: 'num bad' }, 'Rotten') : h('span', { className: 'num', 'data-rot': f.rot })))),
        food.length > 6 ? h('p', null, h('a', { href: '#/storage/food' }, `All food, ${food.length - 6} more to look at`)) : food.length ? h('p', null, h('a', { href: '#/storage/food' }, 'All food')) : null) : null,
      running.length ? h('section', { className: 'stack' }, h('h2', null, 'In progress'), h('ul', { className: 'watchlist' },
        running.slice(0, showAll ? undefined : 8).map(t => line(t.item, label(t), where(t), h('span', { className: 'num', 'data-end': t.key }),
          t.about ? null : h('div', { className: 'meter good' }, h('i', { 'data-bar': t.key }))))),
        running.length > 8 ? h('div', null, h('button', { className: 'btn', 'data-watch': 'more', onclick: () => { showAll = !showAll; drawWatch(live.state); clock(live.state); } }, showAll ? 'Show fewer' : `Show ${running.length - 8} more`)) : null) : null));
    if (focused) [...watch.querySelectorAll('[data-watch]')].find(b => b.dataset.watch === focused)?.focus();
  };
  /** Counting down changes only the text, so buttons stay where they are. */
  const say = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const clock = s => {
    if (watch.hidden) return;
    for (const el of watch.querySelectorAll('[data-end]')) { const t = s.timers?.[el.dataset.end]; if (t) say(el, remaining(t, s.tick)); }
    for (const el of watch.querySelectorAll('[data-bar]')) { const t = s.timers?.[el.dataset.bar]; if (t) el.style.width = `${Math.max(0, Math.min(1, (s.tick - t.start) / Math.max(1, t.end - t.start))) * 100}%`; }
    for (const el of watch.querySelectorAll('[data-rot]')) say(el, `rots in ${duration(el.dataset.rot - s.tick)}`);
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

    const meter = (name, value, text) => h('div', { className: 'stack', style: { gap: '6px' } }, h('div', { className: 'row' }, h('span', { className: 'grow' }, name), h('span', { className: value < .25 ? 'bad' : 'muted' }, text)), h('div', { className: `meter ${value < .25 ? 'low' : ''}` }, h('i', { style: { width: `${Math.min(1, value) * 100}%` } })));
    body.replaceChildren(h('section', { className: 'stack', style: { gap: '20px' } }, h('h2', null, 'Your body'),
      h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '18px 28px' } },
        meter('Food', s.food / 20, `${s.food} / 20`), s.thirst !== undefined ? meter('Water', s.thirst / 100, `${Math.round(s.thirst)} %`) : null,
        s.nutrition ? FOOD.filter(([k]) => s.nutrition[k] !== undefined).map(([k, name]) => meter(name, s.nutrition[k], `${Math.round(s.nutrition[k] * 100)} %`)) : null),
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
    [drawGoal, s => [s.goals, s.inWorld]],
    [drawWatch, s => [s.inWorld, s.dim, s.timers, s.inWorld && rotting(s)]],
    [drawPath, s => [s.inWorld, s.path, s.path?.steps.map(x => x.tasks.map(has))]],
    [drawAround, s => [live.connected, s.inWorld, tenth(s.temperature), tenth(s.avgTemperature), s.hydration, Math.round(s.rainfall), s.food, s.thirst, s.nutrition, s.held && [s.held.id, Math.round(s.held.temperature)], mealFor(s)]],
  ].map(([draw, shows]) => ({ draw, shows, last: null }));
  const update = s => { for (const p of parts) { const key = JSON.stringify(p.shows(s)); if (key !== p.last) { p.last = key; p.draw(s); } } clock(s); };
  update(live.state);
  return { destroy: onLive(update) };
}
