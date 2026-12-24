import { amount, db, fmt, h, icon, idOf, isFluid, live, membersOf, nameOf, onLive, owned, refName, slot, stockKey, store } from '../data.js';
import { byWorth, findMakeable, isDecor, usefulness } from '../finder.js';
import { TIERS } from '../planner.js';
import { getPlanner } from '../recipes.js';

let uses, usesFor;
const getUses = () => { if (usesFor !== db.recipes) { usesFor = db.recipes; uses = usefulness(db); } return uses; };
const PAGE = 60;

export default function (root) {
  const craft = store.get('craft', { tier: 1, stop: true, storage: true }), settings = store.get('make', { carried: false, decor: false });
  let view = 'ready', station = '', query = '', limit = PAGE, found = [];
  const tabs = h('div', { className: 'row', role: 'group', 'aria-label': 'Show' }), stations = h('select', { 'aria-label': 'Where', onchange: e => { station = e.target.value; limit = PAGE; draw(); } }), out = h('div', { className: 'stack', style: { gap: '40px' } });
  const toggle = (key, text) => h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: settings[key], onchange: e => { settings[key] = e.target.checked; store.set('make', settings); search(); } }), text);
  root.append(h('div', { className: 'page', style: { gap: '28px' } },
    h('div', { className: 'stack' }, h('h1', null, 'What can I make now?'),
      h('p', { className: 'lead' }, 'Everything one recipe away from what you carry, what is in the containers you have opened and what is in the tanks you have looked at. The mod does not check for machines, anvils and water, so do that yourself.')),
    h('div', { className: 'stack', style: { gap: '16px' } },
      h('div', { className: 'row', style: { columnGap: '22px' } }, h('input', { type: 'search', placeholder: 'Search these results', 'aria-label': 'Search these results', style: { flex: '1 1 240px', width: 'auto' }, oninput: e => { query = e.target.value.toLowerCase(); limit = PAGE; draw(); } }), stations,
        h('select', { 'aria-label': 'Your voltage tier', onchange: e => { craft.tier = +e.target.value; store.set('craft', { ...store.get('craft', craft), tier: craft.tier }); search(); } }, TIERS.map((t, i) => h('option', { value: i, selected: i === craft.tier }, i ? `${t} machines` : 'No electricity')))),
      h('div', { className: 'row', style: { columnGap: '22px' } }, tabs, toggle('carried', 'Only what I carry'), toggle('decor', 'Decorative blocks too'))),
    out));

  const categoryOf = f => db.categories[db.recipes[f.recipe][0]];
  function search() {
    if (live.state.inWorld) {
      const all = findMakeable(db, getPlanner(), { tier: craft.tier, own: id => owned(id, !settings.carried) }), use = getUses();
      found = (settings.decor ? all : all.filter(f => !isDecor(categoryOf(f).id, idOf(f.stack)))).map(f => ({ ...f, use: use.get(idOf(f.stack)) || 0 })).sort(byWorth(f => f.use));
    }
    limit = PAGE;
    draw();
  }

  function row(f, ready, want) {
    const [, , inputs, , catalysts] = db.recipes[f.recipe], parts = [];
    for (let i = 0; i < inputs.length; i += 3) parts.push([inputs[i], inputs[i + 1]]);
    const shownAs = ref => membersOf(ref).find(s => owned(stockKey(s), !settings.carried)) ?? membersOf(ref)[0];
    const extra = f.unseen.map(refName), have = owned(idOf(f.stack)), made = f.missing ? ready.get(membersOf(f.missing.ref).map(idOf).find(id => ready.has(id))) : null;
    return h('div', null,
      h('div', { className: 'item' }, slot(f.stack), h('span', null, h('a', { href: `#/crafting?t=${encodeURIComponent(idOf(f.stack))}*1` }, nameOf(f.stack)),
        h('small', null, [want ? `your goal needs ${fmt(want)}` : '', have ? `you have ${fmt(have)}` : ''].filter(Boolean).join(', ')))),
      h('div', { className: 'chips' }, parts.map(([ref, n]) => h('span', { title: refName(ref) }, icon(shownAs(ref), 28), amount(n, shownAs(ref)))), catalysts.filter(c => !f.unseen.includes(c) && !idOf(membersOf(c)[0]).includes('programmed_circuit')).map(c => h('span', { title: refName(c) }, icon(membersOf(c)[0], 28), 'kept'))),
      h('div', null, categoryOf(f).name, extra.length ? h('small', { className: 'muted', style: { display: 'block' } }, `with ${extra.join(' and ')}`) : null),
      f.missing ? h('div', null, h('span', { className: 'item', style: { gap: '8px' } }, icon(membersOf(f.missing.ref)[0], 24), h('span', null, `${amount(f.missing.amount, membersOf(f.missing.ref)[0])}${isFluid(membersOf(f.missing.ref)[0]) ? '' : ' ×'} ${refName(f.missing.ref).replace(/^Any /, 'any ')}`)),
        made ? h('small', { className: 'good', style: { display: 'block' } }, 'you can make that now') : null)
        : h('div', null, h('span', { className: 'muted' }, 'up to '), h('b', { style: { fontSize: '1.3rem' } }, fmt(f.made))));
  }

  function draw() {
    if (!live.state.inWorld) { tabs.replaceChildren(); stations.hidden = true; out.replaceChildren(h('p', { className: 'empty' }, 'Join a world to compare the recipes with your items.')); return; }
    const fits = f => (!query || nameOf(f.stack).toLowerCase().includes(query)), ready = new Map(found.filter(f => !f.missing).map(f => [idOf(f.stack), f]));
    const lists = { ready: found.filter(f => !f.missing && fits(f)), almost: found.filter(f => f.missing && fits(f)) };
    tabs.replaceChildren(...[['ready', 'Ready'], ['almost', 'One thing missing']].map(([k, text]) => h('button', { className: 'btn', 'data-view': k, 'aria-pressed': String(k === view), onclick: () => { view = k; limit = PAGE; draw(); tabs.querySelector(`[data-view=${k}]`).focus(); } }, `${text} (${fmt(lists[k].length)})`)));
    const counts = new Map();
    for (const f of lists[view]) counts.set(categoryOf(f).name, (counts.get(categoryOf(f).name) || 0) + 1);
    if (station && !counts.has(station)) counts.set(station, 0);
    stations.hidden = false;
    stations.replaceChildren(h('option', { value: '' }, 'Any station'), ...[...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => h('option', { value: name, selected: name === station }, `${name} (${n})`)));

    const wanted = new Map([...(live.state.goals?.todo || []), ...(live.state.goals?.items || [])].filter(r => r.have < r.count).flatMap(r => r.ids.map(id => [id, r.count - r.have])));
    let rest = lists[view].filter(f => !station || categoryOf(f).name === station);
    const forGoals = rest.filter(f => wanted.has(idOf(f.stack)));
    rest = rest.filter(f => !wanted.has(idOf(f.stack)));
    if (view === 'almost') rest.sort((a, b) => canMake(b) - canMake(a));
    function canMake(f) { return membersOf(f.missing.ref).some(s => ready.has(idOf(s))); }
    const table = items => h('div', { className: 'rows make' }, h('div', { className: 'cols' }, h('span', null, 'Item'), h('span', null, 'From'), h('span', null, 'Where'), h('span', null, view === 'ready' ? 'Amount' : 'Still missing')), items.map(f => row(f, ready, wanted.get(idOf(f.stack)))));
    out.replaceChildren(...[
      forGoals.length ? h('section', { className: 'stack' }, h('h2', null, live.state.goals.shown === 'all' ? 'For your goals' : `For ${live.state.goals.name}`), table(forGoals)) : null,
      rest.length ? h('section', { className: 'stack' }, forGoals.length ? h('h2', null, 'Everything else') : null, table(rest.slice(0, limit)),
        rest.length > limit ? h('div', null, h('button', { className: 'btn', onclick: () => { limit += 100; draw(); } }, `Show ${Math.min(100, rest.length - limit)} more of ${fmt(rest.length)}`)) : null) : null,
      !rest.length && !forGoals.length ? h('p', { className: 'empty' }, query || station ? 'Nothing here matches.' : view === 'ready' ? `Nothing yet. ${lists.almost.length ? 'Look under "One thing missing", or open' : 'Collect something, or open'} your chests once so their contents count.` : 'Nothing is just one ingredient away.') : null].filter(Boolean));
  }

  // shortcut: a change of fluids alone starts no new search, or a filling tank would redraw the list all the time.
  const keyOf = s => JSON.stringify([s.inventory, s.inWorld, settings.carried ? 0 : Object.values(s.containers || {}).map(c => c.items)]);
  let last = keyOf(live.state), lastGoals = '', timer;
  const off = onLive(s => {
    const key = keyOf(s), goals = JSON.stringify(s.goals);
    // Picking up a stack changes the inventory many times a second; one search afterwards is enough.
    if (key !== last) { last = key; clearTimeout(timer); timer = setTimeout(search, 400); } else if (goals !== lastGoals) { lastGoals = goals; draw(); }
  });
  search();
  return { destroy: () => { off(); clearTimeout(timer); } };
}
