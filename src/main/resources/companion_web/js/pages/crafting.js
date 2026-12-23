import { amount, db, fmt, h, icon, idOf, isFluid, live, membersOf, nameOf, needRow, onLive, owned, post, refName, seconds, slot, store, toast } from '../data.js';
import { isLookup, Planner, planSteps, TIERS } from '../planner.js';

let planner, plannerFor;
export const getPlanner = () => { if (plannerFor !== db.recipes) { plannerFor = db.recipes; planner = new Planner(db); } return planner; };
/** A filled mold and such, if something makes it: counting by id would take an empty one for it. */
const isSpecial = stack => !!db.stacks[stack][3] && db.byOutput.has(stack);
const category = recipe => db.categories[db.recipes[recipe][0]];

/** "id*n,id*n" to [[stack, n]]. Ids survive a new export, table indexes do not. */
function parse(text) {
  return (text || '').split(',').filter(Boolean).map(part => {
    const [id, n] = part.split('*');
    const all = db.byId.get(id);
    if (!all) return null;
    // Several stacks can share an id and differ in data. Take the one that can be made.
    return [all.find(s => db.byOutput.has(s)) ?? all[0], Math.max(1, Math.min(1e6, Math.floor(+n) || 1))];
  }).filter(Boolean);
}

function recipeFlow(recipe) {
  const [, , inputs, outputs, catalysts, extra] = db.recipes[recipe];
  const side = (flat, ref) => { const out = []; for (let i = 0; i < flat.length; i += 3) out.push(h('span', { className: 'q', title: ref(flat[i]) }, icon(membersOf(flat[i])[0], 28), `${amount(flat[i + 1], membersOf(flat[i])[0])}${flat[i + 2] < 1 ? ` (${fmt(flat[i + 2] * 100)} %)` : ''}`)); return out; };
  return h('div', { className: 'flow' },
    extra?.grid ? h('span', { className: 'grid3' }, extra.grid.map(ref => h('span', { title: ref === -1 ? '' : refName(ref) }, ref === -1 ? null : icon(membersOf(ref)[0])))) : side(inputs, refName),
    catalysts.map(c => h('span', { className: 'q', title: `${refName(c)}, not used up` }, icon(membersOf(c)[0], 28), h('small', { className: 'muted' }, 'kept'))),
    h('span', { className: 'muted' }, 'makes'), side(outputs, refName));
}

function recipeFacts(recipe) {
  const extra = db.recipes[recipe][5] || {}, facts = [];
  if (extra.volt) facts.push(`${fmt(extra.eu)} EU/t`);
  if (extra.ticks) facts.push(seconds(extra.ticks));
  if (extra.coil) facts.push(`coils ${fmt(extra.coil)} K`);
  if (extra.heat) facts.push(`${fmt(extra.heat)} °C`);
  if (extra.tier > 0) facts.push(`tier ${extra.tier} anvil`);
  if (extra.conditions) facts.push(...extra.conditions);
  return facts.join(', ');
}

export default function (root, args) {
  let targets = [], plan = null, project = '', joint = false;
  const settings = store.get('craft', { tier: 1, stop: true, storage: true });
  let choices = {}, members = {};
  const closed = new Set();
  const title = h('div', { className: 'stack' }), tree = h('div'), side = h('div', { className: 'materials stack sticky', style: { gap: '32px' } });
  const dialog = h('dialog', { onclick: e => { if (e.target === dialog) dialog.close(); } });
  const have = stack => (live.state.inWorld && settings.storage && !isFluid(stack) && !isSpecial(stack) ? owned(idOf(stack)) : 0);

  const go = next => { location.hash = '#/crafting?t=' + next.map(([s, n]) => `${encodeURIComponent(idOf(s))}*${n}`).join(','); };
  const change = patch => { Object.assign(settings, patch); store.set('craft', settings); compute(); };

  root.append(h('div', { className: 'page' },
    h('div', { className: 'head' }, title,
      h('div', { className: 'row', style: { columnGap: '22px' } },
        h('select', { 'aria-label': 'Your voltage tier', onchange: e => change({ tier: +e.target.value }) }, TIERS.map((t, i) => h('option', { value: i, selected: i === settings.tier }, i ? `${t} machines` : 'No electricity'))),
        h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: settings.stop, onchange: e => change({ stop: e.target.checked }) }), 'Stop at ingots, dusts and fluids'),
        h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: settings.storage, onchange: e => change({ storage: e.target.checked }) }), 'Use what I have'))),
    h('div', { className: 'craft' }, tree, side), dialog));

  const refresh = () => { store.set('choices', { ...store.get('choices', {}), ...saved() }); compute(); };
  /** Choices are kept by item id and recipe id so they still hold after the pack updates. */
  const saved = () => Object.fromEntries(Object.entries(choices).map(([s, r]) => [idOf(+s), r === 'raw' ? 'raw' : db.recipes[r][1]]));
  function restore() {
    const byId = store.get('choices', {});
    choices = {};
    for (const [id, recipe] of Object.entries(byId)) for (const s of db.byId.get(id) || []) {
      if (recipe === 'raw') { choices[s] = 'raw'; continue; }
      const found = (db.byOutput.get(s) || []).find(r => recipe && db.recipes[r][1] === recipe);
      if (found !== undefined) choices[s] = found;
    }
  }

  function pickRecipe(stack) {
    const ranked = getPlanner().ranked(stack, settings.tier, settings.stop), current = plan.nodes.get(stack)?.recipe;
    const usable = ranked.filter(r => !isLookup(category(r.r).id)), found = ranked.filter(r => isLookup(category(r.r).id));
    const set = value => {
      if (value === undefined) { delete choices[stack]; const all = store.get('choices', {}); delete all[idOf(stack)]; store.set('choices', all); }
      else choices[stack] = value;
      dialog.close(); refresh();
    };
    const row = r => h('button', { className: `recipe${r === current ? ' on' : ''}`, onclick: () => set(r) },
      h('span', { className: 'row' }, category(r).machines.length ? icon(membersOf(category(r).machines[0])[0], 24) : null, h('b', null, category(r).name), h('span', { className: 'muted' }, recipeFacts(r))), recipeFlow(r));
    let shown = 40;
    const body = h('div', { className: 'body' });
    const fill = () => body.replaceChildren(
      ...usable.slice(0, shown).map(x => row(x.r)),
      usable.length > shown ? h('button', { className: 'btn', style: { margin: '14px 0' }, onclick: () => { shown += 60; fill(); } }, `Show ${Math.min(60, usable.length - shown)} more`) : '',
      found.length ? h('details', { style: { marginTop: '16px' } }, h('summary', null, `Recycling, loot and lookups (${found.length})`), ...found.slice(0, 80).map(x => row(x.r))) : '');
    fill();
    dialog.replaceChildren(h('header', null, icon(stack), h('h2', { className: 'grow' }, nameOf(stack)),
      choices[stack] !== undefined ? h('button', { className: 'btn', onclick: () => set(undefined) }, 'Automatic') : null,
      h('button', { className: 'btn', onclick: () => set('raw') }, 'Do not craft'), h('button', { className: 'btn', onclick: () => dialog.close() }, 'Close')), body);
    dialog.showModal();
    (body.querySelector('.recipe.on') || body.querySelector('.recipe'))?.focus();
  }

  function pickMember(ref) {
    dialog.replaceChildren(h('header', null, h('h2', { className: 'grow' }, refName(ref)), h('button', { className: 'btn', onclick: () => dialog.close() }, 'Close')),
      h('div', { className: 'body' }, membersOf(ref).slice(0, 200).map(s => h('button', { className: 'pick', onclick: () => { members[ref] = s; dialog.close(); compute(); } }, icon(s), h('span', null, nameOf(s)), have(s) ? h('span', { className: 'num good' }, `have ${fmt(have(s))}`) : null))));
    dialog.showModal();
  }

  function compute() {
    if (!targets.length) return empty();
    plan = getPlanner().plan(targets, { tier: settings.tier, stopAtMaterials: settings.stop, choices, members, have });
    draw();
  }

  /** The whole plan for the mod, which recounts what is missing by itself. Uses the same picks as on screen. */
  function steps() {
    const picks = { ...members };
    for (const n of plan.nodes.values()) for (const i of n.inputs) if (i.ref < -1) picks[i.ref] = i.stack;
    const full = getPlanner().plan(targets, { tier: settings.tier, stopAtMaterials: settings.stop, choices, members: picks });
    return planSteps(full, getPlanner(), { idOf, nameOf, isFluid, isSpecial, own: s => owned(idOf(s)) });
  }

  function empty() {
    title.replaceChildren(h('h1', null, 'Crafting'));
    side.replaceChildren();
    side.hidden = true;
    const ideas = ['gtceu:electric_blast_furnace', 'gtceu:lv_machine_hull', 'gtceu:basic_electronic_circuit', 'tfc:crucible', 'gtceu:lv_macerator', 'gtceu:lv_electric_motor'].flatMap(id => db.byId.get(id)?.[0] ?? []);
    tree.replaceChildren(h('div', { className: 'stack' }, h('p', { className: 'lead' }, 'Find an item at the top of the page (press /) to see everything that goes into it: which recipes, how many batches, and the raw materials in total, minus what you already have.'), live.state.inWorld ? h('p', null, h('a', { href: '#/make' }, 'See what you can make with your items right now')) : null,
      h('div', { className: 'ideas', style: { marginTop: '14px' } }, ideas.map(s => h('button', { onclick: () => go([[s, 1]]) }, icon(s, 64), nameOf(s))))));
  }

  function node(stack, need, ref, shown) {
    const n = plan.nodes.get(stack), first = !shown.has(stack), hasRecipes = db.byOutput.has(stack);
    shown.add(stack);
    const open = first && n.recipe !== null && n.runs > 0, collapsed = closed.has(stack);
    const others = ref !== undefined && ref < -1 ? membersOf(ref).length - 1 : 0;
    const status = n.need > 0 && n.have >= n.need ? h('span', { className: 'good' }, 'you have it')
      : !first && n.recipe !== null ? h('span', { className: 'via' }, 'counted above')
        : n.recipe !== null ? h('span', { className: 'via' }, `${category(n.recipe).name}${need < n.need ? `, ${amount(n.need, stack)} needed in total` : ''}${n.runs > 1 ? `, ${fmt(n.runs)} batches` : ''}${n.have ? `, ${fmt(n.have)} in stock` : ''}`)
          : h('span', { className: 'via' }, n.cut ? 'raw, every recipe needs itself' : 'raw material');
    const line = h('div', { className: 'node' },
      h('button', { className: 'toggle', style: { visibility: open ? 'visible' : 'hidden' }, 'aria-expanded': String(!collapsed), 'aria-label': `${collapsed ? 'Expand' : 'Collapse'} ${nameOf(stack)}`, onclick: () => { if (collapsed) closed.delete(stack); else closed.add(stack); drawTree(); } }, ''),
      slot(stack), h('span', { className: 'grow' }, h('span', { className: 'qty' }, amount(need, stack)), ' ', nameOf(stack), others > 0 ? [' ', h('button', { className: 'linklike', style: { fontSize: '.9rem' }, onclick: () => pickMember(ref) }, `or ${others} other${others > 1 ? 's' : ''}`)] : null, h('div', null, status)),
      hasRecipes ? h('button', { className: 'btn quiet', 'aria-label': `${n.recipe === null ? 'Craft it' : 'Change'}: ${nameOf(stack)}`, onclick: () => pickRecipe(stack) }, n.recipe === null ? 'Craft it' : 'Change') : null);
    const children = open && !collapsed ? n.inputs.map(i => i.tool || i.chance === 0
      ? h('li', null, h('div', { className: 'node' }, h('span', { className: 'toggle' }), slot(i.stack), h('span', { className: 'grow' }, h('span', { className: 'qty' }, fmt(i.per)), ' ', refName(i.ref), h('div', { className: 'via' }, 'tool, not used up'))))
      : i.cycle ? h('li', null, h('div', { className: 'node' }, h('span', { className: 'toggle' }), slot(i.stack), h('span', { className: 'grow' }, h('span', { className: 'qty' }, amount(i.amount, i.stack)), ' ', nameOf(i.stack), h('div', { className: 'bad' }, 'needs itself, get this one another way'))))
        : node(i.stack, i.amount, i.ref, shown)) : [];
    return h('li', null, line, children.length ? h('ul', null, children) : null);
  }

  const drawTree = () => { const shown = new Set(); tree.replaceChildren(h('ul', { className: 'tree' }, targets.map(([s, n]) => node(s, n, undefined, shown)))); };

  function draw() {
    title.replaceChildren(...(targets.length === 1 ? [h('div', { className: 'item', style: { flexWrap: 'wrap', gap: '14px 22px' } }, slot(targets[0][0], undefined, 64), h('h1', null, nameOf(targets[0][0])),
      h('label', { className: 'inline' }, 'Amount', h('input', { type: 'number', min: 1, max: 1000000, value: targets[0][1], onchange: e => go([[targets[0][0], Math.max(1, Math.floor(+e.target.value) || 1)]]) })))]
      : [h('div', null, project && !joint ? h('p', { className: 'muted' }, 'Everything for') : null, h('h1', null, project || `${targets.length} different items`))]));
    drawTree();
    side.hidden = false;

    const raw = [...plan.raw].filter(([, n]) => n > 0).sort((a, b) => isFluid(a[0]) - isFluid(b[0]) || b[1] - a[1]);
    const goalName = targets.length === 1 ? `${nameOf(targets[0][0])}${targets[0][1] > 1 ? ` ×${targets[0][1]}` : ''}` : project ? `Parts for ${project}` : `${targets.length} items`;
    const order = [...plan.steps];
    side.replaceChildren(...[
      h('section', { className: 'stack' }, h('div', { className: 'head' }, h('h2', null, 'Raw materials'), joint ? null : h('button', { className: 'btn', disabled: !live.state.inWorld, onclick: async () => { if (await post('api/goals', { add: { name: goalName, plan: targets.map(([s, n]) => `${idOf(s)}*${n}`).join(','), steps: steps() } })) toast('Pinned to your goals'); } }, 'Pin as goal')),
        raw.length ? h('ul', { className: 'list', style: { gap: '14px' } }, raw.map(([s, n]) => { const own = have(s); return needRow(s, nameOf(s), own, n, v => amount(v, s)); }))
          : h('p', { className: 'muted' }, 'Nothing, you have everything')),
      plan.eu ? h('section', { className: 'stack' }, h('h2', null, 'Power'), h('p', null, `${fmt(plan.eu)} EU, ${seconds(plan.ticks)} of machine time with ${TIERS[settings.tier]} machines`)) : null,
      plan.tools.size ? h('section', { className: 'stack' }, h('h2', null, 'Tools and molds'), h('ul', { className: 'list' }, [...plan.tools].map(([ref]) => h('li', null, icon(membersOf(ref)[0], 24), h('span', { className: 'grow' }, refName(ref)))))) : null,
      h('section', { className: 'stack' }, h('h2', null, 'Order of work'), h('ol', { style: { margin: 0, paddingLeft: '22px' } }, order.map(n => h('li', { style: { padding: '3px 0' } }, `${nameOf(n.stack)} ×${fmt(n.make)} `, h('span', { className: 'muted' }, category(n.recipe).name)))))].filter(Boolean));
  }

  function update({ query }) { targets = parse(query.get('t')); project = (query.get('n') || '').slice(0, 100); joint = query.has('joint'); members = {}; closed.clear(); restore(); compute(); }
  let last = '';
  const off = onLive(state => { const key = JSON.stringify([state.inventory, state.containers, state.inWorld]); if (key !== last) { last = key; if (targets.length && !dialog.open) compute(); } });
  update(args);
  return { destroy: off, update };
}
