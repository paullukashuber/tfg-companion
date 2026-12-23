import { db, fmt, h, heatColor, icon, live, nameOf, onLive, refName, refreshTargets, membersOf, slot, store } from '../data.js';
import { makeSolver, STEPS, LIMIT } from '../solver.js';

const RULE_WORDS = { HIT: 'Hit', DRAW: 'Draw', PUNCH: 'Punch', BEND: 'Bend', UPSET: 'Upset', SHRINK: 'Shrink' };
const ORDER_WORDS = { ANY: 'any of the last three', LAST: 'last', NOT_LAST: 'not last', SECOND_LAST: 'second last', THIRD_LAST: 'third last' };
const ruleText = r => { const i = r.indexOf('_'); return `${RULE_WORDS[r.slice(0, i)]} ${ORDER_WORDS[r.slice(i + 1)]}`; };
const BONUS = { NONE: 'No bonus', MODESTLY_FORGED: 'Modestly forged', WELL_FORGED: 'Well forged', EXPERTLY_FORGED: 'Expertly forged', PERFECTLY_FORGED: 'Perfectly forged' };

/** Buttons in order; repeats are grouped. The first one can be marked as the next hit. */
export function sequence(steps, markNext) {
  const groups = [];
  for (const s of steps) { const g = groups[groups.length - 1]; if (g?.s === s) g.n++; else groups.push({ s, n: 1 }); }
  return h('div', { className: 'seq' }, groups.map((g, i) => h('span', { className: `hit ${STEPS[g.s].value > 0 ? 'up' : 'down'}${markNext && i === 0 ? ' next' : ''}` },
    h('b', null, STEPS[g.s].name), g.n > 1 ? `×${g.n}` : null, h('small', null, `${STEPS[g.s].value > 0 ? '+' : '−'}${Math.abs(STEPS[g.s].value)}`))));
}

/** Live view of the anvil that is open in game. Also used on the Now page. */
export function anvilPanel(state) {
  const a = state.anvil;
  if (!a) return null;
  const recipe = anvilRecipes().find(r => db.recipes[r][1] === a.recipe);
  const out = recipe === undefined ? -1 : db.recipes[recipe][3][0];
  const cold = a.workingTemperature > 0 && a.temperature < a.workingTemperature;
  const temperature = h('p', { className: cold ? 'cold' : '' }, h('span', { className: 'swatch', style: { background: heatColor(a.temperature) } }), cold ? `${Math.round(a.temperature)} °C is too cold to work. Heat it to ${Math.round(a.workingTemperature)} °C.` : `${fmt(Math.round(a.temperature))} °C, workable above ${fmt(Math.round(a.workingTemperature))} °C`);
  if (a.locked) return h('section', { className: 'bench' },
    h('div', { className: 'subject' }, slot(out, undefined, 64), h('div', null, h('p', { className: 'muted' }, 'On your anvil'), h('h2', null, out >= 0 ? nameOf(out) : a.recipe), temperature)),
    h('p', { className: 'lead' }, `You have not forged this yet. Finish it once by yourself, and from then on you see the shortest way here and above the anvil.${a.total ? ` ${a.total} ${a.total === 1 ? 'hit' : 'hits'} so far.` : ''}`));
  const x = v => `${v / LIMIT * 100}%`, next = STEPS[a.steps[0]], close = Math.abs(a.target - a.work) < 20;
  let at = a.work;
  const stops = a.steps.slice(0, -1).map(s => h('span', { className: 'stop', style: { left: x(at += STEPS[s].value) } }));
  return h('section', { className: 'bench' },
    h('div', { className: 'subject' }, slot(out, undefined, 64), h('div', null, h('p', { className: 'muted' }, 'On your anvil'), h('h2', null, out >= 0 ? nameOf(out) : a.recipe),
      temperature),
    next ? h('div', { className: 'nexthit' }, h('span', { className: 'muted' }, 'Next hit'), h('strong', null, next.name), h('span', { className: 'muted' }, `${a.total} done, ${a.steps.length} to go`)) : null),
    h('div', { className: 'track', role: 'img', 'aria-label': `Work ${a.work}, target ${a.target}` },
      h('div', { className: 'metal' }, h('i', { style: { width: x(a.work), background: heatColor(a.temperature) } })), stops,
      h('div', { className: 'at goal' + (a.target > 120 || (close && a.target < a.work) ? ' flip' : ''), style: { left: x(a.target) } }, h('span', null, `Target ${a.target}`)),
      h('div', { className: 'at' + (a.work > 120 || (close && a.work <= a.target && a.work > 20) ? ' flip' : ''), style: { left: x(a.work) } }, h('span', null, `Now ${a.work}`)),
      [0, 50, 100, 150].map(v => h('span', { className: `tick${v === LIMIT ? ' end' : ''}`, style: { left: x(v), transform: v ? null : 'none' } }, v))),
    a.steps.length ? sequence(a.steps, true) : h('p', { className: 'bad' }, 'This item can no longer be finished'),
    a.bonus ? h('p', { className: a.bonus === 'PERFECTLY_FORGED' ? 'good' : 'muted' }, `${BONUS[a.bonus]} if you follow this. ${a.spare} spare ${a.spare === 1 ? 'hit' : 'hits'} before that changes.`) : null);
}

let cached, cachedFor;
export function anvilRecipes() {
  if (cachedFor !== db.recipes) {
    cachedFor = db.recipes;
    cached = [];
    const seen = new Set();
    db.recipes.forEach((r, i) => { if (r[5]?.rules && !seen.has(r[1])) { seen.add(r[1]); cached.push(i); } });
    cached.sort((a, b) => nameOf(db.recipes[a][3][0]).localeCompare(nameOf(db.recipes[b][3][0])));
  }
  return cached;
}

export default function (root) {
  let query = '', tier = store.get('anvilTier', 9), limit = 60, off = [];
  const lead = h('p', { className: 'lead' }), byHand = h('details');
  const liveBox = h('div'), list = h('div'), count = h('p', { className: 'muted' });
  const manual = { target: 80, work: 0, rules: ['HIT_LAST', '', ''] }, manualOut = h('div', { className: 'stack' });

  const draw = () => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = anvilRecipes().filter(i => { const r = db.recipes[i]; const text = (nameOf(r[3][0]) + ' ' + refName(r[2][0])).toLowerCase(); return r[5].tier <= tier && words.every(w => text.includes(w)); });
    const earn = !!live.state.earnGuide, known = i => db.targets[db.recipes[i][1]] !== undefined;
    if (earn) rows.sort((a, b) => known(b) - known(a));
    count.textContent = earn ? `${rows.filter(known).length} of ${rows.length} unlocked` : `${rows.length} recipes`;
    lead.textContent = earn ? 'Forge an item once by yourself and its shortest way unlocks here. To see everything at once, run /companion guide always in the game.'
      : 'Targets depend on your world. In singleplayer all of them are known. On a server each one is learnt the first time you select its plan.';
    byHand.hidden = earn;
    list.replaceChildren(rows.length ? h('div', { className: 'rows smith' }, h('div', { className: 'cols' }, ['Item', 'From', 'Shortest way from a fresh, hot item', 'Hits'].map(x => h('span', null, x))),
      rows.slice(0, limit).map(i => {
        const r = db.recipes[i], extra = r[5], target = db.targets[r[1]];
        const steps = target === undefined ? null : makeSolver(target, extra.rules).solve();
        const input = membersOf(r[2][0])[0];
        return h('div', null,
          h('div', { className: 'item' }, slot(r[3][0]), h('span', null, h('b', null, nameOf(r[3][0])), h('small', null, `Tier ${Math.max(0, extra.tier)} anvil${extra.bonus ? ', can be perfect' : ''}`))),
          h('div', { className: 'item' }, icon(input), h('span', null, refName(r[2][0]))),
          h('div', { className: 'stack', style: { gap: '7px' } }, steps ? sequence(steps) : h('span', { className: 'muted' }, earn ? 'Forge it once to unlock' : 'Select this plan on an anvil once to learn its target'), h('small', { className: 'muted' }, extra.rules.map(ruleText).join(', '))),
          steps ? h('b', { 'data-label': 'Hits', style: { fontSize: '1.3rem' } }, steps.length) : h('span'));
      })) : h('p', { className: 'empty' }, 'No anvil recipe matches. Try the metal or the tool name.'),
    rows.length > limit ? h('button', { className: 'btn', style: { marginTop: '14px' }, onclick: () => { limit += 100; draw(); } }, `Show more of the ${rows.length - limit} left`) : '');
  };

  const drawManual = () => {
    const rules = manual.rules.filter(Boolean);
    const steps = rules.length ? makeSolver(manual.target, rules).solve(manual.work) : [];
    manualOut.replaceChildren(steps.length ? sequence(steps) : h('p', { className: 'muted' }, rules.length ? 'These rules cannot be met for that target' : 'Pick at least one rule'),
      steps.length ? h('p', { className: 'muted' }, `${steps.length} hits`) : '');
  };
  const number = (key, label, max) => h('label', { className: 'inline' }, label, h('input', { type: 'number', min: 0, max, value: manual[key], oninput: e => { manual[key] = Math.max(0, Math.min(max, +e.target.value || 0)); drawManual(); } }));
  const ruleSelect = i => h('select', { 'aria-label': `Rule ${i + 1}`, onchange: e => { manual.rules[i] = e.target.value; drawManual(); } },
    h('option', { value: '' }, i ? 'No further rule' : 'Pick a rule'),
    Object.keys(RULE_WORDS).flatMap(k => Object.keys(ORDER_WORDS).map(o => h('option', { value: `${k}_${o}`, selected: manual.rules[i] === `${k}_${o}` }, ruleText(`${k}_${o}`)))));

  root.append(h('div', { className: 'page' },
    liveBox,
    h('div', { className: 'stack' },
      h('div', { className: 'head' }, h('h1', null, 'Smithing'), count),
      lead,
      h('div', { className: 'row' },
        h('div', { className: 'grow', style: { minWidth: '220px' } }, h('input', { type: 'search', placeholder: 'Search tool, part or metal', 'aria-label': 'Search anvil recipes', oninput: e => { query = e.target.value; limit = 60; draw(); } })),
        h('select', { 'aria-label': 'Your anvil', onchange: e => { tier = +e.target.value; store.set('anvilTier', tier); draw(); } },
          ['Stone', 'Copper', 'Bronze', 'Wrought iron', 'Steel', 'Black steel', 'Red or blue steel'].map((n, i) => h('option', { value: i, selected: tier === i }, `${n} anvil`)), h('option', { value: 9, selected: tier === 9 }, 'Every anvil')))),
    list,
    byHand));
  byHand.append(h('summary', null, 'Calculate by hand'),
      h('div', { className: 'stack', style: { marginTop: '14px' } }, h('div', { className: 'row' }, number('target', 'Target', 150), number('work', 'Work so far', 150), [0, 1, 2].map(ruleSelect)), manualOut));

  let last = '', rules = '';
  const update = state => {
    // A newly forged item or a changed setting changes which targets the game gives out.
    const now = `${state.earnGuide}${state.forged}`;
    if (now !== rules) { rules = now; refreshTargets().then(draw); }
    const key = JSON.stringify(state.anvil || null);
    if (key !== last) { last = key; liveBox.replaceChildren(anvilPanel(state) || ''); liveBox.hidden = !state.anvil; if (state.anvil && !state.anvil.locked && db.targets[state.anvil.recipe] === undefined) refreshTargets().then(draw); }
  };
  liveBox.hidden = true;
  off.push(onLive(update));
  update(live.state);
  drawManual();
  return { destroy: () => off.forEach(f => f()) };
}
