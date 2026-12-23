import { db, fmt, getJson, h, icon, idOf, live, nameOf, needRow, onLive, owned, post, store, toast } from '../data.js';
import { NEVER, Viewer } from '../viewer.js';

const slug = s => encodeURIComponent(s.id);

export default function (root, args) {
  let entry = null, data = null, shape = null, layer = -1, only = false, focus = -1, query = '';
  const list = h('div', { className: 'scroll' });
  const tip = h('div', { className: 'tip', hidden: true });
  const stage = h('div', { className: 'stage' }, tip);
  const controls = h('div', { className: 'controls' }), side = h('div', { className: 'side right' });
  const search = h('input', { type: 'search', placeholder: 'Search structures', 'aria-label': 'Search structures', oninput: e => { query = e.target.value.toLowerCase(); drawList(); } });
  const plate = h('div', { className: 'nameplate' });
  // Only phones show this button; there the list would push the structure off the screen.
  const choose = h('button', { className: 'btn', 'aria-expanded': 'false', onclick: () => fold(!left.classList.contains('open')) }, 'Choose another structure');
  const left = h('div', { className: 'side left' }, choose, search, list);
  const fold = open => { left.classList.toggle('open', open); choose.setAttribute('aria-expanded', String(open)); };
  root.append(h('div', { className: 'build' }, left, h('div', { className: 'view' }, plate, stage, controls), side));

  const cellOf = i => shape.cells[shape.at[i * 4 + 3]];
  const describe = i => {
    if (i < 0) { tip.hidden = true; return; }
    const [, stack, option] = cellOf(i), options = option >= 0 ? shape.options[option] : [];
    const others = [...new Set(options.flatMap(o => o.items))].filter(s => idOf(s) !== idOf(stack));
    tip.replaceChildren(h('div', { className: 'item' }, icon(stack), h('span', null, nameOf(stack), others.length ? h('small', null, `${others.length} other blocks fit here. Click to list them.`) : null)));
    tip.hidden = false;
  };
  const viewer = new Viewer(stage, { onHover: describe, onClick: i => { focus = i < 0 ? -1 : cellOf(i)[2]; drawSide(); if (i >= 0) describe(i); } });

  function drawList() {
    const rows = db.structures.filter(s => (s.name + ' ' + (s.chapter || '')).toLowerCase().includes(query)).sort((a, b) => a.name.localeCompare(b.name));
    list.replaceChildren(...['Field guide', 'GregTech'].flatMap(source => {
      const own = rows.filter(r => r.source === source);
      return own.length ? [h('h3', null, source),
        ...own.map(s => h('a', { className: `pick${s === entry ? ' active' : ''}`, href: `#/structures/${slug(s)}` },
          icon(s.icon ?? -1), h('span', null, s.name, h('small', null, s.chapter && s.chapter !== s.name ? s.chapter : s.size.join(' × ')))))] : [];
    }), rows.length ? '' : h('p', { className: 'empty', style: { padding: '10px' } }, 'Nothing matches'));
  }

  const inLayer = i => layer < 0 || shape.at[i * 4 + 1] === layer;
  const draw = reframe => viewer.show(shape, {
    visible: i => layer < 0 || (only ? inLayer(i) : shape.at[i * 4 + 1] <= layer),
    dim: layer < 0 || only ? NEVER : i => shape.at[i * 4 + 1] < layer, reframe,
  });

  /** Shapes differ in size, or only in one block such as the coil. Name whichever it is. */
  function shapeName(s) {
    const counts = x => { const m = new Map(); for (let i = 3; i < x.at.length; i += 4) { const k = x.cells[x.at[i]][1]; m.set(k, (m.get(k) || 0) + 1); } return m; };
    const size = `${s.size.join(' × ')}, ${s.blocks} blocks`;
    if (!data.shapes.every(o => o.size.join() === s.size.join())) return size;
    const own = [...counts(s)].filter(([k]) => !data.shapes.every(o => counts(o).has(k))).sort((a, b) => b[1] - a[1])[0];
    return own ? nameOf(own[0]) : size;
  }

  function setLayer(value) { layer = value; draw(false); drawControls(); drawSide(); }

  function drawControls() {
    const height = shape.size[1];
    const slider = controls.querySelector('input[type=range]');
    const label = layer < 0 ? 'All layers' : `Layer ${layer + 1} of ${height}`;
    if (slider && +slider.max === height) { slider.value = layer + 1; slider.setAttribute('aria-valuetext', label); controls.querySelector('output').textContent = label; controls.querySelector('.only').hidden = layer < 0; return; }
    controls.replaceChildren(
      data.shapes.length > 1 ? h('select', { 'aria-label': 'Size', onchange: e => { shape = data.shapes[+e.target.value]; layer = -1; focus = -1; controls.replaceChildren(); drawControls(); drawSide(); draw(true); } },
        data.shapes.map((s, i) => h('option', { value: i, selected: s === shape }, shapeName(s)))) : '',
      h('output', { style: { minWidth: '92px' } }, label),
      h('input', { type: 'range', min: 0, max: height, value: layer + 1, 'aria-label': 'Layer', oninput: e => setLayer(+e.target.value - 1) }),
      h('label', { className: 'inline only', hidden: layer < 0 }, h('input', { type: 'checkbox', checked: only, onchange: e => { only = e.target.checked; draw(false); } }), 'Only this layer'));
  }

  /** Blocks needed, merged by item, for the current layer or the whole structure. */
  function materials(whole) {
    const counts = new Map();
    for (let i = 0; i < shape.at.length / 4; i++) if (whole || inLayer(i)) { const s = cellOf(i)[1]; if (s >= 0) counts.set(s, (counts.get(s) || 0) + 1); }
    return [...counts].sort((a, b) => b[1] - a[1]);
  }

  function drawSide() {
    if (!shape) return;
    const mats = materials(false), all = materials(true);
    const plan = all.map(([s, n]) => `${idOf(s)}*${n}`).join(',');
    const option = focus >= 0 ? shape.options[focus] : null;
    plate.replaceChildren(h('div', null, h('h1', null, data.name), h('p', { className: 'muted' }, `${shape.size.join(' × ')}, ${fmt(shape.blocks)} blocks`)),
      h('div', { className: 'row' },
        h('button', { className: 'btn primary', disabled: !live.state.inWorld, onclick: async () => { if (await post('api/show', { id: entry.id, shape: shape.shape })) toast('Right-click a block in game to place the outline'); } }, 'Show in world'),
        h('a', { className: 'btn', href: `#/crafting?t=${plan.split(',').map(encodeURIComponent).join(',')}&n=${encodeURIComponent(data.name)}` }, 'Plan crafting'),
        h('button', { className: 'btn', disabled: !live.state.inWorld, onclick: async () => { if (await post('api/goals', { add: { name: data.name, plan, items: all.map(([s, n]) => ({ ids: [idOf(s)], name: nameOf(s), count: n })) } })) toast('Pinned to your goals'); } }, 'Pin as goal'),
        h('button', { className: 'btn quiet', onclick: () => { viewer.frame(shape); viewer.render(); } }, 'Reset view')));
    side.replaceChildren(h('div', { className: 'stack', style: { gap: '28px' } },
      layer >= 0 ? h('div', { className: 'stack' }, h('h2', null, `Layer ${layer + 1} from above`), planGrid()) : null,
      option ? h('div', { className: 'stack' }, h('div', { className: 'head' }, h('h2', null, 'Fits in this position'), h('button', { className: 'linklike', onclick: () => { focus = -1; drawSide(); } }, 'Close')),
        option.map(o => h('div', null, o.min || o.max ? h('p', { className: 'good' }, [o.min ? `at least ${o.min}` : '', o.max ? `at most ${o.max}` : ''].filter(Boolean).join(', ')) : null,
          h('ul', { className: 'list' }, o.items.slice(0, 30).map(s => h('li', null, icon(s, 24), h('span', { className: 'grow' }, nameOf(s)))), o.items.length > 30 ? h('li', { className: 'muted' }, `and ${o.items.length - 30} more`) : null)))) : null,
      h('div', { className: 'stack' }, h('h2', null, layer >= 0 ? 'Blocks in this layer' : 'Blocks needed'),
        h('ul', { className: 'list', style: { gap: '14px' } }, mats.map(([s, n]) => needRow(s, nameOf(s), owned(idOf(s)), n)))),
      h('p', { className: 'muted' }, 'Click a block to see what else GregTech accepts there. Hatches and buses can usually replace a casing. Let hatches, rotors and the controller face the way they do here.')));
  }

  function planGrid() {
    const [w, , d] = shape.size, cells = Array.from({ length: w * d }, () => h('span'));
    const size = Math.max(14, Math.min(32, Math.floor(300 / w) - 1));
    for (let i = 0; i < shape.at.length / 4; i++) if (inLayer(i)) {
      const at = cells[shape.at[i * 4 + 2] * w + shape.at[i * 4]], s = cellOf(i)[1];
      at.append(icon(s, size));
      at.title = nameOf(s);
      if (shape.controller && [0, 1, 2].every(k => shape.controller[k] === shape.at[i * 4 + k])) at.className = 'ctl';
    }
    return h('div', { className: 'plan', role: 'img', 'aria-label': 'Top view of the layer', style: { gridTemplateColumns: `repeat(${w}, ${size}px)` } }, cells);
  }

  async function open({ path }) {
    const id = path || store.get('structure', 'gtceu:electric_blast_furnace');
    const next = db.structures.find(s => s.id === id) || db.structures[0];
    if (!next || next === entry) return;
    entry = next;
    fold(false);
    store.set('structure', entry.id);
    drawList();
    list.querySelector('.active')?.scrollIntoView({ block: 'nearest' });
    try {
      const loaded = await getJson(entry.file);
      if (next !== entry) return;
      data = loaded; shape = data.shapes[0]; layer = -1; focus = -1; tip.hidden = true;
      controls.replaceChildren();
      drawControls(); drawSide(); await draw(true);
    } catch (e) { console.error(e); side.replaceChildren(h('p', { className: 'bad' }, 'This structure could not be loaded')); }
  }

  let last = '';
  const off = onLive(state => { const key = JSON.stringify([state.inventory, state.containers, state.inWorld]); if (key !== last) { last = key; drawSide(); } });
  drawList();
  open(args);
  return { destroy: () => { off(); viewer.dispose(); }, update: open };
}
