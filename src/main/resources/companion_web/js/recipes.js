// Recipes as the Crafting and Production pages show them, and the dialogs to swap one.

import { amount, db, fmt, h, icon, idOf, membersOf, nameOf, refName, seconds, store } from './data.js';
import { isLookup, Planner } from './planner.js';

let planner, plannerFor;
export const getPlanner = () => { if (plannerFor !== db.recipes) { plannerFor = db.recipes; planner = new Planner(db); } return planner; };
export const category = recipe => db.categories[db.recipes[recipe][0]];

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

/**
 * Lets the player choose a recipe or a tag's member. `key` is where the choices are kept. They are kept by item id and recipe id,
 * so they still hold after the pack updates. `members` is filled in place.
 */
export function recipeDialogs({ key, dialog, changed, have, members, rank, current }) {
  const read = () => store.get(key, {});
  /** Some recipes have no id to save. A choice of one of them lasts as long as the page is open. */
  const nameless = {};
  function choices() {
    const found = {};
    for (const [id, recipe] of Object.entries(read())) for (const s of db.byId.get(id) || []) {
      if (recipe === 'raw') { found[s] = 'raw'; continue; }
      const r = (db.byOutput.get(s) || []).find(r => recipe && db.recipes[r][1] === recipe);
      if (r !== undefined) found[s] = r;
    }
    return { ...found, ...nameless };
  }

  function recipe(stack) {
    const ranked = rank(stack), on = current(stack);
    const usable = ranked.filter(r => !isLookup(category(r.r).id)), found = ranked.filter(r => isLookup(category(r.r).id));
    const set = value => {
      const all = read();
      delete nameless[stack];
      if (value !== undefined && value !== 'raw' && !db.recipes[value][1]) nameless[stack] = value;
      if (value === undefined) delete all[idOf(stack)]; else all[idOf(stack)] = value === 'raw' ? 'raw' : db.recipes[value][1];
      store.set(key, all);
      dialog.close();
      changed();
    };
    const row = r => h('button', { className: `recipe${r === on ? ' on' : ''}`, onclick: () => set(r) },
      h('span', { className: 'row' }, category(r).machines.length ? icon(membersOf(category(r).machines[0])[0], 24) : null, h('b', null, category(r).name), h('span', { className: 'muted' }, recipeFacts(r))), recipeFlow(r));
    let shown = 40;
    const body = h('div', { className: 'body' });
    const fill = () => body.replaceChildren(
      ...usable.slice(0, shown).map(x => row(x.r)),
      usable.length > shown ? h('button', { className: 'btn', style: { margin: '14px 0' }, onclick: () => { shown += 60; fill(); } }, `Show ${Math.min(60, usable.length - shown)} more`) : '',
      found.length ? h('details', { style: { marginTop: '16px' } }, h('summary', null, `Recycling, loot and lookups (${found.length})`), ...found.slice(0, 80).map(x => row(x.r))) : '');
    fill();
    dialog.replaceChildren(h('header', null, icon(stack), h('h2', { className: 'grow' }, nameOf(stack)),
      choices()[stack] !== undefined ? h('button', { className: 'btn', onclick: () => set(undefined) }, 'Automatic') : null,
      h('button', { className: 'btn', onclick: () => set('raw') }, 'Do not craft'), h('button', { className: 'btn', onclick: () => dialog.close() }, 'Close')), body);
    dialog.showModal();
    (body.querySelector('.recipe.on') || body.querySelector('.recipe'))?.focus();
  }

  function member(ref) {
    dialog.replaceChildren(h('header', null, h('h2', { className: 'grow' }, refName(ref)), h('button', { className: 'btn', onclick: () => dialog.close() }, 'Close')),
      h('div', { className: 'body' }, membersOf(ref).slice(0, 200).map(s => h('button', { className: 'pick', onclick: () => { members[ref] = s; dialog.close(); changed(); } }, icon(s), h('span', null, nameOf(s)), have(s) ? h('span', { className: 'num good' }, `have ${fmt(have(s))}`) : null))));
    dialog.showModal();
  }
  return { choices, recipe, member };
}
