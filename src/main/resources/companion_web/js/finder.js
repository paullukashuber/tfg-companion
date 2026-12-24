// "What can I make now?": every recipe against what the player has. Pure logic, no DOM.
import { isLookup, tierOf } from './planner.js';

// The same crafting grid done by a machine, and moving things in and out of containers.
const COPIES = /^(create:(automatic_shaped|spout_filling|draining)|greate:automatic_packing|tfc:heating)$/;
// Hundreds of looks for the same block. Kept, but listed apart from things that do something.
const DECOR = /^(minecraft:stonecutting|tfc:chisel|framedblocks:|rnr:|gtceu:chem_dyes)/;
const COSMETIC = /(^|[:/_])(stairs|slab|wall|facade|carpet|banner|framed|chiseled|polished|smooth|cracked|mossy|candle|bed|dyed|white|orange|magenta|light_blue|yellow|lime|pink|gray|light_gray|cyan|purple|blue|brown|green|red|black)($|[/_])/;
// Parts of a machine or a block in the world. The live data covers only inventories, so these are named, not checked.
const FOUND = 60;
const SETTING = 'gtceu:programmed_circuit';
const STATION = /anvil|handstone|framing_saw|gas_burner|workbench/;
const WATER = /:(water|river_water|spring_water)$/;

export const isDecor = (category, id) => DECOR.test(category) || COSMETIC.test(id);

/**
 * db as for the planner; stacks may carry a 4th element 1 for a version an id cannot tell apart, such as a filled mold.
 * options: { tier, own(key) }, where the key is the id, with "fluid|" in front for fluids.
 * Returns [{ stack, recipe, batches, made, missing: null | { ref, amount, effort }, unseen: [ref] }], one per item, best recipe first.
 * `missing` is the only ingredient that is lacking. Items that lack two or more are left out.
 */
export function findMakeable(db, planner, { tier = 0, own }) {
  const { stacks, lists, recipes, categories } = db;
  const stock = new Map(), keyOf = s => (stacks[s][2] === 1 ? 'fluid|' : '') + stacks[s][0];
  const ownId = id => { let n = stock.get(id); if (n === undefined) stock.set(id, n = own(id)); return n; };
  /** The ids that satisfy an ingredient and are there. A special version never counts when it is asked for by itself. */
  const cache = new Map();
  const options = ref => {
    let ids = cache.get(ref);
    if (!ids) cache.set(ref, ids = ref >= 0 ? (stacks[ref][3] || !ownId(keyOf(ref)) ? [] : [keyOf(ref)]) : [...new Set(lists[-2 - ref][1].map(keyOf))].filter(id => ownId(id) > 0));
    return ids;
  };
  const first = ref => stacks[ref >= 0 ? ref : lists[-2 - ref][1][0]];
  const fluid = ref => first(ref)[2] === 1;

  /** Whether `times` batches fit into the stock. Pickiest ingredient first, so a tag does not eat what another one needs. */
  const lacking = (needs, times) => {
    const left = new Map();
    for (const { ref, amount, kept } of needs) {
      let want = Math.ceil(amount * (kept ? 1 : times) - 1e-9);
      for (const id of options(ref)) {
        const there = left.get(id) ?? ownId(id), taken = Math.min(there, want);
        left.set(id, there - taken);
        if (!(want -= taken)) break;
      }
      if (want > 0) return { ref, amount: want };
    }
    return null;
  };

  // What the missing thing would cost to get, for the order only. A tool, or something found in the world, is some work
  // but possible at every stage.
  const effort = planner.efforts(tier, false);
  const found = s => !planner.producers(s).some(r => !isLookup(categories[recipes[r][0]].id));
  const reach = ({ ref, amount }) => (planner.isTool(ref) ? FOUND : Math.min(...planner.members(ref).map(s => (found(s) ? Math.min(effort[s], stacks[s][2] === 1 ? FOUND / 144 : FOUND) : effort[s]))) * amount);
  const best = new Map();
  const usable = categories.map(c => !isLookup(c.id) && !COPIES.test(c.id));
  for (let r = 0; r < recipes.length; r++) {
    const [cat, id, inputs, outputs, catalysts, extra] = recipes[r];
    if (!usable[cat] || !inputs.length || !outputs.length || /recycl|repair/.test(id)) continue;
    if (extra?.volt && (tier === 0 || tierOf(extra.volt) > tier)) continue;
    const target = outputs[0];
    if (stacks[target][2] !== 0 || stacks[target][0] === 'ae2:facade') continue;

    // Cheap look first: most recipes lack several things.
    let gone = 0, needs = [], owns = false;
    const unseen = [];
    const add = (ref, amount, kept) => {
      const name = first(ref)[0];
      if (name === SETTING) return;
      if (kept && STATION.test(name)) { unseen.push(ref); return; }
      if (fluid(ref) && WATER.test(name)) { unseen.push(ref); return; }
      if (options(ref).length) { if (!kept) owns = true; needs.push({ ref, amount, kept }); return; }
      gone++;
      needs.push({ ref, amount, kept });
    };
    for (let i = 0; i < inputs.length && gone < 2; i += 3) add(inputs[i], inputs[i + 1] * (inputs[i + 2] || 1), inputs[i + 2] === 0 || planner.isTool(inputs[i]));
    for (let i = 0; i < catalysts.length && gone < 2; i++) add(catalysts[i], 1, true);
    if (gone > 1 || !owns) continue;

    needs.sort((a, b) => options(a.ref).length - options(b.ref).length);
    let missing = null, batches = 0;
    if (gone) {
      missing = needs.shift(); // no option at all sorts first
      if (lacking(needs, 1)) continue;
      missing = { ref: missing.ref, amount: missing.amount };
    } else if ((missing = lacking(needs, 1))) {
      const rest = needs.filter(n => n.ref !== missing.ref);
      if (lacking(rest, 1)) continue;
    } else {
      let low = 1, high = 2;
      while (high <= 4096 && !lacking(needs, high)) { low = high; high *= 2; }
      while (high - low > 1) { const mid = (low + high) >> 1; if (lacking(needs, mid)) high = mid; else low = mid; }
      // Only tools: nothing is used up, so there is no limit worth a number.
      batches = low;
    }
    if (missing) missing.effort = reach(missing);
    // Turning something into itself, for example dyeing.
    if (needs.some(n => !n.kept && options(n.ref).length === 1 && options(n.ref)[0] === stacks[target][0])) continue;

    const key = stacks[target][0], old = best.get(key), cost = planner.batchCost(r, tier);
    const better = !old || (!missing && old.missing) || (!missing === !old.missing && (missing ? missing.effort + cost < old.missing.effort + old.cost : cost < old.cost - 1e-9 || (Math.abs(cost - old.cost) < 1e-9 && batches > old.batches)));
    if (better) best.set(key, { stack: target, recipe: r, batches, made: Math.floor(batches * planner.output(r, target) + 1e-9), missing, unseen, cost });
  }
  return [...best.values()];
}

/** Most useful first; what lacks something also has to be close. */
export const byWorth = use => (a, b) => use(b) / (10 + (b.missing?.effort ?? 0)) - use(a) / (10 + (a.missing?.effort ?? 0)) || a.stack - b.stack;

/** How many recipes ask for an item, by id. A rough measure of how useful it is to have. */
export function usefulness(db) {
  const uses = new Map(), perList = new Map();
  for (const [cat, id, inputs] of db.recipes) {
    if (isLookup(db.categories[cat].id) || COPIES.test(db.categories[cat].id) || /recycl/.test(id)) continue;
    for (let i = 0; i < inputs.length; i += 3) {
      const ref = inputs[i];
      if (ref < -1) perList.set(ref, (perList.get(ref) || 0) + 1); else uses.set(db.stacks[ref][0], (uses.get(db.stacks[ref][0]) || 0) + 1);
    }
  }
  for (const [ref, n] of perList) { const members = db.lists[-2 - ref][1]; for (const s of members) uses.set(db.stacks[s][0], (uses.get(db.stacks[s][0]) || 0) + n / members.length); }
  return uses;
}
