// Plans real items from a real export: node src/test/web/pack-check.mjs <data folder> id [id...]
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { Planner } from '../../main/resources/companion_web/js/planner.js';
const [dir, ...ids] = process.argv.slice(2);
const load = n => JSON.parse(gunzipSync(readFileSync(`${dir}/${n}.json.gz`)));
const meta = load('meta'), stacks = load('stacks'), lists = load('lists');
const recipes = Array.from({ length: meta.recipeChunks }, (_, i) => load(`recipes-${i}`)).flat(), byOutput = new Map();
recipes.forEach((r, i) => { for (let k = 0; k < r[3].length; k += 3) { const l = byOutput.get(r[3][k]); if (l) l.push(i); else byOutput.set(r[3][k], [i]); } });
const planner = new Planner({ stacks, lists, recipes, byOutput, categories: meta.categories, defaults: new Map(meta.defaults) });
for (const id of ids) {
  const stack = stacks.findIndex(s => s[0] === id), begin = performance.now();
  if (stack < 0) { console.log(`\n${id}: not in this export`); continue; }
  const p = planner.plan([[stack, 1]], { tier: 1, stopAtMaterials: true });
  console.log(`\n${stacks[stack][1]} (${Math.round(performance.now() - begin)} ms, ${p.steps.length} steps)`);
  console.log('  steps:', p.steps.map(n => `${stacks[n.stack][1]} x${n.make} [${meta.categories[recipes[n.recipe][0]].id}]`).join('; '));
  console.log('  raw:', [...p.raw].map(([s, n]) => `${n} ${stacks[s][1]}`).join(', '));
}
