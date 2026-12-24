import { byOre, findOres, readVeins } from './veins.js';
import { connect, db, fmt, h, icon, idOf, itemSearch, live, loadData, onLive, store } from './data.js';

const PAGES = [
  ['now', 'Now', 'minecraft:clock'], ['structures', 'Structures', 'gtceu:electric_blast_furnace'], ['crafting', 'Crafting', 'tfc:wood/planks/oak_workbench'], ['smithing', 'Smithing', 'tfc:metal/anvil/steel'],
  ['metals', 'Metals', 'gtceu:tin_ingot'], ['ores', 'Ores', 'tfc:ore/normal_native_copper'], ['crops', 'Crops', 'tfc:food/wheat'], ['storage', 'Storage', 'tfc:wood/chest/oak'],
  ['make', 'Make now', 'gtceu:steel_hammer'], ['production', 'Production', 'gtceu:lv_assembler'],
];
const main = document.getElementById('main'), nav = document.getElementById('nav'), liveText = document.getElementById('live');
// The menu is a hotbar: a slot per page, and the number keys switch between them as in the game.
const drawNav = () => {
  const open = nav.querySelector('[aria-current]')?.dataset.id;
  nav.replaceChildren(...PAGES.map(([id, name, item], i) => h('a', { href: '#/' + id, 'data-id': id, 'aria-current': id === open ? 'page' : null, 'aria-keyshortcuts': String((i + 1) % 10), title: `${name} (key ${(i + 1) % 10})` }, icon(db.byId.get(item)?.[0] ?? -1), name)));
};
drawNav();

let ores = null, oresOf = null;
/** Where to find an ore, for the search. "Copper" should offer the ore and not only things made of it. */
function oresFor(words) {
  if (!db.tfc) return [];
  if (oresOf !== db.tfc) { oresOf = db.tfc; ores = [...byOre(readVeins(db.tfc.veins, s => db.stacks[s]?.[1] ?? '')).values()]; }
  return findOres(ores, words).slice(0, 4).map(o => ({ stack: o.stack, name: o.name, note: 'Ore, where to find it', go: () => { location.hash = `#/ores/${encodeURIComponent(o.name)}`; } }));
}

const find = itemSearch({
  placeholder: 'Find an item, ore or structure', filter: s => db.byOutput.has(s),
  onPick: s => { location.hash = `#/crafting?t=${encodeURIComponent(idOf(s))}*1`; },
  extra: q => { const words = q.toLowerCase().split(/\s+/).filter(Boolean); return words.length ? db.structures.filter(s => words.every(w => s.name.toLowerCase().includes(w))).sort((a, b) => a.name.length - b.name.length).slice(0, 4).map(s => ({ stack: s.icon ?? -1, name: s.name, note: `Structure, ${s.size.join(' × ')}`, go: () => { location.hash = `#/structures/${encodeURIComponent(s.id)}`; } })).concat(oresFor(words)) : []; },
});
document.getElementById('find').append(find);
addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.target.closest('input, select, textarea') || document.querySelector('dialog[open]')) return;
  if (e.key === '/') { e.preventDefault(); find.querySelector('input').focus(); }
  else if (/^\d$/.test(e.key) && PAGES[(+e.key + 9) % 10]) location.hash = '#/' + PAGES[(+e.key + 9) % 10][0];
});

const themeButton = document.getElementById('theme'), root = document.documentElement;
function drawTheme() {
  const other = root.dataset.theme === 'light' ? 'dark' : 'light';
  themeButton.textContent = `${other === 'light' ? 'Light' : 'Dark'} mode`;
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(root).getPropertyValue('--ground');
  themeButton.onclick = () => { root.dataset.theme = other; store.set('theme', other); drawTheme(); };
}
drawTheme();

let cleanup = null, token = 0, current = null;

async function route() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [id = 'now', ...rest] = path.split('/');
  const page = PAGES.find(p => p[0] === id) || PAGES[0];
  const args = { path: rest.map(decodeURIComponent).join('/'), query: new URLSearchParams(query) };
  // Moving within a page (another structure, another recipe) updates it instead of rebuilding.
  if (current?.id === page[0] && current.update) { current.update(args); return; }
  const mine = ++token;
  cleanup?.();
  cleanup = null;
  nav.querySelectorAll('a').forEach(a => a.dataset.id === page[0] ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  document.title = `${page[1]} | TFG Companion`;
  if (!db.ready) { current = null; return; }
  const module = await import(`./pages/${page[0]}.js`);
  if (mine !== token) return;
  main.replaceChildren();
  main.scrollTop = 0;
  const handle = module.default(main, args) || {};
  cleanup = handle.destroy;
  current = { id: page[0], update: handle.update };
}

function waiting(state) {
  const phase = state.export?.phase, busy = ['recipes', 'structures', 'icons'].includes(phase);
  const text = !live.connected ? ['The game is not running', 'Start TerraFirmaGreg with the TFG Companion mod installed. This page connects by itself.']
    : !state.inWorld ? ['Join a world', 'The mod reads recipes, icons and structures from your running pack the first time you enter a world.']
      : busy ? ['Reading your pack', `Working on ${phase}: ${Math.round((state.export.progress || 0) * 100)} %. You can keep playing.`]
        : phase === 'failed' ? ['The export failed', 'Run /companion export in game to try again. The game log has the reason.']
          : ['Waiting for the recipe list', 'EMI is still loading. This takes about a minute after joining.'];
  main.replaceChildren(h('div', { className: 'page' }, h('div', { className: 'stack' }, h('h1', null, text[0]), h('p', { className: 'muted' }, text[1]))));
}

let liveShown = '', loading = false, lastPhase = null;
async function tryLoad(state) {
  if (loading) return;
  loading = true;
  try {
    if (await loadData()) { drawNav(); current = null; await route(); } else waiting(state);
  } catch (e) {
    console.error(e);
    main.replaceChildren(h('div', { className: 'page' }, h('div', { className: 'stack' }, h('h1', null, 'Could not load the exported data'), h('p', { className: 'muted' }, 'Reload the page. If that does not help, run /companion export in game.'))));
  } finally { loading = false; }
}

onLive(state => {
  const parts = !live.connected ? ['Game not running'] : state.inWorld ? [h('b', null, state.date), `${fmt(Math.round(state.temperature))} °C`, `${state.x}, ${state.y}, ${state.z}`] : ['In the menu'];
  const text = parts.map(p => p.textContent ?? p).join();
  if (text !== liveShown) { liveShown = text; liveText.replaceChildren(...parts.map(p => h('span', null, p))); }
  const phase = state.export?.phase;
  // Load on the first message, and again whenever a new export has just finished.
  if (db.ready ? phase === 'ready' && lastPhase && lastPhase !== 'ready' : phase !== lastPhase) tryLoad(state);
  else if (!db.ready && !loading) waiting(state);
  lastPhase = phase;
});
addEventListener('hashchange', route);
connect();
main.replaceChildren(h('div', { className: 'page' }, h('p', { className: 'muted' }, 'Loading recipes and icons')));
tryLoad(live.state);
