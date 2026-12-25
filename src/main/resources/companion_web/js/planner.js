// Crafting planner. Pure logic over the exported tables, no DOM.
//
// A plan is computed on the merged graph, not per tree branch: every item is crafted once for its total demand, so batch
// rounding and shared intermediates come out the way you would really craft them.

export const VOLTAGES = [8, 32, 128, 512, 2048, 8192, 32768, 131072, 524288, 2097152];
export const TIERS = ['ULV', 'LV', 'MV', 'HV', 'EV', 'IV', 'LuV', 'ZPM', 'UV', 'UHV'];
export const tierOf = volt => { const i = VOLTAGES.findIndex(v => volt <= v); return i < 0 ? VOLTAGES.length - 1 : i; };

/** Standard GregTech overclock: each tier above the recipe halves time and quadruples EU/t. ULV recipes lose one step. */
export function overclock(eu, volt, ticks, tier) {
  const base = tierOf(volt);
  let steps = Math.max(0, tier - base);
  if (base === 0 && steps > 0) steps--;
  let time = ticks, power = eu;
  while (steps-- > 0 && time > 1) { time = Math.max(1, Math.floor(time / 2)); power *= 4; }
  return { ticks: time, eu: power };
}
/** The Large Chemical Reactor gets four times as fast per tier instead of twice, so it needs no more energy per item. */
const PERFECT = 'gtceu:large_chemical_reactor';
function perfectOverclock(eu, volt, ticks, tier) {
  let steps = Math.max(0, tier - Math.max(1, tierOf(volt))), time = ticks, power = eu;
  while (steps-- > 0 && time >= 4) { time /= 4; power *= 4; }
  return { ticks: Math.max(1, Math.floor(time)), eu: power };
}

// Categories that list where something is found or duplicate another category. Shown when asked for, never picked.
const NEVER = /^(ali:|tacz|taczammoquery:|diggerhelmet:|tfg:(item_repair|ore_vein_info|fluid_vein_info|panning_loot|sluicing_loot|block_interaction)|create:automatic_shaped|greate:automatic_packing|deafission:hb_|ae2:(p2p_attunement|condenser)|gtceu:(scanner|research_station)|exposure:)|_recycling$/;
export const isLookup = categoryId => NEVER.test(categoryId);

const NATURAL = /(^|[:/_])(log|logs|cobble|cobblestone|sand|gravel|dirt|mud|clay_ball|clay|leaves|sapling|seeds|ore|raw|loose|straw|flint|hide)($|[/_])/;
const PROCESSED = /compress|brick|polish|machine|fired|chiseled|smooth|stairs|slab|wall|paper|_block|block_/;
const NATURAL_FLUID = /:(water|lava|air|salt_water|sea_water|river_water|spring_water|flowing_water)$/;
const MATERIAL = /(^|[:/_ ])(ingot|dust|gem|nugget|plank|planks|lumber)($|[/_ ])/;
const TOOL = /^#item:(forge:tools(\/|$)|tfc:(knives|hammers|chisels|saws|axes|tools|glass_blowpipes)$)/;

// What doing one batch is worth, roughly in "ingots of trouble", before counting its ingredients.
const categoryCost = id => {
  if (id === 'minecraft:crafting') return 1;
  if (/^(tfc|firmalife|afc|minecraft):/.test(id)) return 2;
  if (id.startsWith('gtceu:')) return 2;
  return 3;
};
const BUCKETS = /^create:(draining|filling)$/;
const ABOVE_TIER = 2000, UNOBTAINABLE = 5000;
const LARGE = { nugget: 1.2, dust_tiny: 1.2, tiny: 1.2, small: 2.6, double: 20 };

export class Planner {
  /** db: { stacks, lists, recipes, categories, byOutput: Map(stack -> recipe indexes), defaults: Map(stack -> recipe) } */
  constructor(db) {
    this.db = db;
    this.effortCache = new Map();
    this.tools = db.lists.map(l => TOOL.test(l[0]));
  }

  members(ref) { return ref >= 0 ? [ref] : ref < -1 ? this.db.lists[-2 - ref][1] : []; }
  isTool(ref) { return ref < -1 && this.tools[-2 - ref]; }
  producers(stack) { return this.db.byOutput.get(stack) || []; }

  output(recipe, stack) {
    const out = this.db.recipes[recipe][3];
    let amount = 0;
    for (let i = 0; i < out.length; i += 3) if (out[i] === stack) amount += out[i + 1] * out[i + 2];
    return amount;
  }

  /** Fixed effort of one batch, independent of what goes in. Infinity: never picked automatically. In a line, emptying buckets makes nothing. */
  batchCost(recipe, tier, line) {
    const [cat, id, inputs, , , extra] = this.db.recipes[recipe];
    const category = this.db.categories[cat].id;
    if (NEVER.test(category) || inputs.length === 0 || line && BUCKETS.test(category)) return Infinity;
    let cost = categoryCost(category) + inputs.length / 3 * .2;
    if (/recycl|demagnetize|decompos|repair|universal_circuit/.test(id)) cost += 60;
    if (/greenhouse|hydroponics|harvester/.test(category)) cost += 15; // a whole structure for one ingredient
    if (extra?.volt) { const need = tierOf(extra.volt); cost += need * .5 + (need > tier ? ABOVE_TIER + need * 200 : 0); }
    return cost;
  }

  baseEffort(stack) {
    const [id, , type] = this.db.stacks[stack];
    if (type === 1) return NATURAL_FLUID.test(id) ? .0005 : .08;
    if (this.isNatural(stack)) return 1;
    if (id.includes('magnetic')) return 16;
    for (const [word, value] of Object.entries(LARGE)) if (id.includes(word)) return value;
    return 10;
  }

  /**
   * Estimated effort to get one of every item, as a fixed point over all recipes: an item costs its cheapest recipe,
   * a recipe costs its batch plus its ingredients. Loops, recycling and detours never pay off, so they lose on their own.
   */
  efforts(tier, stopAtMaterials, line = false) {
    const key = tier * 4 + (stopAtMaterials ? 2 : 0) + (line ? 1 : 0);
    if (this.effortCache.has(key)) return this.effortCache.get(key);
    const { stacks, lists, recipes } = this.db;
    const effort = new Float64Array(stacks.length).fill(UNOBTAINABLE), fixed = new Uint8Array(stacks.length);
    for (let s = 0; s < stacks.length; s++) if (this.isRaw(s, stopAtMaterials)) { effort[s] = this.baseEffort(s); fixed[s] = 1; }
    const listEffort = new Float64Array(lists.length), active = [];
    for (let r = 0; r < recipes.length; r++) { const batch = this.batchCost(r, tier, line); if (batch < Infinity) active.push([r, batch]); }
    for (let round = 0, changed = true; changed && round < 60; round++) {
      changed = false;
      for (let l = 0; l < lists.length; l++) { let m = Infinity; for (const s of lists[l][1]) if (effort[s] < m) m = effort[s]; listEffort[l] = m; }
      for (const [r, batch] of active) {
        const inputs = recipes[r][2], outputs = recipes[r][3];
        let cost = 0;
        for (let i = 0; i < inputs.length; i += 3) if (inputs[i + 2] > 0 && !this.isTool(inputs[i])) cost += (inputs[i] >= 0 ? effort[inputs[i]] : listEffort[-2 - inputs[i]]) * inputs[i + 1] * inputs[i + 2];
        for (let o = 0; o < outputs.length; o += 3) {
          const s = outputs[o];
          if (fixed[s] || outputs[o + 2] <= 0) continue;
          // The batch is not shared out over its output, otherwise detours through huge batches would look cheap.
          const each = (cost + (o ? 40 : 0)) / (outputs[o + 1] * outputs[o + 2]) + batch;
          if (each < effort[s] - 1e-6) { effort[s] = each; changed = true; }
        }
      }
    }
    this.effortCache.set(key, effort);
    return effort;
  }

  /** Effort per piece of `stack` through this recipe. Infinity if it should not be picked without being asked for. */
  cost(recipe, stack, tier, stopAtMaterials, line = false) {
    const batch = this.batchCost(recipe, tier, line);
    if (batch === Infinity) return Infinity;
    const effort = this.efforts(tier, stopAtMaterials, line), inputs = this.db.recipes[recipe][2];
    let cost = this.db.recipes[recipe][3][0] === stack ? 0 : 40;
    for (let i = 0; i < inputs.length; i += 3) {
      if (inputs[i + 2] <= 0 || this.isTool(inputs[i])) continue;
      const members = this.members(inputs[i]);
      if (members.includes(stack)) return Infinity;
      cost += Math.min(...members.map(m => effort[m])) * inputs[i + 1] * inputs[i + 2];
    }
    const made = this.output(recipe, stack);
    return made > 0 ? cost / made + batch : Infinity;
  }

  /** All recipes for a stack, best first, with pure lookups at the end. */
  ranked(stack, tier = 1, stopAtMaterials = false, line = false) {
    const preferred = this.db.defaults.get(stack);
    return this.producers(stack)
      .map(r => ({ r, cost: r === preferred ? -1 : this.cost(r, stack, tier, stopAtMaterials, line) }))
      .sort((a, b) => (a.cost === b.cost ? a.r - b.r : a.cost - b.cost));
  }

  isNatural(stack) {
    const [id, , type] = this.db.stacks[stack];
    return type === 1 ? NATURAL_FLUID.test(id) : NATURAL.test(id) && !PROCESSED.test(id);
  }

  isRaw(stack, stopAtMaterials) {
    if (this.isNatural(stack)) return true;
    const [id, name, type] = this.db.stacks[stack];
    return !!stopAtMaterials && (type === 1 || MATERIAL.test(id) || MATERIAL.test(name.toLowerCase()));
  }

  /** Which member of a tag to use: the player's pick, then something they own, then the least effort. */
  pick(ref, options) {
    if (ref >= 0) return ref;
    const members = this.members(ref);
    const chosen = options.members?.[ref];
    if (chosen !== undefined && members.includes(chosen)) return chosen;
    const owned = members.find(m => options.have?.(m) > 0);
    if (owned !== undefined) return owned;
    const effort = this.efforts(options.tier, options.stopAtMaterials, options.line);
    return members.reduce((best, m) => (effort[m] < effort[best] ? m : best), members[0]);
  }

  /**
   * Settles on a recipe for the targets and everything that goes into them, without amounts.
   * Returns { nodes: Map(stack -> node), order: nodes with inputs before outputs, roots }.
   */
  resolve(targets, opts, ranked) {
    const { choices = {} } = opts;
    const nodes = new Map(), active = new Set(), order = [];
    const roots = new Set(targets.map(t => t[0]));

    const visit = stack => {
      if (nodes.has(stack)) return true;
      if (active.has(stack)) return false; // would need itself
      active.add(stack);
      const node = { stack, recipe: null, inputs: [], need: 0, have: 0, make: 0, runs: 0, cut: false };
      const choice = choices[stack];
      if (choice !== 'raw' && (choice !== undefined || roots.has(stack) || !this.isRaw(stack, opts.stopAtMaterials))) {
        const candidates = choice !== undefined ? [choice] : ranked(stack).filter(c => c.cost < Infinity).slice(0, 6).map(c => c.r);
        for (const recipe of candidates) {
          const inputs = this.inputs(recipe, opts);
          // Commit only if no input leads back here. Inputs explored on a failed attempt stay valid on their own.
          let ok = true;
          for (const input of inputs) if (!input.tool && !visit(input.stack)) { ok = false; if (choice === undefined) break; input.cycle = true; }
          if (ok || choice !== undefined) { node.recipe = recipe; node.inputs = inputs; break; }
          node.cut = true;
        }
      }
      active.delete(stack);
      nodes.set(stack, node);
      order.push(node); // inputs before outputs
      return true;
    };
    for (const [stack] of targets) visit(stack);
    return { nodes, order, roots };
  }

  /**
   * targets: [[stack, amount]]. options: { tier, stopAtMaterials, choices: {stack: recipe | 'raw'}, members: {ref: stack}, have(stack) }
   * Returns { nodes: Map(stack -> node), order, raw, tools, eu, ticks }.
   */
  plan(targets, options = {}) {
    const tier = options.tier ?? 1, have = options.have || (() => 0);
    const opts = { ...options, tier, stopAtMaterials: !!options.stopAtMaterials };
    const { nodes, order, roots } = this.resolve(targets, opts, stack => this.ranked(stack, tier, opts.stopAtMaterials));

    for (const [stack, amount] of targets) nodes.get(stack).need += amount;
    const raw = new Map(), tools = new Map();
    let eu = 0, ticks = 0;
    for (let i = order.length - 1; i >= 0; i--) {
      const node = order[i];
      if (node.need <= 0) continue;
      node.have = roots.has(node.stack) ? 0 : Math.min(node.need, have(node.stack));
      node.make = node.need - node.have;
      if (node.recipe === null) { raw.set(node.stack, node.need); continue; }
      node.runs = Math.ceil(node.make / this.output(node.recipe, node.stack) - 1e-9);
      if (node.runs === 0) continue;
      const extra = this.db.recipes[node.recipe][5];
      if (extra?.eu > 0) {
        const oc = overclock(extra.eu, extra.volt, extra.ticks, tier);
        node.eu = oc.eu; node.ticks = oc.ticks;
        eu += oc.eu * oc.ticks * node.runs;
        ticks += oc.ticks * node.runs;
      } else if (extra?.ticks) {
        node.ticks = extra.ticks;
        ticks += extra.ticks * node.runs;
      }
      for (const input of node.inputs) {
        input.amount = input.chance > 0 && !input.tool ? Math.ceil(input.per * input.chance * node.runs - 1e-9) : input.per;
        if (input.tool || input.chance === 0) { tools.set(input.ref, Math.max(tools.get(input.ref) || 0, input.per)); continue; }
        if (input.cycle) { raw.set(input.stack, (raw.get(input.stack) || 0) + input.amount); continue; }
        nodes.get(input.stack).need += input.amount;
      }
    }
    const steps = order.filter(n => n.runs > 0);
    return { nodes, steps, raw, tools, eu, ticks, targets };
  }

  /**
   * As `ranked`, but what a machine can do comes before what takes hands, unless your tier cannot run it or it is a big detour.
   * Emptying buckets makes nothing.
   */
  rankedForMachines(stack, tier, stopAtMaterials) {
    const ranked = this.ranked(stack, tier, stopAtMaterials, true).filter(c => !BUCKETS.test(this.db.categories[this.db.recipes[c.r][0]].id));
    const cheapest = Math.min(...ranked.map(c => (c.cost < 0 ? Infinity : c.cost)));
    const runs = c => { const extra = this.db.recipes[c.r][5]; return extra?.ticks > 0 && !(extra.volt && tierOf(extra.volt) > tier) && c.cost < Infinity && !(c.cost > cheapest * 2 + 100); };
    return [...ranked.filter(runs), ...ranked.filter(c => !runs(c))];
  }

  /**
   * A line that runs without a break. targets: [[stack, amount per second]], options as for `plan`, without stock.
   * Nothing is rounded except the number of machines you have to build.
   * Each step: { stack, recipe, need, runs (per second), exact, machines, eu, ticks, tier, above, untimed }.
   * `eu` is what the line draws on average, `peak` what it draws when every machine runs at once.
   */
  rate(targets, options = {}) {
    const tier = options.tier ?? 1, opts = { ...options, tier, stopAtMaterials: !!options.stopAtMaterials, line: true };
    const { nodes, order } = this.resolve(targets, opts, stack => this.rankedForMachines(stack, tier, opts.stopAtMaterials));
    for (const [stack, amount] of targets) nodes.get(stack).need += amount;
    const external = new Map(), surplus = new Map(), kept = new Set(), steps = [];
    const add = (map, stack, n) => map.set(stack, (map.get(stack) || 0) + n);
    let eu = 0, peak = 0;
    for (let i = order.length - 1; i >= 0; i--) {
      const node = order[i];
      if (node.need <= 0) continue;
      if (node.recipe === null) { add(external, node.stack, node.need); continue; }
      const [cat, , , outputs, , extra] = this.db.recipes[node.recipe];
      const step = { stack: node.stack, recipe: node.recipe, need: node.need, runs: node.need / this.output(node.recipe, node.stack), inputs: node.inputs, exact: 0, machines: 0, eu: 0 };
      if (extra?.eu > 0 && extra.ticks > 0) {
        const needs = tierOf(extra.volt);
        step.tier = Math.max(tier, needs);
        step.above = needs > tier;
        Object.assign(step, (this.db.categories[cat].id === PERFECT ? perfectOverclock : overclock)(extra.eu, extra.volt, extra.ticks, step.tier));
      } else if (extra?.ticks > 0) step.ticks = extra.ticks;
      else step.untimed = true;
      if (!step.untimed) {
        step.exact = step.runs * step.ticks / 20;
        step.machines = Math.max(1, Math.ceil(step.exact - 1e-9));
        eu += step.exact * step.eu;
        peak += step.machines * step.eu;
      }
      for (const input of node.inputs) {
        if (input.tool || input.chance === 0) { kept.add(input.ref); continue; }
        const n = input.per * input.chance * step.runs;
        if (input.cycle) add(external, input.stack, n); else nodes.get(input.stack).need += n;
      }
      for (let o = 0; o < outputs.length; o += 3) if (outputs[o] !== node.stack && outputs[o + 2] > 0) add(surplus, outputs[o], outputs[o + 1] * outputs[o + 2] * step.runs);
      steps.push(step);
    }
    return { steps, external, surplus, kept, eu, peak };
  }

  inputs(recipe, options) {
    const [, , flat, , catalysts] = this.db.recipes[recipe];
    const inputs = [];
    for (let i = 0; i < flat.length; i += 3) {
      const ref = flat[i];
      inputs.push({ ref, stack: this.pick(ref, options), per: flat[i + 1], chance: flat[i + 2], tool: this.isTool(ref) || flat[i + 2] === 0 });
    }
    for (const ref of catalysts) inputs.push({ ref, stack: this.pick(ref, options), per: 1, chance: 0, tool: true });
    return inputs;
  }
}

const TIERED = /:(lv|mv|hv|ev|iv|luv|zpm|uv)_/;
/** The highest tier machines are built for in this pack. */
export const TOP_TIER = 8;
/** The machine to build for a category at a tier: the best one up to that tier, or the multiblock the category is named after. */
export function machineFor(category, tier, stacks) {
  const machines = category.machines.filter(m => m >= 0), path = category.id.split(':')[1], idOf = m => stacks[m][0];
  const tiered = tier === undefined ? [] : machines.map(m => [m, TIERED.exec(idOf(m))]).filter(x => x[1]).map(([m, x]) => [m, TIERS.findIndex(t => t.toLowerCase() === x[1])]).sort((a, b) => a[1] - b[1]);
  return (tiered.findLast(x => x[1] <= tier) ?? tiered[0])?.[0] ?? machines.find(m => idOf(m).split(':')[1] === path) ?? machines[0] ?? -1;
}

const HAND = /^minecraft:crafting$|knapping|scraping|sewing|glassworking|artisan|_loot$/;
/** Whether a step of a line has no machine to build. `machine` comes from machineFor. */
export const byHand = (step, category, machine) => machine < 0 || !!step.untimed && HAND.test(category.id);
/** What to build for a line, as a map from machine to number. Without a known time it is one, as at least that is needed. */
export function machinesOf({ steps }, { recipes, categories, stacks }) {
  const out = new Map();
  for (const step of steps) {
    const category = categories[recipes[step.recipe][0]], machine = machineFor(category, step.tier, stacks);
    if (!byHand(step, category, machine)) out.set(machine, (out.get(machine) || 0) + Math.max(1, step.machines));
  }
  return out;
}

/** Generators in one block. They burn as many portions at once as fit their voltage, and waste nothing at any tier. */
const GENERATOR = /^gtceu:(lv|mv|hv)_(steam_turbine|combustion|gas_turbine)$/;

/**
 * What could power a line. fuels: [[category, inputs, outputs, EU/t, ticks, conditions]].
 * Returns one entry per kind of generator, using the highest it comes in up to `tier`: { machine, tier, category, fuels: [{ inputs: [[ref, per second]], output, count, conditions }] },
 * where `count` covers the peak and fuel is for the average. Large generators are left out, as theirs depends on the rotor or on additives.
 */
export function generators({ fuels = [], categories, stacks }, { eu, peak }, tier) {
  const kinds = new Map();
  for (const [cat, flat, , out, ticks, conditions] of fuels) {
    let kind = kinds.get(cat);
    if (kind === undefined) {
      let best = null;
      for (const ref of categories[cat].machines) {
        const match = ref >= 0 && GENERATOR.exec(stacks[ref][0]);
        if (!match) continue;
        const t = TIERS.indexOf(match[1].toUpperCase());
        if (t <= tier && (!best || t > best.tier)) best = { machine: ref, tier: t };
      }
      kinds.set(cat, kind = best && { ...best, category: cat, fuels: [] });
    }
    const portions = kind && Math.floor(VOLTAGES[kind.tier] / out);
    if (!portions) continue;
    const inputs = [];
    for (let i = 0; i < flat.length; i += 3) if (flat[i + 2] > 0) inputs.push([flat[i], flat[i + 1] * flat[i + 2] * eu * 20 / (out * ticks)]);
    kind.fuels.push({ inputs, output: portions * out, count: Math.ceil(peak / (portions * out) - 1e-9), conditions });
  }
  const total = f => f.inputs.reduce((n, [, x]) => n + x, 0);
  return [...kinds.values()].filter(k => k?.fuels.length).map(k => ({ ...k, fuels: k.fuels.sort((a, b) => total(a) - total(b)) }));
}

/**
 * A plan as steps the mod can recount on its own whenever the player's stock changes, finished items first. Pass a plan
 * made with an empty stock, so that no branch is missing. Fluids are marked, because they are counted apart. `isSpecial` marks stacks whose id is not enough to recognise them, like filled molds.
 */
export function planSteps(plan, planner, { idOf, nameOf, isFluid, isSpecial = () => false, own }) {
  const roots = new Map();
  for (const [stack, n] of plan.targets) roots.set(stack, (roots.get(stack) || 0) + n);
  const nodes = [...plan.nodes.values()].reverse().filter(n => n.need > 0), at = new Map(nodes.map((n, i) => [n.stack, i]));
  const steps = nodes.map(n => ({ id: idOf(n.stack), name: nameOf(n.stack), ...(roots.has(n.stack) ? { root: roots.get(n.stack), base: own(n.stack) } : {}),
    ...(isFluid(n.stack) ? { fluid: true } : n.recipe !== null && !roots.has(n.stack) && isSpecial(n.stack) ? { special: true } : {}) }));
  nodes.forEach((n, i) => {
    if (n.recipe === null) return;
    steps[i].made = planner.output(n.recipe, n.stack);
    steps[i].in = n.inputs.filter(x => !x.tool && x.chance > 0 && !(x.cycle && isFluid(x.stack))).map(x => {
      if (!x.cycle) return [at.get(x.stack), x.per * x.chance];
      steps.push({ id: idOf(x.stack), name: nameOf(x.stack) }); // needs itself: collect it as it is
      return [steps.length - 1, x.per * x.chance];
    });
  });
  return steps;
}
