// Port of ForgeSolver.java. The Java tests write fixtures that test/solver.test.mjs compares against.
export const LIMIT = 150;
export const STEPS = [
  { key: 'HIT_LIGHT', name: 'Light hit', value: -3 },
  { key: 'HIT_MEDIUM', name: 'Medium hit', value: -6 },
  { key: 'HIT_HARD', name: 'Hard hit', value: -9 },
  { key: 'DRAW', name: 'Draw', value: -15 },
  { key: 'PUNCH', name: 'Punch', value: 2 },
  { key: 'BEND', name: 'Bend', value: 7 },
  { key: 'UPSET', name: 'Upset', value: 13 },
  { key: 'SHRINK', name: 'Shrink', value: 16 },
];
const KIND = [1, 1, 1, 2, 3, 4, 5, 6];
const KIND_NAMES = { HIT: 1, DRAW: 2, PUNCH: 3, BEND: 4, UPSET: 5, SHRINK: 6 };
const TRIPLES = 343, NONE = 127;

function matches(rule, last, second, third) {
  const cut = rule.indexOf('_'), kind = KIND_NAMES[rule.slice(0, cut)];
  switch (rule.slice(cut + 1)) {
    case 'ANY': return last === kind || second === kind || third === kind;
    case 'LAST': return last === kind;
    case 'NOT_LAST': return second === kind || third === kind;
    case 'SECOND_LAST': return second === kind;
    default: return third === kind;
  }
}

/** Distance to a finished item from every (work, last three steps) state. */
export function makeSolver(target, rules, leeway = 0) {
  const distance = new Int8Array((LIMIT + 1) * TRIPLES).fill(NONE);
  const queue = new Int32Array(distance.length);
  let head = 0, tail = 0;
  for (let t = 0; t < TRIPLES; t++) {
    const a = Math.floor(t / 49), b = Math.floor(t / 7) % 7, c = t % 7;
    if (!rules.every(r => matches(r, a, b, c))) continue;
    for (let w = Math.max(0, target - leeway); w <= Math.min(LIMIT, target + leeway); w++) {
      distance[w * TRIPLES + t] = 0;
      queue[tail++] = w * TRIPLES + t;
    }
  }
  while (head < tail) {
    const state = queue[head++], triple = state % TRIPLES, work = (state - triple) / TRIPLES;
    const last = Math.floor(triple / 49), rest = triple % 49;
    for (let s = 0; s < 8; s++) {
      if (KIND[s] !== last) continue;
      const from = work - STEPS[s].value;
      if (from < 0 || from > LIMIT) continue;
      for (let c = 0; c < 7; c++) {
        const p = from * TRIPLES + rest * 7 + c;
        if (distance[p] === NONE) { distance[p] = distance[state] + 1; queue[tail++] = p; }
      }
    }
  }
  const kind = s => (s < 0 ? 0 : KIND[s]);
  const remaining = (work, a, b, c) => {
    if (work < 0 || work > LIMIT) return -1;
    const d = distance[work * TRIPLES + kind(a) * 49 + kind(b) * 7 + kind(c)];
    return d === NONE ? -1 : d;
  };
  const solve = (work = 0, last = -1, second = -1, third = -1) => {
    let left = remaining(work, last, second, third);
    const result = [];
    while (left > 0) {
      let best = -1, bestScore = -Infinity;
      for (let s = 0; s < 8; s++) {
        const next = work + STEPS[s].value;
        if (next < 0 || next > LIMIT || remaining(next, s, last, second) !== left - 1) continue;
        const score = (s === last ? 1000 : 0) + Math.min(next, LIMIT - next);
        if (score > bestScore) { best = s; bestScore = score; }
      }
      result.push(best);
      work += STEPS[best].value;
      third = second; second = last; last = best; left--;
    }
    return result;
  };
  return { remaining, solve };
}
