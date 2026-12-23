package dev.tfgcompanion.smith;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.IntStream;

import static org.junit.jupiter.api.Assertions.*;

/** Checks every solution against an independent re-implementation of the game's anvil, for every legal rule set and target. */
class ForgeSolverTest {
    static final String[] KINDS = {"HIT", "DRAW", "PUNCH", "BEND", "UPSET", "SHRINK"};
    static final String[] ORDERS = {"ANY", "LAST", "NOT_LAST", "SECOND_LAST", "THIRD_LAST"};

    /** Mirrors AnvilBlockEntity.work: refuses a negative first hit, breaks outside 0..150, completes on first match. */
    static final class Anvil {
        final int target; final List<String> rules;
        int work, total; String last, second, third;
        Anvil(int target, List<String> rules) { this.target = target; this.rules = rules; }
        boolean hit(int step) {
            assertFalse(total == 0 && work == 0 && ForgeSolver.STEP[step] < 0, "refused first step");
            third = second; second = last;
            String n = ForgeSolver.STEP_NAMES[step];
            last = n.startsWith("HIT") ? "HIT" : n;
            work += ForgeSolver.STEP[step]; total++;
            assertTrue(work >= 0 && work <= 150, "item destroyed at " + work);
            return done();
        }
        boolean done() {
            if (work != target) return false;
            for (String r : rules) {
                int i = r.indexOf('_'); String k = r.substring(0, i);
                boolean ok = switch (r.substring(i + 1)) {
                    case "ANY" -> k.equals(last) || k.equals(second) || k.equals(third);
                    case "NOT_LAST" -> k.equals(second) || k.equals(third);
                    case "LAST" -> k.equals(last);
                    case "SECOND_LAST" -> k.equals(second);
                    default -> k.equals(third);
                };
                if (!ok) return false;
            }
            return true;
        }
    }

    static List<List<String>> ruleSets() {
        final List<String> all = new ArrayList<>();
        for (String k : KINDS) for (String o : ORDERS) all.add(k + "_" + o);
        final List<List<String>> sets = new ArrayList<>();
        for (int a = 0; a < 30; a++) {
            sets.add(List.of(all.get(a)));
            for (int b = a + 1; b < 30; b++) {
                sets.add(List.of(all.get(a), all.get(b)));
                for (int c = b + 1; c < 30; c++) sets.add(List.of(all.get(a), all.get(b), all.get(c)));
            }
        }
        return sets;
    }

    static ForgeSolver solver(int target, List<String> rules) {
        return new ForgeSolver(target, 0, rules.stream().map(ForgeSolver.Rule::parse).toList());
    }

    @Test
    void everySolutionCompletesExactlyWhenPredicted() {
        final Set<String> partly = ConcurrentHashMap.newKeySet();
        final long solved = ruleSets().parallelStream().mapToLong(rules -> {
            final List<Integer> impossible = new ArrayList<>();
            for (int target = 40; target <= 113; target++) {
                final List<Integer> steps = solver(target, rules).solve(0, -1, -1, -1);
                if (steps.isEmpty()) { impossible.add(target); continue; }
                final Anvil anvil = new Anvil(target, rules);
                for (int i = 0; i < steps.size(); i++)
                    assertEquals(i == steps.size() - 1, anvil.hit(steps.get(i)), rules + " @" + target + " " + steps);
            }
            // Impossible everywhere = contradictory (two different LAST rules, ...), which the game rejects on load.
            if (!impossible.isEmpty() && impossible.size() < 74)
                partly.add(rules.stream().map(r -> r.substring(0, r.indexOf('_'))).distinct().toList() + " " + impossible);
            return 74 - impossible.size();
        }).sum();
        System.out.println("solved " + solved + ", partly impossible " + partly);
        assertTrue(solved > 200_000);
        // Real limits of the anvil: endings of only draws would need work > 150 beforehand, endings of only
        // upsets and shrinks would need work < 0. Nothing else may be unsolvable.
        for (String p : partly) {
            final int[] targets = java.util.Arrays.stream(p.substring(p.lastIndexOf('[') + 1, p.length() - 1).split(", ")).mapToInt(Integer::parseInt).toArray();
            if (p.startsWith("[DRAW]")) assertTrue(targets[0] == 106, p);
            else assertTrue(p.matches("\\[(UPSET, )?SHRINK].*") && targets[targets.length - 1] <= 47, p);
        }
    }

    /** Exhaustive forward search over raw game rules: nothing shorter may exist. */
    @Test
    void solutionsAreShortest() {
        final List<List<String>> sets = ruleSets();
        IntStream.range(0, 60).parallel().forEach(i -> {
            final List<String> rules = sets.get(i * 73 % sets.size());
            final int target = 40 + i * 7 % 74;
            final int best = solver(target, rules).remaining(0, -1, -1, -1);
            if (best < 0) return;
            assertFalse(reachable(new Anvil(target, rules), Math.min(best - 1, 6)), rules + " @" + target + " claimed " + best);
        });
    }

    private static boolean reachable(Anvil a, int depth) {
        if (depth <= 0) return false;
        for (int step = 0; step < 8; step++) {
            final int next = a.work + ForgeSolver.STEP[step];
            if (next < 0 || next > 150) continue;
            final Anvil b = new Anvil(a.target, a.rules);
            b.work = a.work; b.total = a.total; b.last = a.last; b.second = a.second; b.third = a.third;
            if (b.hit(step) || reachable(b, depth - 1)) return true;
        }
        return false;
    }

    @Test
    void recoversFromAnyWorkedState() {
        final ForgeSolver s = solver(87, List.of("HIT_LAST", "DRAW_SECOND_LAST", "UPSET_NOT_LAST"));
        for (int work = 0; work <= 150; work++) assertTrue(s.remaining(work, 7, 5, 0) > 0, "stuck at " + work);
    }

    /** Read by src/test/web/solver.test.mjs, so the website and the game can never disagree. */
    @Test
    void writeWebsiteFixtures() throws java.io.IOException {
        final java.util.Random random = new java.util.Random(7);
        final List<List<String>> sets = ruleSets();
        final List<String> lines = new ArrayList<>();
        while (lines.size() < 1500) {
            final List<String> rules = sets.get(random.nextInt(sets.size()));
            final int target = 40 + random.nextInt(74);
            final boolean fresh = lines.size() % 2 == 0;
            final int work = fresh ? 0 : random.nextInt(151);
            final int[] l = fresh ? new int[]{-1, -1, -1} : random.ints(3, 0, 8).toArray();
            lines.add("{\"target\":" + target + ",\"rules\":[\"" + String.join("\",\"", rules) + "\"],\"work\":" + work
                    + ",\"last\":" + java.util.Arrays.toString(l) + ",\"steps\":" + solver(target, rules).solve(work, l[0], l[1], l[2]) + "}");
        }
        java.nio.file.Files.createDirectories(java.nio.file.Path.of("build"));
        java.nio.file.Files.writeString(java.nio.file.Path.of("build/solver-fixtures.json"), "[" + String.join(",\n", lines) + "]");
    }
}
