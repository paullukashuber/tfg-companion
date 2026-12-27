import { amount, db, fmt, h, icon, idOf, isFluid, live, membersOf, nameOf, needRow, onLive, owned, post, refName, seconds, slot, stockKey, store, toast } from '../data.js';
import { planSteps, TIERS } from '../planner.js';
import { category, getPlanner, recipeDialogs } from '../recipes.js';
import { allOres, oresGiving } from '../veins.js';

/** A filled mold and such, if something makes it: counting by id would take an empty one for it. */
const isSpecial = stack => !!db.stacks[stack][3] && db.byOutput.has(stack);

/** Links to the ores a raw material comes from, as a note for its row. */
function oreLinks(stack) {
  const ores = oresGiving(allOres(db.tfc, db.stacks), nameOf(stack)).slice(0, 3);
  return ores.length ? [['Ore: ', ores.map((o, i) => [i ? ', ' : null, h('a', { href: `#/ores/${encodeURIComponent(o.name)}` }, o.name)])]] : [];
}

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

export default function (root, args) {
  let targets = [], plan = null, project = '', joint = false;
  const settings = store.get('craft', { tier: 1, stop: true, storage: true });
  let choices = {};
  const members = {};
  const closed = new Set();
  const title = h('div', { className: 'stack' }), tree = h('div'), side = h('div', { className: 'materials stack sticky', style: { gap: '32px' } });
  const dialog = h('dialog', { onclick: e => { if (e.target === dialog) dialog.close(); } });
  const have = stack => (live.state.inWorld && settings.storage && !isSpecial(stack) ? owned(stockKey(stack)) : 0);

  const go = next => { location.hash = '#/crafting?t=' + next.map(([s, n]) => `${encodeURIComponent(idOf(s))}*${n}`).join(','); };
  const change = patch => { Object.assign(settings, patch); store.set('craft', settings); compute(); };

  root.append(h('div', { className: 'page' },
    h('div', { className: 'head' }, title,
      h('div', { className: 'row', style: { columnGap: '22px' } },
        h('select', { 'aria-label': 'Your voltage tier', onchange: e => change({ tier: +e.target.value }) }, TIERS.map((t, i) => h('option', { value: i, selected: i === settings.tier }, i ? `${t} machines` : 'No electricity'))),
        h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: settings.stop, onchange: e => change({ stop: e.target.checked }) }), 'Stop at ingots, dusts and fluids'),
        h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: settings.storage, onchange: e => change({ storage: e.target.checked }) }), 'Use what I have'))),
    h('div', { className: 'craft' }, tree, side), dialog));

  const dialogs = recipeDialogs({ key: 'choices', dialog, changed: () => compute(), have, members, rank: s => getPlanner().ranked(s, settings.tier, settings.stop), current: s => plan.nodes.get(s)?.recipe });

  function compute() {
    if (!targets.length) return empty();
    choices = dialogs.choices();
    plan = getPlanner().plan(targets, { tier: settings.tier, stopAtMaterials: settings.stop, choices, members, have });
    draw();
  }

  /** The whole plan for the mod, which recounts what is missing by itself. Uses the same picks as on screen. */
  function steps() {
    const picks = { ...members };
    for (const n of plan.nodes.values()) for (const i of n.inputs) if (i.ref < -1) picks[i.ref] = i.stack;
    const full = getPlanner().plan(targets, { tier: settings.tier, stopAtMaterials: settings.stop, choices, members: picks });
    return planSteps(full, getPlanner(), { idOf, nameOf, isFluid, isSpecial, own: s => owned(stockKey(s)) });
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
      slot(stack), h('span', { className: 'grow' }, h('span', { className: 'qty' }, amount(need, stack)), ' ', nameOf(stack), others > 0 ? [' ', h('button', { className: 'linklike', style: { fontSize: '.9rem' }, onclick: () => dialogs.member(ref) }, `or ${others} other${others > 1 ? 's' : ''}`)] : null, h('div', null, status)),
      hasRecipes ? h('button', { className: 'btn quiet', 'aria-label': `${n.recipe === null ? 'Craft it' : 'Change'}: ${nameOf(stack)}`, onclick: () => dialogs.recipe(stack) }, n.recipe === null ? 'Craft it' : 'Change') : null);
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
        raw.length ? h('ul', { className: 'list', style: { gap: '14px' } }, raw.map(([s, n]) => { const own = have(s); return needRow(s, nameOf(s), own, n, v => amount(v, s), oreLinks(s)); }))
          : h('p', { className: 'muted' }, 'Nothing, you have everything')),
      plan.eu ? h('section', { className: 'stack' }, h('h2', null, 'Power'), h('p', null, `${fmt(plan.eu)} EU, ${seconds(plan.ticks)} of machine time with ${TIERS[settings.tier]} machines`), targets.length === 1 && settings.tier ? h('p', null, h('a', { href: `#/production?t=${encodeURIComponent(idOf(targets[0][0]))}` }, 'Plan a line that makes this all the time')) : null) : null,
      plan.tools.size ? h('section', { className: 'stack' }, h('h2', null, 'Tools and molds'), h('ul', { className: 'list' }, [...plan.tools].map(([ref]) => h('li', null, icon(membersOf(ref)[0], 24), h('span', { className: 'grow' }, refName(ref)))))) : null,
      h('section', { className: 'stack' }, h('h2', null, 'Order of work'), h('ol', { style: { margin: 0, paddingLeft: '22px' } }, order.map(n => h('li', { style: { padding: '3px 0' } }, `${nameOf(n.stack)} ×${fmt(n.make)} `, h('span', { className: 'muted' }, category(n.recipe).name)))))].filter(Boolean));
  }

  function update({ query }) { targets = parse(query.get('t')); project = (query.get('n') || '').slice(0, 100); joint = query.has('joint'); for (const k in members) delete members[k]; closed.clear(); compute(); }
  let last = '';
  const off = onLive(state => { const key = JSON.stringify([state.inventory, state.containers, state.inWorld]); if (key !== last) { last = key; if (targets.length && !dialog.open) compute(); } });
  update(args);
  return { destroy: off, update };
}
