// Loads the export, keeps the live connection, and offers small DOM helpers shared by all pages.

export const db = { ready: false, meta: null, stacks: [], lists: [], recipes: [], categories: [], byOutput: new Map(), defaults: new Map(), byId: new Map(), tfc: null, structures: [], targets: {}, fuels: [] };
export const live = { connected: false, state: { inWorld: false } };
const listeners = new Set();
export const onLive = fn => { listeners.add(fn); return () => listeners.delete(fn); };

export async function getJson(name) {
  const response = await fetch(`data/${name}?v=${encodeURIComponent(db.meta?.key || '')}`);
  if (!response.ok) throw new Error(`${name}: ${response.status}`);
  return response.json();
}

/** Loads everything but the structures' geometry. Returns false if nothing was exported yet. */
export async function loadData() {
  const response = await fetch('data/meta.json', { cache: 'no-store' });
  if (!response.ok) return false;
  db.meta = await response.json();
  const chunks = Array.from({ length: db.meta.recipeChunks }, (_, i) => getJson(`recipes-${i}.json`));
  const [stacks, lists, tfc, structures, targets, fuels, ...recipes] = await Promise.all([
    getJson('stacks.json'), getJson('lists.json'), getJson('tfc.json'), getJson('multiblocks.json'), fetch('api/targets').then(r => r.json()),
    getJson('fuels.json').catch(() => []) /* missing in data from before 0.5.0 */, ...chunks]);
  Object.assign(db, { stacks, lists, tfc, structures, targets, fuels, recipes: recipes.flat(), categories: db.meta.categories, defaults: new Map(db.meta.defaults), byOutput: new Map(), byId: new Map() });
  stacks.forEach(([id], i) => { const l = db.byId.get(id); if (l) l.push(i); else db.byId.set(id, [i]); });
  db.recipes.forEach((r, i) => {
    for (let k = 0; k < r[3].length; k += 3) {
      const l = db.byOutput.get(r[3][k]);
      if (!l) db.byOutput.set(r[3][k], [i]); else if (l[l.length - 1] !== i) l.push(i);
    }
  });
  db.ready = true;
  return true;
}

export const refreshTargets = async () => { db.targets = await fetch('api/targets').then(r => r.json()); };

/**
 * Pages redraw themselves on live updates. A button that is replaced between press and release never gets its click, so
 * updates wait until the press is over. The time limit is for a release that never arrives.
 */
let pressed = 0, missed = false;
function tell() {
  if (pressed) missed = true;
  else listeners.forEach(fn => fn(live.state));
}
function press() {
  clearTimeout(pressed);
  pressed = setTimeout(release, 5000);
}
function release() {
  clearTimeout(pressed);
  pressed = 0;
  if (missed) { missed = false; tell(); }
}

export function connect() {
  addEventListener('pointerdown', press, true);
  addEventListener('keydown', e => { if (e.key === ' ' && e.target.closest?.('button')) press(); }, true);
  // The click comes right after the release, so the page may only change once that has been handled.
  for (const type of ['pointerup', 'pointercancel', 'dragend', 'keyup', 'blur']) addEventListener(type, e => { if (pressed && (type !== 'blur' || e.target === window)) setTimeout(release); }, true);
  const source = new EventSource('api/live');
  source.onmessage = e => { live.connected = true; live.state = JSON.parse(e.data); tell(); };
  source.onerror = () => { live.connected = false; live.state = { inWorld: false }; tell(); };
}

export async function post(path, body) {
  try {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-TFG-Companion': '1' }, body: JSON.stringify(body || {}) });
    if (response.ok) return true;
    toast(await response.text());
  } catch { toast('The game is not running'); }
  return false;
}

/** An item and a fluid can share an id, so stock is counted by key: the id, with a mark in front for fluids. */
const FLUID = 'fluid|';
export const fluidKey = id => FLUID + id;
export const stockKey = stack => (isFluid(stack) ? fluidKey(idOf(stack)) : idOf(stack));
export const stackOf = key => { const fluid = key.startsWith(FLUID); return db.byId.get(fluid ? key.slice(FLUID.length) : key)?.find(s => isFluid(s) === fluid) ?? -1; };

/** What the player has by stock key: carried, in containers they opened, and in tanks they looked at. */
export function owned(key, storage = true) {
  const fluid = key.startsWith(FLUID), id = fluid ? key.slice(FLUID.length) : key;
  let n = fluid ? 0 : live.state.inventory?.[id] || 0;
  if (storage) for (const c of Object.values(live.state.containers || {})) n += (fluid ? c.fluids : c.items)?.[id] || 0;
  return n;
}

// ---- DOM

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') Object.assign(el.style, v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(3).filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

const PAGE = 4096, COLUMNS = 64;
export function icon(stack, size = 32) {
  const el = h('span', { className: 'icon', style: { width: size + 'px', height: size + 'px' }, 'aria-hidden': 'true' });
  if (stack >= 0) {
    const cell = stack % PAGE;
    el.style.backgroundImage = `url("data/icons-${Math.floor(stack / PAGE)}.png?v=${encodeURIComponent(db.meta.key)}")`;
    el.style.backgroundSize = `${COLUMNS * size}px`;
    el.style.backgroundPosition = `-${cell % COLUMNS * size}px -${Math.floor(cell / COLUMNS) * size}px`;
  }
  return el;
}

/** An item lying in a slot, like in the game. The count sits in the corner. */
export const slot = (stack, count, size = 32, props) => h(props?.onclick ? 'button' : 'span', { ...props, className: 'slot' }, icon(stack, size), count === undefined ? null : h('span', { className: 'n' }, short(count)));
const short = n => (n >= 1e6 ? `${Math.floor(n / 1e5) / 10}M` : n >= 1e4 ? `${Math.floor(n / 1000)}k` : String(n));

/** One thing you need, with how much of it you have, and maybe lines of text below its name. */
export const needRow = (stack, name, have, count, text = fmt, notes = []) => h('li', { className: 'need' }, slot(stack), h('span', { className: 'name' }, name, notes.map(n => h('small', null, n))), h('span', { className: `num${have >= count ? ' good' : ''}` }, live.state.inWorld ? `${fmt(Math.min(have, count))} / ${text(count)}` : text(count)),
  h('div', { className: `meter${have >= count ? ' good' : ''}` }, h('i', { style: { width: `${Math.min(1, have / count) * 100}%` } })));

/** TFC's heat colours, from faint red to brilliant white. Below 480 °C metal does not glow. */
const HEAT = [[1500, '#ffffff'], [1400, '#fff0c2'], [1300, '#fbd977'], [1100, '#f7b144'], [930, '#f08636'], [730, '#df5631'], [580, '#bd4030'], [480, '#93352e']];
export const heatColor = t => HEAT.find(([from]) => t >= from)?.[1] ?? '#85857d';

/** A band on a scale, optionally with a line for where the player is. */
export function scale({ min, max, from, to, at, ok, label }) {
  const x = v => `${Math.max(0, Math.min(1, (v - min) / (max - min))) * 100}%`, w = Math.max(0, Math.min(max, to) - Math.max(min, from)) / (max - min) * 100;
  return h('div', { className: 'scale', role: 'img', 'aria-label': label }, h('span', { className: `band${ok ? ' ok' : ''}`, style: { left: x(from), width: `${w}%` } }), at === undefined ? null : h('span', { className: 'mark', style: { left: x(at) } }));
}

export const nameOf = stack => db.stacks[stack]?.[1] ?? 'Unknown';
export const idOf = stack => db.stacks[stack]?.[0] ?? '';
export const isFluid = stack => db.stacks[stack]?.[2] === 1;
export const membersOf = ref => (ref >= 0 ? [ref] : ref < -1 ? db.lists[-2 - ref][1] : []);
/** "Any hammer" for tags, the item's name otherwise. */
export function refName(ref) {
  if (ref >= 0) return nameOf(ref);
  const [tag, members] = db.lists[-2 - ref];
  if (!tag) return `${nameOf(members[0])} or ${members.length - 1} other${members.length > 2 ? 's' : ''}`;
  const parts = tag.replace(/^#\w+:/, '').split(':').pop().split('/');
  // forge:tools/hammers reads "Any hammer", gtceu:circuits/lv reads "Any lv circuit".
  const words = (parts[0] === 'tools' ? parts.slice(1) : parts.reverse()).join(' ').replace(/_/g, ' ').replace(/knives$/, 'knife').replace(/ies$/, 'y').replace(/(ch|sh|ss)es$/, '$1').replace(/([^s])s$/, '$1');
  return `Any ${words}`;
}
export const amount = (n, stack) => (stack !== undefined && isFluid(stack) ? `${fmt(n)} mB` : fmt(n));
export const fmt = n => (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : Number.isInteger(n) ? n.toLocaleString('en') : n.toLocaleString('en', { maximumFractionDigits: 2 }));
export const seconds = ticks => { const s = ticks / 20; return s < 60 ? `${fmt(Math.round(s * 10) / 10)} s` : s < 3600 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`; };

let toastTimer;
export function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
}

/** Item search. Exact and prefix matches first, then shorter names. `filter` narrows the candidates. */
export function searchItems(query, filter = () => true, limit = 40) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const q = words.join(' '), hits = [];
  db.stacks.forEach(([id, name], i) => {
    const n = name.toLowerCase();
    if (!words.every(w => n.includes(w) || id.includes(w)) || !filter(i)) return;
    hits.push([n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3, n.length, i]);
  });
  const seen = new Set();
  return hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(x => x[2])
    .filter(i => { const k = db.stacks[i][0] + db.stacks[i][1]; return !seen.has(k) && seen.add(k); }).slice(0, limit);
}

let comboId = 0;
/** Search box with a keyboard-usable result list. */
export function itemSearch({ placeholder, filter, onPick, extra = () => [] }) {
  const id = 'combo' + comboId++;
  let hits = [], active = 0;
  const menu = h('div', { className: 'menu', role: 'listbox', id, hidden: true });
  const input = h('input', { type: 'search', placeholder, 'aria-label': placeholder, role: 'combobox', 'aria-expanded': 'false', 'aria-controls': id, autocomplete: 'off', spellcheck: false });
  const close = () => { menu.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const choose = hit => { close(); input.value = ''; if (hit.go) hit.go(); else onPick(hit.stack); };
  const mark = () => [...menu.children].forEach((c, i) => {
    c.setAttribute('aria-selected', i === active);
    if (i === active) { c.scrollIntoView({ block: 'nearest' }); input.setAttribute('aria-activedescendant', c.id); }
  });
  const draw = () => {
    hits = [...extra(input.value), ...searchItems(input.value, filter).map(s => ({ stack: s, name: nameOf(s), note: idOf(s) }))];
    active = 0;
    if (!input.value.trim()) return close();
    menu.replaceChildren(...(hits.length ? hits.map((s, i) => h('button', { className: 'pick', type: 'button', role: 'option', id: `${id}-${i}`, tabIndex: -1, onmousedown: e => e.preventDefault(), onclick: () => choose(s) },
      icon(s.stack), h('span', null, s.name, h('small', null, s.note))))
      : [h('p', { className: 'empty', style: { padding: '10px' } }, 'Nothing matches that name')]));
    menu.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    if (hits.length) mark();
  };
  input.addEventListener('input', draw);
  input.addEventListener('blur', close);
  input.addEventListener('focus', () => input.value && draw());
  input.addEventListener('keydown', e => {
    if (menu.hidden || !hits.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { active = (active + (e.key === 'ArrowDown' ? 1 : hits.length - 1)) % hits.length; mark(); e.preventDefault(); }
    else if (e.key === 'Enter') { choose(hits[active]); e.preventDefault(); }
    else if (e.key === 'Escape') { close(); e.preventDefault(); }
  });
  return h('div', { className: 'combo' }, input, menu);
}

export const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem('tfgc.' + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem('tfgc.' + key, JSON.stringify(value)); } catch { /* private mode */ } },
};
