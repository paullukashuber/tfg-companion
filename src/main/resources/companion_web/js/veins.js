// Ore veins by ore: which veins hold it, best first. Pure logic, no DOM.

const WORLDS = [['earth', 'Overworld'], ['nether', 'Beneath'], ['moon', 'Moon'], ['mars', 'Mars'], ['venus', 'Venus'], ['mercury', 'Mercury'], ['glacio', 'Glacio'], ['europa', 'Europa']];
export const worldOf = id => WORLDS.find(([k]) => id.includes(`:${k}/`) || id.includes(`/${k}/`))?.[1] || (id.startsWith('beneath:') ? 'Beneath' : 'Overworld');
/** What people look for when the ore has another name. */
const GIVES = { iron: 'Hematite Limonite Magnetite Goethite Pyrite', copper: 'Malachite Tetrahedrite Chalcopyrite Bornite Chalcocite', tin: 'Cassiterite,Cassiterite Sand', zinc: 'Sphalerite', nickel: 'Garnierite Pentlandite', lead: 'Galena',
  aluminium: 'Bauxite', chromium: 'Chromite', manganese: 'Pyrolusite', tungsten: 'Scheelite Tungstate', titanium: 'Ilmenite', lithium: 'Lepidolite Spodumene', antimony: 'Stibnite', cobalt: 'Cobaltite', uranium: 'Uraninite Pitchblende', thorium: 'Thorianite',
  molybdenum: 'Molybdenite Powellite Wulfenite', tantalum: 'Tantalite', platinum: 'Cooperite', arsenic: 'Realgar', mercury: 'Cinnabar', magnesium: 'Magnesite', salt: 'Halite', coal: 'Lignite,Bituminous Coal,Anthracite' };
const givenBy = new Map(Object.entries(GIVES).flatMap(([metal, ores]) => ores.split(ores.includes(',') ? ',' : ' ').map(o => [o, metal])));
export const givesOf = ore => givenBy.get(ore) || '';

const pretty = s => { const t = s.split(':').pop().split('/').pop().replace(/_/g, ' '); return t[0].toUpperCase() + t.slice(1); };
const plainRock = name => name.replace(/^Raw /, '');

/** The mineral behind an ore block. Names carry the rock, a grade, a sand colour, or are the raw block in the middle of a vein. */
export function mineral(name, rocks = []) {
  let n = name.replace(/^Block of Raw /, '').replace(/^(Poor|Normal|Rich) /, '');
  for (const r of rocks) for (const w of [r, plainRock(r)]) if (n.startsWith(w + ' ')) n = n.slice(w.length + 1);
  // Two-word rocks appear shortened in ore names, for example "Mars Stone".
  for (const r of rocks) { const w = plainRock(r).split(' ').pop(); if (n.startsWith(w + ' ') && !/^(Red|Blue|Green|Yellow) /.test(n)) n = n.slice(w.length + 1); }
  if (/ (Sand|Earth)( Ore)?$/.test(n)) n = n.replace(/^(Pink|Black|White|Brown|Red|Green|Yellow) /, '');
  return n.replace(/^Raw /, '').replace(/ Ore$/, '');
}

/**
 * TerraFirmaGreg switches the veins of TFC and its add-ons off and brings its own. The old definitions are still in the
 * files, so they must not be shown as something to look for.
 */
export function generating(veins) {
  const own = veins.filter(v => /^tfg:.*\bvein\//.test(v.id));
  return (own.length ? own : veins).filter(v => v.ores.length);
}

/** Roughly how many blocks a vein fills. Blobs fill a fixed part of the cube or square around them; the rest is cut off at the height limits. The parts are averages measured with TFC's own shapes. */
const BLOB = .28, DISC = .85, REACH = .52;
export function volume(v) {
  const range = v.maxY - v.minY + 1;
  if (v.radius) return Math.PI * v.radius ** 2 * Math.min(2 * v.height, range);
  if (v.height) return DISC * v.size ** 2 * Math.min(2 * v.height + 1, range);
  return v.size ? BLOB * v.size ** 3 * Math.min(1, range / (2 * REACH * v.size)) : 1;
}

/** Where a vein sits, in words. Some count from the ground down, the others are plain heights. */
export function heightText(v) {
  if (!v.surface) return `height ${v.minY} to ${v.maxY}`;
  const top = Math.max(0, -v.maxY);
  return top ? `${top} to ${-v.minY} blocks below the ground` : `up to ${-v.minY} blocks below the ground`;
}

/**
 * Where a vein's small rocks can lie. On the ground they only appear where it is less than signDepth above the ore, so
 * the highest ground that can have them is maxY + signDepth. Below sea level that means never on land, and the Beneath
 * has a roof instead of a ground.
 */
export function signPlaces(v, world) {
  if (!v.indicators?.length) return { ground: false, below: null, caves: false };
  const limit = v.maxY + (v.signDepth || 0);
  const ground = world !== 'Beneath' && !!v.signDepth && (v.surface ? -v.maxY < v.signDepth : world !== 'Overworld' || limit > SEA);
  // Veins that follow the ground put their cave signs at a fixed height, so those say nothing about where the vein is.
  return { ground, below: ground && !v.surface && limit < 200 ? limit : null, caves: !!v.caveSigns && !v.surface };
}
const SEA = 63;

/** Veins ready to show. nameOf turns a stack index into its name. */
export function readVeins(veins, nameOf) {
  return generating(veins).map(v => {
    const rocks = v.rocks.map(nameOf), ores = new Map();
    for (const [stack, share] of v.ores) {
      const block = /^Block of/.test(nameOf(stack)), name = mineral(nameOf(stack), rocks), e = ores.get(name);
      if (!e) ores.set(name, { name, stack, share, block });
      else { e.share += share; if (e.block && !block) { e.stack = stack; e.block = false; } }
    }
    return { ...v, world: worldOf(v.id), name: pretty(v.id.replace(/\/(moon|mars|venus|beneath)_/, '/')), rockNames: [...new Set(rocks.map(plainRock))], biome: v.biomes ? pretty(v.biomes).toLowerCase().replace(/^is /, '') : null,
      signs: v.indicators || [], signsAt: signPlaces(v, worldOf(v.id)), blocks: volume(v), minerals: [...ores.values()].sort((a, b) => b.share - a.share) };
  });
}

/** Ore name -> { name, stack, veins: [{ vein, share }] } for one world. The vein that puts most of it into the world comes first. */
export function byOre(veins) {
  const ores = new Map();
  for (const vein of veins) for (const m of vein.minerals) {
    const e = ores.get(m.name) || { name: m.name, stack: m.stack, block: m.block, veins: [] };
    if (e.block && !m.block) { e.stack = m.stack; e.block = false; }
    e.veins.push({ vein, share: m.share });
    ores.set(m.name, e);
  }
  const worth = ({ vein, share }) => share * vein.density * vein.blocks / vein.rarity;
  for (const e of ores.values()) e.veins.sort((a, b) => worth(b) - worth(a));
  return new Map([...ores].sort((a, b) => a[0].localeCompare(b[0])));
}

let all = [], allFor = null;
/** Every ore of the pack, worked out once per export. */
export function allOres(tfc, stacks) {
  if (allFor !== tfc) { allFor = tfc; all = tfc ? [...byOre(readVeins(tfc.veins, s => stacks[s]?.[1] ?? '')).values()] : []; }
  return all;
}

const FORMS = /^((small|tiny) pile of |(poor|normal|rich|raw|crushed|purified|refined|liquid|molten|cast|wrought) )+|( (double )?ingot| dust| gem| nugget| ore)$/g;
/** Pieces of one ore. Tin can come from cassiterite, but raw tin cannot. */
const PIECE = /^((poor|normal|rich|raw|crushed|purified|refined) )| ore$/;
/** The ores that give a raw material, by its exact name: a wrong ore is worse than none, so "Tin Alloy Ingot" has none. */
export function oresGiving(ores, itemName) {
  const item = itemName.toLowerCase(), material = item.replace(FORMS, ''), piece = PIECE.test(item), same = o => o.name.toLowerCase() === material;
  return material ? ores.filter(o => same(o) || !piece && givesOf(o.name) === material).sort((a, b) => same(b) - same(a) || b.veins.length - a.veins.length) : [];
}

/** Ores for a search, by the start of a word: "tin" means tin and cassiterite, not platinum. The ore itself comes first. */
export function findOres(ores, words) {
  const starts = (text, w) => text.toLowerCase().split(' ').some(x => x.startsWith(w));
  const rank = o => (words.every(w => starts(o.name, w)) ? 0 : words.every(w => starts(givesOf(o.name), w)) ? 1 : 2);
  return words.length ? ores.filter(o => rank(o) < 2).sort((a, b) => rank(a) - rank(b) || b.veins.length - a.veins.length) : [];
}
