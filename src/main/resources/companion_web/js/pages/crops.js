import { db, fmt, h, live, onLive, scale, slot } from '../data.js';

/** Compares a crop with a place: nothing if it grows, or what is wrong. */
export function verdict(crop, temperature, hydration) {
  const problems = [];
  if (temperature < crop.minTemp) problems.push(`${fmt(Math.round(crop.minTemp - temperature))} °C too cold`);
  if (temperature > crop.maxTemp) problems.push(`${fmt(Math.round(temperature - crop.maxTemp))} °C too hot`);
  if (hydration < crop.minHydration) problems.push(`needs ${fmt(crop.minHydration - hydration)} % more water`);
  if (hydration > crop.maxHydration) problems.push(`${fmt(hydration - crop.maxHydration)} % too wet`);
  return problems;
}
const range = (a, b, unit) => (a <= -100 && b >= 100 ? 'any' : `${fmt(a)} to ${fmt(b)} ${unit}`);

export default function (root) {
  const place = h('p', { className: 'lead' }), out = h('div', { className: 'stack', style: { gap: '40px' } });
  let query = '';
  const draw = () => {
    const s = live.state, t = s.inWorld ? s.temperature : undefined, w = s.inWorld ? s.hydration : undefined;
    place.textContent = s.inWorld ? `The upright line is where you stand: ${fmt(Math.round(t * 10) / 10)} °C now (${fmt(Math.round(s.avgTemperature * 10) / 10)} °C on average), soil hydration ${w} %, rainfall ${fmt(Math.round(s.rainfall))} mm.` : 'Join a world to compare these with the place you are standing.';
    const all = db.tfc.crops.filter(c => c.name.toLowerCase().includes(query)).map(c => ({ c, p: s.inWorld ? verdict(c, t, w) : [] })).sort((a, b) => a.p.length - b.p.length || a.c.name.localeCompare(b.c.name));
    const table = (title, rows) => (rows.length ? h('section', { className: 'stack' }, title ? h('h2', null, title) : null, h('div', { className: 'rows crops' }, h('div', { className: 'cols' }, ['Crop', 'Temperature, −20 to 45 °C', 'Hydration, 0 to 100 %', 'Uses'].map(x => h('span', null, x))),
      rows.map(({ c, p }) => h('div', null, h('div', { className: 'item' }, slot(c.icon), h('span', null, c.name, p.length ? h('small', { className: 'bad' }, p.join(', ')) : null)),
        h('div', { className: 'ranged' }, scale({ min: -20, max: 45, from: c.minTemp, to: c.maxTemp, at: t, ok: t >= c.minTemp && t <= c.maxTemp, label: `Temperature ${range(c.minTemp, c.maxTemp, '°C')}` }), h('small', { 'data-label': 'Temperature' }, range(c.minTemp, c.maxTemp, '°C'))),
        h('div', { className: 'ranged' }, scale({ min: 0, max: 100, from: c.minHydration, to: c.maxHydration, at: w, ok: w >= c.minHydration && w <= c.maxHydration, label: `Hydration ${c.minHydration} to ${c.maxHydration} %` }), h('small', { 'data-label': 'Hydration' }, `${c.minHydration} to ${c.maxHydration} %`)),
        h('span', { className: 'muted', 'data-label': 'Uses' }, c.nutrient))))) : null);
    out.replaceChildren(...(s.inWorld ? [table('Grows here now', all.filter(x => !x.p.length)), table('Does not grow here now', all.filter(x => x.p.length))] : [table('', all)]).filter(Boolean), all.length ? '' : h('p', { className: 'empty' }, 'No crop has that name.'));
  };
  root.append(h('div', { className: 'page' }, h('div', { className: 'stack' }, h('div', { className: 'head' }, h('h1', null, 'Crops'), h('div', { style: { flex: '0 1 320px' } }, h('input', { type: 'search', placeholder: 'Search crops', 'aria-label': 'Search crops', oninput: e => { query = e.target.value.toLowerCase(); draw(); } }))), place), out));
  let last = '';
  const off = onLive(s => { const key = [s.inWorld, Math.round(s.temperature), s.hydration].join(); if (key !== last) { last = key; draw(); } });
  draw();
  return { destroy: off };
}
