import { mix, most } from '../alloy.js';
import { db, fmt, h, heatColor, icon, live, nameOf, onLive, owned, stockKey, store } from '../data.js';

const metal = id => db.tfc.metals.find(m => m.id === id);

export default function (root) {
  const alloys = db.tfc.alloys.filter(a => metal(a.result)).map(a => ({ ...a, parts: [...a.parts].sort((x, y) => y.max - x.max) })).sort((a, b) => metal(a.result).name.localeCompare(metal(b.result).name));
  let chosen = alloys.find(a => a.result === store.get('alloy')) || alloys.find(a => a.result === 'tfc:bronze') || alloys[0], ingots = 8;
  const result = h('div', { className: 'stack' }), pick = h('div', { className: 'alloys' });

  /** Ingots of each part you have, null for what has none, such as redstone. */
  const stock = () => chosen.parts.map(p => { const i = metal(p.metal)?.icon; return i === undefined ? null : owned(stockKey(i)); });
  const plenty = own => {
    if (own.includes(null)) return 'What you have cannot be counted for this alloy, because not every part comes as an ingot.';
    const sum = most(chosen.parts, own)?.reduce((a, b) => a + b, 0);
    return sum ? `Your ingots are enough for up to ${fmt(sum)} ingots of ${metal(chosen.result).name}.` : `Your ingots are not enough for ${metal(chosen.result).name}.`;
  };

  function draw() {
    const own = stock(), known = live.state.inWorld;
    pick.replaceChildren(...alloys.map(a => h('button', { className: 'btn', 'aria-pressed': String(a === chosen), style: { gap: '8px' }, onclick: () => { chosen = a; store.set('alloy', a.result); draw(); } }, icon(metal(a.result).icon ?? -1), metal(a.result).name)));
    const counts = mix(chosen.parts, ingots, known && !own.includes(null) ? own : null), sum = counts?.reduce((a, b) => a + b, 0);
    result.replaceChildren(
      h('div', { className: 'stack', style: { gap: '22px' } }, chosen.parts.map((p, i) => h('div', { className: 'mixrow' }, h('div', null, h('b', null, metal(p.metal)?.name ?? p.metal), h('div', { className: 'muted' }, `${fmt(p.min * 100)} to ${fmt(p.max * 100)} % allowed`), known && own[i] !== null ? h('div', { className: counts && own[i] < counts[i] ? 'bad' : 'muted' }, `You have ${fmt(own[i])}`) : null),
        h('div', { className: 'pour', 'aria-hidden': 'true' }, counts ? Array.from({ length: Math.min(counts[i], 24) }, () => icon(metal(p.metal)?.icon ?? -1)) : null),
        counts ? h('div', { className: 'num' }, h('strong', null, `${counts[i]} ${counts[i] === 1 ? 'ingot' : 'ingots'}`), h('div', { className: 'muted' }, `${fmt(Math.round(counts[i] / sum * 1000) / 10)} %`)) : h('span')))),
      h('p', { className: counts ? 'muted' : 'bad' }, !counts ? 'No whole-ingot mix fits these ranges' : `Makes ${sum} ingots of ${metal(chosen.result).name}${sum !== ingots ? `. ${ingots} does not divide evenly, ${sum} is the next that does` : ''}. The same ratio works for any unit, for example small ore pieces of equal size.`),
      known ? h('p', null, plenty(own)) : '');
  }

  // The pack registers wax, chocolate and the like as metals too; leave out what is never forged and melts easily.
  const metals = db.tfc.metals.filter(m => m.id !== 'tfc:unknown' && (m.forge || m.melt > 1000)).sort((a, b) => a.melt - b.melt);
  const degrees = t => (t ? `${fmt(Math.round(t))} °C` : '');
  const fuels = [...db.tfc.fuels].sort((a, b) => b.temperature - a.temperature || b.ticks - a.ticks);
  let need = 0;
  const fuelBox = h('div');
  const drawFuels = () => {
    // Every wood type is its own fuel; group equal values.
    const groups = new Map();
    for (const f of fuels) if (f.temperature >= need) { const k = `${f.temperature}|${f.ticks}`; if (!groups.has(k)) groups.set(k, { ...f, items: [] }); groups.get(k).items.push(f.item); }
    fuelBox.replaceChildren(h('ul', { className: 'list' }, [...groups.values()].slice(0, 24).map(f => h('li', null, icon(f.item), h('span', { className: 'grow' }, nameOf(f.item), f.items.length > 1 ? h('span', { className: 'muted' }, ` and ${f.items.length - 1} more`) : null), h('span', { className: 'num' }, h('span', { className: 'swatch', style: { background: heatColor(f.temperature) } }), `${fmt(f.temperature)} °C `, h('span', { className: 'muted' }, `for ${Math.round(f.ticks / 20)} s`))))),
      groups.size ? '' : h('p', { className: 'empty' }, 'No single fuel gets this hot by itself. Use bellows or a blast furnace.'));
  };

  const TOP = 1600, left = v => `${Math.min(1, Math.max(0, v) / TOP) * 100}%`;
  /** Forging range in heat colours up to the melting point, with a notch where welding starts. */
  const heatBar = m => {
    const from = m.forge || 0, stops = [from, 480, 580, 730, 930, 1100, 1300, 1400, 1500].filter(v => v >= from && v <= m.melt), span = Math.max(1, Math.min(TOP, m.melt) - from);
    return h('div', { className: 'scale', role: 'img', 'aria-label': `Forge from ${degrees(m.forge)}, weld from ${degrees(m.weld)}, melts at ${degrees(m.melt)}` },
      m.forge ? h('span', { className: 'band', style: { left: left(from), width: `calc(${left(m.melt)} - ${left(from)})`, background: `linear-gradient(90deg, ${stops.map((v, i) => `${heatColor(v)} ${(v - from) / span * 100}% ${((stops[i + 1] ?? TOP * 2) - from) / span * 100}%`).join(', ')})` } }) : null,
      m.weld ? h('span', { className: 'notch', style: { left: left(m.weld) } }) : null);
  };
  root.append(h('div', { className: 'page' },
    h('section', { className: 'stack', style: { gap: '26px' } }, h('div', { className: 'head' }, h('h1', null, 'Alloys'), h('label', { className: 'inline' }, 'Ingots wanted', h('input', { type: 'number', min: 1, max: 999, value: ingots, oninput: e => { ingots = Math.max(1, Math.min(999, Math.floor(+e.target.value) || 1)); draw(); } }))), pick, result),
    h('div', { className: 'split' },
      h('section', { className: 'stack' }, h('h2', null, 'Working temperatures'), h('p', { className: 'lead' }, 'Each bar starts where you can forge the metal and ends where it melts. The gap in it is where welding starts.'),
        h('div', { className: 'rows heat' }, metals.map(m => h('div', null, h('span', { className: 'item', style: { gap: '10px' } }, icon(m.icon ?? -1), h('span', null, m.name)), h('div', { className: 'ranged' }, heatBar(m), h('small', null, [m.forge ? `forge ${degrees(m.forge)}` : 'cannot be forged', m.weld ? `weld ${degrees(m.weld)}` : '', `melts ${degrees(m.melt)}`].filter(Boolean).join(', '))))))),
      h('section', { className: 'stack' }, h('h2', null, 'Fuels'), h('label', { className: 'inline' }, 'Hot enough to melt', h('select', { onchange: e => { need = +e.target.value; drawFuels(); } }, h('option', { value: 0 }, 'anything'), metals.map(m => h('option', { value: m.melt }, m.name)))), fuelBox))));
  let last = '';
  const off = onLive(s => { const key = JSON.stringify([s.inWorld, stock()]); if (key !== last) { last = key; draw(); } });
  draw();
  drawFuels();
  return { destroy: off };
}
