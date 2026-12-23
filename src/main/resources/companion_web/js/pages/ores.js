import { db, fmt, h, icon, live, nameOf, onLive, scale, slot, store } from '../data.js';
import { byOre, givesOf, heightText, readVeins } from '../veins.js';

let cache, cacheFor;
export const allVeins = () => { if (cacheFor !== db.tfc) { cacheFor = db.tfc; cache = readVeins(db.tfc.veins, nameOf); } return cache; };
const signName = s => nameOf(s).replace(/ Surface Rock$/, ' rocks').replace(/ Surface Bud$/, ' buds');
const list = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`);

export default function (root, args) {
  const veins = allVeins();
  if (!veins.length) { root.append(h('div', { className: 'page' }, h('h1', null, 'Ores'), h('p', { className: 'empty' }, 'No ore veins were found in your pack. Run /companion export in the game to read it again.'))); return; }

  const worlds = [...new Set(veins.map(v => v.world))];
  let ore = '', query = '', world = store.get('oreWorld', 'Overworld'), rock = '', here = false, view = store.get('oreView', 'ores');
  if (!worlds.includes(world)) world = worlds[0];
  const title = h('div', { className: 'stack' }), tools = h('div', { className: 'row' }), out = h('div');
  root.append(h('div', { className: 'page', style: { gap: '28px' } }, title, tools, out));

  const search = h('input', { type: 'search', placeholder: 'Search ore, vein or rock', 'aria-label': 'Search ores', oninput: e => { query = e.target.value; draw(); } });
  const worldPick = h('select', { 'aria-label': 'World', onchange: e => { world = e.target.value; store.set('oreWorld', world); rock = ''; drawTools(); draw(); } });
  const rockPick = h('select', { 'aria-label': 'Rock you are in', onchange: e => { rock = e.target.value; draw(); } });
  const height = h('label', { className: 'inline' }, h('input', { type: 'checkbox', onchange: e => { here = e.target.checked; draw(); } }), 'Only at my height');
  const views = h('div', { className: 'row', role: 'group', 'aria-label': 'View' });
  const grow = h('div', { className: 'grow', style: { minWidth: '220px' } }, search);

  function drawTools() {
    worldPick.replaceChildren(...worlds.map(w => h('option', { value: w, selected: w === world }, w)));
    const rocks = [...new Set(veins.filter(v => v.world === world).flatMap(v => v.rockNames))].sort();
    rockPick.replaceChildren(h('option', { value: '' }, 'Any rock'), ...rocks.map(r => h('option', { value: r, selected: r === rock }, r)));
    views.replaceChildren(...[['ores', 'By ore'], ['veins', 'By vein']].map(([k, text]) => h('button', { className: 'btn', 'data-view': k, 'aria-pressed': String(view === k), onclick: () => { view = k; store.set('oreView', k); drawTools(); draw(); views.querySelector(`[data-view=${k}]`).focus(); } }, text)));
    tools.replaceChildren(...(ore ? [worldPick, rockPick, height] : [views, grow, worldPick, rockPick, height]));
  }

  const y = () => live.state.y;
  const passes = v => v.world === world && (!rock || v.rockNames.includes(rock)) && (!here || v.surface || y() === undefined || (y() >= v.minY && y() <= v.maxY));
  const places = ({ ground, below, caves }) => [ground ? `on the ground${below === null ? '' : ` where it is lower than ${below}`}` : '', caves ? 'in caves near the vein' : ''].filter(Boolean).join(', and ');
  const signNames = v => list(v.signs.map(s => signName(s).toLowerCase()));
  const signs = v => { const at = places(v.signsAt); return at ? h('div', null, h('div', { className: 'chips' }, v.signs.map(s => h('span', null, icon(s, 24), signName(s)))), h('small', { className: 'muted' }, at[0].toUpperCase() + at.slice(1))) : h('span', { className: 'muted' }, 'none'); };
  const spot = v => `${v.name.toLowerCase()}, ${heightText(v)}, in ${v.rockNames.length > 6 ? `any of ${v.rockNames.length} rock types` : list(v.rockNames).toLowerCase()}${v.biome ? `, only in ${v.biome} biomes` : ''}${v.lava ? ', only near lava at the bottom of the world' : ''}.${places(v.signsAt) ? ` Look for ${signNames(v)} ${places(v.signsAt)}.` : ''}`;
  const oreLink = m => h('a', { href: `#/ores/${encodeURIComponent(m.name)}` }, m.name);

  function table(rows, shareOf) {
    const fixed = rows.filter(v => !v.surface), low = Math.min(...fixed.map(v => v.minY)), high = Math.max(...fixed.map(v => v.maxY));
    return h('div', { className: 'rows ores' }, h('div', { className: 'cols' }, ['Vein', 'Contains', fixed.length ? `Height, ${low} to ${high}${y() === undefined ? '' : `, you at ${y()}`}` : 'Depth', 'In this rock', 'Signs to look for'].map(x => h('span', null, x))),
      rows.map(v => h('div', null,
        h('div', { className: 'item' }, slot(v.minerals[0].stack), h('span', null, h('b', null, v.name), h('small', null, `one per ${fmt(v.rarity)} chunks`), v.biome ? h('small', null, `only ${v.biome} biomes`) : null, v.lava ? h('small', null, 'only near lava') : null)),
        h('div', { className: 'chips' }, v.minerals.slice(0, 5).map(m => h('span', null, icon(m.stack, 24), shareOf === m.name ? h('b', null, m.name) : oreLink(m), h('span', { className: 'muted' }, `${fmt(Math.round(m.share * 100))} %`)))),
        v.surface ? h('div', { className: 'muted' }, heightText(v)[0].toUpperCase() + heightText(v).slice(1)) : h('div', { className: 'ranged' }, scale({ min: low, max: high, from: v.minY, to: v.maxY, at: y(), ok: y() >= v.minY && y() <= v.maxY, label: `Height ${v.minY} to ${v.maxY}` }), h('small', { 'data-label': 'Height' }, `${v.minY} to ${v.maxY}`)),
        h('div', { className: 'muted', 'data-label': 'In' }, v.rockNames.length > 4 ? h('details', null, h('summary', null, `${v.rockNames.length} rock types`), v.rockNames.join(', ')) : v.rockNames.join(', ')),
        h('div', { 'data-label': 'Signs:' }, signs(v)))));
  }

  /** One ore: the best place in a sentence, then every vein that holds it. */
  function drawOre() {
    const everywhere = byOre(veins).get(ore), found = byOre(veins.filter(passes)).get(ore);
    const elsewhere = [...new Set((everywhere?.veins || []).map(x => x.vein.world))].filter(w => w !== world);
    title.replaceChildren(h('a', { href: '#/ores' }, 'All ores'), h('div', { className: 'item' }, slot(everywhere?.stack ?? -1, undefined, 64), h('div', null, h('h1', null, ore), givesOf(ore) ? h('p', { className: 'muted' }, `Gives ${givesOf(ore)}`) : null)));
    const best = found?.veins[0], easy = best && !best.vein.signsAt.ground && found.veins.find(x => x.vein.signsAt.ground);
    out.replaceChildren(h('div', { className: 'stack', style: { gap: '32px' } },
      best ? h('div', { className: 'stack' }, h('p', { className: 'lead', style: { color: 'inherit', fontSize: '1.15rem' } }, `Most of it: ${spot(best.vein)}`),
        easy ? h('p', { className: 'lead', style: { color: 'inherit', fontSize: '1.15rem' } }, `Easier to spot from above: ${spot(easy.vein)}`) : null) : h('p', { className: 'empty' }, everywhere ? `No vein in the ${world} with ${ore} fits${rock || here ? ' these filters' : ''}.` : 'No vein in this pack holds that ore.'),
      best ? table(found.veins.map(x => x.vein), ore) : null,
      elsewhere.length ? h('div', { className: 'row' }, h('span', { className: 'muted' }, 'Also found in'), elsewhere.map(w => h('button', { className: 'btn', onclick: () => { world = w; store.set('oreWorld', w); rock = ''; drawTools(); draw(); } }, w))) : null));
  }

  function draw() {
    if (ore) return drawOre();
    title.replaceChildren(h('h1', null, 'Ores'), h('p', { className: 'lead' }, 'Where each ore can be found: rock, height and the small rocks that give it away. It is read from your installed pack, so it works on servers too, and never shows where a vein is in your world.'));
    const words = query.toLowerCase().split(/\s+/).filter(Boolean), rows = veins.filter(passes);
    const fits = text => words.every(w => text.toLowerCase().includes(w));
    if (view === 'veins') {
      const hits = rows.filter(v => fits([v.name, ...v.minerals.map(m => m.name), ...v.rockNames].join(' '))).sort((a, b) => a.name.localeCompare(b.name));
      out.replaceChildren(hits.length ? table(hits) : h('p', { className: 'empty' }, 'No vein matches. Try another world or clear the filters.'));
      return;
    }
    const ores = [...byOre(rows).values()].filter(o => fits([o.name, givesOf(o.name), ...o.veins.flatMap(x => [x.vein.name, ...x.vein.rockNames])].join(' ')));
    // A search for "iron" should show iron ores before everything that shares a vein or rock with that word.
    const named = o => fits(`${o.name} ${givesOf(o.name)}`);
    ores.sort((a, b) => named(b) - named(a));
    out.replaceChildren(ores.length ? h('div', { className: 'oregrid' }, ores.map(o => h('a', { href: `#/ores/${encodeURIComponent(o.name)}` }, icon(o.stack), h('span', null, o.name, h('small', null, `${givesOf(o.name) ? `for ${givesOf(o.name)}, ` : ''}${o.veins.length} ${o.veins.length === 1 ? 'vein' : 'veins'}`))))) : h('p', { className: 'empty' }, 'No ore matches. Try another world or clear the filters.'));
  }

  function update({ path }) {
    ore = path || '';
    if (ore && !veins.some(v => v.world === world && v.minerals.some(m => m.name === ore))) world = veins.find(v => v.minerals.some(m => m.name === ore))?.world ?? world;
    root.scrollTop = 0;
    drawTools();
    draw();
  }
  let lastY = y();
  const off = onLive(s => { if (s.y !== lastY) { lastY = s.y; if (here || ore || view === 'veins') draw(); } });
  update(args);
  return { destroy: off, update };
}
