import { db, fmt, h, icon, idOf, isFluid, itemSearch, membersOf, nameOf, refName, seconds, slot, store } from '../data.js';
import { byHand, generators, machineFor, machinesOf, TIERS, TOP_TIER, VOLTAGES } from '../planner.js';
import { category, getPlanner, recipeDialogs } from '../recipes.js';

const UNITS = { s: ['per second', 1], min: ['per minute', 60], h: ['per hour', 3600] };
const IDEAS = ['gtceu:steel_plate', 'gtceu:lv_electric_motor', 'gtceu:basic_electronic_circuit', 'gtceu:polyethylene', 'gtceu:aluminium_ingot', 'gtceu:sulfuric_acid'];

/** A rate in the unit it reads best in, as small ones would all look like zero per second. */
export function rateText(perSecond, fluid = false) {
  const [unit, factor] = perSecond >= .1 ? ['s', 1] : perSecond * 60 >= .1 ? ['min', 60] : ['h', 3600], n = perSecond * factor;
  return `${n > 0 && n < .01 ? 'under 0.01' : fmt(n >= 100 ? Math.round(n) : Math.round(n * 100) / 100)}${fluid ? ' mB' : ''}/${unit}`;
}
const PLACES = { overworld: 'the Overworld', 'the nether': 'the Beneath', moon: 'the Moon' };
/** "Only in the Overworld or the Beneath", from the conditions of a fuel. */
export function placesText(conditions = []) {
  const places = conditions.map(c => /^Dimension: (.+)$/.exec(c)?.[1]).filter(Boolean).map(p => PLACES[p] || p[0].toUpperCase() + p.slice(1)).sort().reverse();
  return places.length ? `Only in ${places.join(' or ')}` : '';
}
const times = n => `${fmt(n)} ×`;

export default function (root, args) {
  const settings = store.get('line', { tier: Math.max(1, store.get('craft', {}).tier || 1), stop: true, unit: 's', fuels: { 'gtceu:combustion_generator': 'gtceu:diesel', 'gtceu:gas_turbine': 'gtceu:benzene' } });
  settings.tier = Math.min(settings.tier, TOP_TIER);
  let target = null, perSecond = 1, line = null;
  const members = {};
  const title = h('div', { className: 'stack' }), steps = h('div', { className: 'stack' }), side = h('div', { className: 'materials stack sticky', style: { gap: '32px' } });
  const dialog = h('dialog', { onclick: e => { if (e.target === dialog) dialog.close(); } });
  const craft = getPlanner();
  const dialogs = recipeDialogs({ key: 'lineChoices', dialog, changed: () => compute(), have: () => 0, members,
    rank: s => craft.rankedForMachines(s, settings.tier, settings.stop), current: s => line.steps.find(x => x.stack === s)?.recipe });

  const go = (stack, rate) => { location.hash = `#/production?t=${encodeURIComponent(idOf(stack))}*${+(rate * 60).toPrecision(8)}`; };
  const change = patch => { Object.assign(settings, patch); store.set('line', settings); compute(); };
  const picker = itemSearch({ placeholder: 'What should the line make?', filter: s => db.byOutput.has(s), onPick: s => go(s, isFluid(s) ? 100 : 1) });

  root.append(h('div', { className: 'page' },
    h('div', { className: 'head' }, title, h('div', { className: 'row', style: { columnGap: '22px' } },
      h('select', { 'aria-label': 'Your voltage tier', onchange: e => change({ tier: +e.target.value }) }, TIERS.map((t, i) => (i && i <= TOP_TIER ? h('option', { value: i, selected: i === settings.tier }, `${t} machines`) : null))),
      h('label', { className: 'inline' }, h('input', { type: 'checkbox', checked: settings.stop, onchange: e => change({ stop: e.target.checked }) }), 'Stop at ingots, dusts and fluids'))),
    h('div', { className: 'craft machines' }, steps, side), dialog));

  function compute() {
    if (target === null) return empty();
    line = craft.rate([[target, perSecond]], { tier: settings.tier, stopAtMaterials: settings.stop, choices: dialogs.choices(), members });
    draw();
  }

  function empty() {
    title.replaceChildren(h('h1', null, 'Production'));
    side.hidden = true;
    steps.replaceChildren(h('p', { className: 'lead' }, 'For things you need all the time: pick one and how many you want per second. You get the machines to build, the power they draw and the generators that cover it.'),
      h('div', { style: { maxWidth: '520px' } }, picker),
      h('div', { className: 'ideas', style: { marginTop: '14px' } }, IDEAS.flatMap(id => db.byId.get(id)?.find(s => db.byOutput.has(s)) ?? []).map(s => h('button', { onclick: () => go(s, isFluid(s) ? 100 : 1) }, icon(s, 64), nameOf(s)))));
  }

  function row(step) {
    const cat = category(step.recipe), machine = machineFor(cat, step.tier, db.stacks), extra = db.recipes[step.recipe][5] || {};
    const notes = [extra.coil ? `coils for ${fmt(extra.coil)} K` : null, ...(extra.conditions || [])].filter(Boolean);
    return h('div', null,
      h('div', { className: 'item' }, slot(step.stack), h('span', null, nameOf(step.stack), h('small', null, rateText(step.need, isFluid(step.stack))))),
      step.untimed ? byHand(step, cat, machine) ? h('div', null, 'By hand', h('small', null, `${cat.name}, ${rateText(step.runs)}`))
        : h('div', { className: 'item' }, icon(machine), h('span', null, nameOf(machine), h('small', null, `${rateText(step.runs)}, time not known`)))
        : h('div', { className: 'item' }, icon(machine), h('span', null, h('b', null, times(step.machines)), ' ', machine < 0 ? cat.name : nameOf(machine),
          h('small', null, `${Math.max(1, Math.round(step.exact / step.machines * 100))} % busy, ${seconds(step.ticks)} each`),
          step.above ? h('small', { className: 'bad' }, `Needs ${TIERS[step.tier]}, above your tier`) : null, notes.length ? h('small', null, notes.join(', ')) : null)),
      h('span', null, step.eu ? [`${fmt(step.eu * step.machines)} EU/t`, step.machines > 1 ? h('small', null, `${fmt(step.eu)} each`) : null] : h('small', null, step.untimed ? 'No EU' : 'No EU, burns fuel')),
      h('button', { className: 'btn quiet', 'aria-label': `Change: ${nameOf(step.stack)}`, onclick: () => dialogs.recipe(step.stack) }, 'Change'));
  }

  /** Generators for the line, each with the fuel the player chose for it. */
  function power() {
    return generators(db, line, settings.tier).map(g => {
      const key = f => idOf(membersOf(f.inputs[0][0])[0]), id = db.categories[g.category].id;
      const fuel = g.fuels.find(f => key(f) === settings.fuels[id]) || g.fuels[0];
      return h('li', { className: 'gen' }, h('div', { className: 'item' }, slot(g.machine), h('span', null, h('b', null, times(fuel.count)), ' ', nameOf(g.machine),
        h('small', null, `${fmt(fuel.output)} EU/t each, ${fuel.inputs.map(([ref, n]) => `${rateText(n, isFluid(membersOf(ref)[0]))}${g.fuels.length > 1 && fuel.inputs.length === 1 ? '' : ` ${refName(ref)}`}`).join(', ')}`), placesText(fuel.conditions) ? h('small', null, placesText(fuel.conditions)) : null)),
      g.fuels.length > 1 ? h('select', { 'aria-label': `Fuel for ${nameOf(g.machine)}`, onchange: e => change({ fuels: { ...settings.fuels, [id]: e.target.value } }) }, g.fuels.map(f => h('option', { value: key(f), selected: f === fuel }, f.inputs.map(([ref]) => refName(ref)).join(' + ')))) : null);
    });
  }

  function draw() {
    const [, factor] = UNITS[settings.unit] || UNITS.s;
    title.replaceChildren(h('div', { className: 'item', style: { flexWrap: 'wrap', gap: '14px 22px' } }, slot(target, undefined, 64), h('h1', null, nameOf(target)),
      h('label', { className: 'inline' }, isFluid(target) ? 'mB' : 'Amount', h('input', { type: 'number', min: 0, step: 'any', value: +(perSecond * factor).toPrecision(6), onchange: e => { const n = +e.target.value; if (n > 0) go(target, Math.min(n / factor, 1e6)); else e.target.value = +(perSecond * factor).toPrecision(6); } })),
      h('select', { 'aria-label': 'Time unit', onchange: e => change({ unit: e.target.value }) }, Object.entries(UNITS).map(([k, [name]]) => h('option', { value: k, selected: k === settings.unit }, name)))));
    const total = line.steps.reduce((n, s) => n + s.machines, 0), untimed = line.steps.some(s => s.untimed);
    const build = [...machinesOf(line, db)], large = build.map(([s]) => db.structures.find(x => x.id === idOf(s))).filter(Boolean);
    steps.replaceChildren(h('div', { className: 'head' }, h('h2', null, line.steps.length ? `${fmt(total)} ${total === 1 ? 'machine' : 'machines'}` : 'Nothing makes this'),
      build.length ? h('a', { className: 'btn', href: `#/crafting?t=${build.map(([s, n]) => `${encodeURIComponent(idOf(s))}*${n}`).join(',')}&n=${encodeURIComponent(`the ${nameOf(target)} line`)}` }, 'Plan crafting') : null),
      large.length ? h('p', { className: 'muted' }, 'The crafting plan has only the controller of large machines. Plan their other blocks under Structures: ', large.map((x, i) => [i ? ', ' : '', h('a', { href: `#/structures/${encodeURIComponent(x.id)}` }, x.name)]), '.') : '',
      line.steps.length ? h('div', { className: 'rows line' }, h('div', { className: 'cols' }, ['Makes', 'With', 'Power', ''].map(x => h('span', null, x))), line.steps.map(row)) : h('p', { className: 'muted' }, 'You set it to be brought in, or no recipe leads to it. ', h('button', { className: 'linklike', onclick: () => dialogs.recipe(target) }, 'Choose a recipe')),
      untimed ? h('p', { className: 'muted' }, 'Some steps are done by hand or have no known time, so they are missing from the number of machines. "Change" may offer a recipe that has one.') : '',
      h('div', { style: { maxWidth: '520px', marginTop: '14px' } }, picker));

    const flows = (map, craftable) => h('ul', { className: 'list' }, [...map].filter(([, n]) => n > 0).sort((a, b) => isFluid(a[0]) - isFluid(b[0]) || b[1] - a[1]).map(([s, n]) => h('li', null, slot(s), h('span', { className: 'grow' }, nameOf(s),
      craftable && db.byOutput.has(s) ? h('div', null, h('button', { className: 'linklike', style: { fontSize: '.9rem' }, 'aria-label': `Make it here too: ${nameOf(s)}`, onclick: () => dialogs.recipe(s) }, 'Make it here too')) : null), h('span', { className: 'num' }, rateText(n, isFluid(s))))));
    const gens = line.peak ? power() : [], amps = line.peak / VOLTAGES[settings.tier];
    side.hidden = !line.steps.length;
    side.replaceChildren(...[
      h('section', { className: 'stack' }, h('h2', null, 'Power'), line.peak ? h('dl', { className: 'figures' },
        h('div', null, h('dt', null, 'All machines running'), h('dd', null, `${fmt(line.peak)} EU/t`), h('small', { className: 'muted' }, `${fmt(Math.ceil(amps * 10) / 10)} A at ${TIERS[settings.tier]}`)),
        h('div', null, h('dt', null, 'On average'), h('dd', null, `${fmt(Math.round(line.eu * 10) / 10)} EU/t`))) : h('p', { className: 'muted' }, 'This line needs no electricity.')),
      gens.length ? h('section', { className: 'stack' }, h('h2', null, 'One of these covers it'), h('ul', { className: 'watchlist', style: { gap: '20px' } }, gens),
        h('p', { className: 'muted' }, 'Enough for all machines at once, with fuel for the average. Loss in cables is not included.')) : line.peak && !db.fuels.length ? h('p', { className: 'muted' }, 'To see generators, run /companion export in game once.') : null,
      line.external.size ? h('section', { className: 'stack' }, h('h2', null, 'Bring in'), flows(line.external, true)) : null,
      line.surplus.size ? h('section', { className: 'stack' }, h('h2', null, 'Left over'), flows(line.surplus, false), h('p', { className: 'muted' }, 'Not used again by this line. Empty it out, or machines will stop.')) : null,
      line.kept.size ? h('section', { className: 'stack' }, h('h2', null, 'Stays in the machines'), h('ul', { className: 'list' }, [...line.kept].map(ref => h('li', null, icon(membersOf(ref)[0], 24), h('span', { className: 'grow' }, refName(ref)))))) : null,
      h('details', null, h('summary', null, 'What this leaves out'), h('p', { className: 'muted', style: { marginTop: '10px' } }, 'Faster work from better coils, parallel hatches and batch mode, extra byproducts from higher tiers, and large generators, because their output depends on the rotor or on additives. Multiblocks count as powered at the tier shown.'))].filter(Boolean));
  }

  function update({ query }) {
    const [id, perMinute] = (query.get('t') || '').split('*'), all = db.byId.get(id);
    target = all ? all.find(s => db.byOutput.has(s)) ?? all[0] : null;
    perSecond = Math.min(1e6, +perMinute > 0 ? +perMinute / 60 : target !== null && isFluid(target) ? 100 : 1);
    for (const k in members) delete members[k];
    compute();
  }
  update(args);
  return { update };
}
