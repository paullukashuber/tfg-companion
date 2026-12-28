import { fluidKey, fmt, h, live, nameOf, onLive, post, slot, stackOf } from '../data.js';
import { duration, foodList, isRotten, harms, isUrgent, traitText, undated } from '../keep.js';

export const itemName = key => { const s = stackOf(key); return s >= 0 ? nameOf(s) : key.replace(fluidKey(''), ''); };
const isFluidKey = key => key.startsWith(fluidKey(''));
const count = (key, n) => `${fmt(n)}${isFluidKey(key) ? ' mB' : ''}`;
const ago = ms => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`; };
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;

export default function (root, args) {
  let query = '', view = args?.path === 'food' ? 'food' : 'all';
  const out = h('div');
  const places = () => {
    const s = live.state;
    return [{ name: 'On you', where: '', items: Object.entries(s.inventory || {}) },
      ...Object.entries(s.containers || {}).map(([key, c]) => ({ key, name: c.name, block: c.block, where: `${c.x}, ${c.y}, ${c.z}${c.dim === s.dim ? '' : ` in ${c.dim.split(':').pop().replace(/_/g, ' ')}`}, seen ${ago(c.seen)}`, items: [...Object.entries(c.items), ...Object.entries(c.fluids || {}).map(([id, n]) => [fluidKey(id), n])], far: c.dim === s.dim ? Math.hypot(c.x - s.x, c.y - s.y, c.z - s.z) : Infinity })).filter(p => p.items.length || p.block).sort((a, b) => a.far - b.far)];
  };
  /** Swaps the heading for a text field. Enter and leaving it save, Escape does not. */
  const rename = (p, button) => {
    const field = h('input', { type: 'text', className: 'naming', value: p.name, maxLength: 40, placeholder: p.block || p.name, 'aria-label': `Name for ${p.name} at ${p.where}, empty for the game's name` });
    let keys = false;
    field.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== 'Escape') return; keys = true; if (e.key === 'Escape') field.value = p.name; field.blur(); });
    field.addEventListener('blur', async () => {
      if (field.value.trim() !== p.name) await post('api/containers', { key: p.key, name: field.value });
      field.classList.remove('naming');
      draw();
      if (keys) [...out.querySelectorAll('[data-key]')].find(b => b.dataset.key === p.key)?.focus();
    }, { once: true });
    button.parentElement.replaceChildren(field);
    field.select();
  };
  /** One container as a grid of slots. The line below names the item under the pointer or focus. */
  const chest = p => {
    const solid = p.items.filter(([id]) => !isFluidKey(id)), total = solid.reduce((n, [, k]) => n + k, 0);
    const rest = [solid.length ? `${plural(solid.length, 'kind', 'kinds')}, ${plural(total, 'item', 'items')}` : '', ...p.items.filter(([id]) => isFluidKey(id)).map(([id, n]) => `${count(id, n)} ${itemName(id)}`)].filter(Boolean).join(', ') || 'Empty';
    const cap = h('p', { className: 'cap' }, rest);
    const say = text => () => { cap.textContent = text; };
    return h('section', { className: 'chest' }, h('div', { className: 'head' }, h('div', { className: 'row' }, h('h2', null, p.name), p.key ? h('button', { className: 'btn quiet', 'data-key': p.key, 'aria-label': `Rename ${p.name} at ${p.where}`, onclick: e => rename(p, e.currentTarget) }, 'Rename') : null), h('span', { className: 'muted' }, p.where)),
      h('div', { className: 'slots' }, p.items.sort((a, b) => b[1] - a[1]).map(([id, n]) => { const text = `${itemName(id)}, ${count(id, n)}`; return slot(stackOf(id), n, 32, { 'aria-label': `${text}. Show everywhere`, onclick: () => { query = input.value = itemName(id); draw(); input.focus(); }, onmouseenter: say(text), onfocus: say(text), onmouseleave: say(rest), onblur: say(rest) }); })), cap);
  };
  const drawFood = words => {
    const s = live.state, all = foodList(s), old = undated(s);
    const rows = all.filter(f => words.every(w => itemName(f.id).toLowerCase().includes(w) || f.id.includes(w)));
    out.replaceChildren(h('div', { className: 'stack' },
      h('p', { className: 'lead' }, 'What rots first is at the top. Days are days in the game, with the time to play that long behind them. They also pass while others play on your server.'),
      old ? h('p', { className: 'lead' }, `${plural(old, 'container was', 'containers were')} last opened with an older version. Open ${old === 1 ? 'it' : 'them'} once more to see how long the food in ${old === 1 ? 'it' : 'them'} keeps.`) : null,
      rows.length ? h('div', { className: 'rows food' }, rows.slice(0, 300).map(f => h('div', null,
        h('div', { className: 'item' }, slot(stackOf(f.id), f.n), h('span', null, h('b', null, itemName(f.id)), h('small', null, traitText(f.traits)), harms(f).length ? h('small', { className: 'bad' }, `Has ${harms(f).join(', ')}`) : null)),
        h('span', { className: 'muted' }, `${f.in ? `${f.in}, ` : ''}${f.place ? `${f.place.name} at ${f.place.x}, ${f.place.y}, ${f.place.z}${f.place.dim === s.dim ? '' : ` in ${f.place.dim.split(':').pop().replace(/_/g, ' ')}`}` : 'on you'}`),
        h('span', { className: 'num', 'data-rot': f.rot }))))
        : h('p', { className: 'empty' }, words.length ? 'No food you have seen matches.' : 'No food seen yet. Open your chests, vessels and barrels once in the game.')));
    clock(s);
  };
  const clock = s => {
    for (const el of out.querySelectorAll('[data-rot]')) {
      const f = { rot: +el.dataset.rot }, rotten = isRotten(f, s.tick), text = f.rot < 0 ? 'Keeps forever' : rotten ? 'Rotten' : duration(f.rot - s.tick);
      if (el.textContent !== text) el.textContent = text;
      el.className = `num${rotten || isUrgent(f, s.tick) ? ' bad' : ''}`;
    }
  };
  const draw = () => {
    // Something new in a chest must not take away the field someone is typing in.
    if (out.querySelector('.naming')) return;
    if (!live.state.inWorld) { out.replaceChildren(h('p', { className: 'empty' }, 'Join a world to see your items.')); return; }
    const words = query.toLowerCase().split(/\s+/).filter(Boolean), all = places();
    if (view === 'food') return drawFood(words);
    if (!words.length) { out.replaceChildren(h('div', { className: 'chests' }, all.map(chest)), all.length === 1 ? h('p', { className: 'empty' }, 'Open a chest or barrel once in the game, or look at a drum or tank, and its contents show up here.') : ''); return; }
    const found = new Map();
    for (const p of all) for (const [id, n] of p.items) if (words.every(w => itemName(id).toLowerCase().includes(w) || id.includes(w))) { const e = found.get(id) || { n: 0, at: [] }; e.n += n; e.at.push([p, n]); found.set(id, e); }
    out.replaceChildren(found.size ? h('div', { className: 'rows' }, [...found].sort((a, b) => b[1].n - a[1].n).slice(0, 200).map(([id, e]) => h('div', { style: { gridTemplateColumns: 'minmax(0, 1fr) auto' } },
      h('div', { className: 'item' }, slot(stackOf(id)), h('span', null, h('b', null, itemName(id)), e.at.map(([p, n]) => h('small', null, `${count(id, n)} ${p.where ? `in ${p.name} at ${p.where}` : 'on you'}`)))), h('b', { style: { fontSize: '1.3rem' } }, count(id, e.n)))))
      : h('p', { className: 'empty' }, 'Not in anything you have opened or looked at so far.'));
  };
  const input = h('input', { type: 'search', placeholder: 'Where did I put it?', 'aria-label': 'Search your items', oninput: e => { query = e.target.value; draw(); } });
  const tabs = [['all', 'Everything', '#/storage'], ['food', 'Food', '#/storage/food']].map(([id, name, href]) => h('a', { className: 'btn', href, 'data-id': id }, name));
  const mark = () => tabs.forEach(t => (t.dataset.id === view ? t.setAttribute('aria-current', 'true') : t.removeAttribute('aria-current')));
  mark();
  root.append(h('div', { className: 'page' }, h('div', { className: 'head' }, h('div', { className: 'row' }, h('h1', null, 'Storage'), h('div', { className: 'row', style: { gap: '6px' } }, tabs)), h('div', { style: { flex: '0 1 420px' } }, input)), out));
  let last = '';
  const off = onLive(s => { const key = JSON.stringify([s.inventory, s.containers, s.carriedFood, s.inWorld]); if (key !== last) { last = key; draw(); } else if (view === 'food') clock(s); });
  draw();
  return { destroy: off, update: next => { view = next.path === 'food' ? 'food' : 'all'; mark(); draw(); } };
}
