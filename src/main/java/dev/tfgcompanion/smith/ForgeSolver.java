package dev.tfgcompanion.smith;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/**
 * Exact shortest-path solver for the TFC anvil. Has no Minecraft dependencies so it can be tested alone.
 *
 * <p>A state is (work, last three steps). The three hits are interchangeable for every rule, so steps collapse
 * to seven kinds and the whole state space is 151 * 7^3 = 51 793 states. We search backwards once from every finished
 * state, after which the best continuation from <em>any</em> state is a lookup. That is what lets the guide
 * recover after a wrong click instead of only knowing the ideal sequence from zero.
 */
public final class ForgeSolver {
    public static final int LIMIT = 150;

    /** Same order and values as TFC's ForgeStep. */
    public static final int[] STEP = {-3, -6, -9, -15, 2, 7, 13, 16};
    public static final String[] STEP_NAMES = {"HIT_LIGHT", "HIT_MEDIUM", "HIT_HARD", "DRAW", "PUNCH", "BEND", "UPSET", "SHRINK"};

    private static final int[] KIND = {1, 1, 1, 2, 3, 4, 5, 6};
    private static final int KINDS = 7;
    private static final int TRIPLES = KINDS * KINDS * KINDS;
    private static final byte UNREACHABLE = Byte.MAX_VALUE;

    public enum Order { ANY, LAST, NOT_LAST, SECOND_LAST, THIRD_LAST }

    /** One rule: a kind of step and where among the last three it has to be. */
    public record Rule(int kind, Order order) {
        /** Parses TFC names such as HIT_LAST or DRAW_NOT_LAST. */
        public static Rule parse(String name) {
            final int split = name.indexOf('_');
            final int kind = switch (name.substring(0, split)) {
                case "HIT" -> 1;
                case "DRAW" -> 2;
                case "PUNCH" -> 3;
                case "BEND" -> 4;
                case "UPSET" -> 5;
                case "SHRINK" -> 6;
                default -> throw new IllegalArgumentException(name);
            };
            return new Rule(kind, Order.valueOf(name.substring(split + 1)));
        }

        boolean matches(int last, int second, int third) {
            return switch (order) {
                case ANY -> last == kind || second == kind || third == kind;
                case LAST -> last == kind;
                case NOT_LAST -> second == kind || third == kind;
                case SECOND_LAST -> second == kind;
                case THIRD_LAST -> third == kind;
            };
        }
    }

    private final byte[] distance = new byte[(LIMIT + 1) * TRIPLES];

    public ForgeSolver(int target, int leeway, List<Rule> rules) {
        Arrays.fill(distance, UNREACHABLE);
        int[] queue = new int[distance.length];
        int head = 0, tail = 0;
        for (int triple = 0; triple < TRIPLES; triple++) {
            final int last = triple / 49, second = triple / 7 % 7, third = triple % 7;
            boolean ok = true;
            for (Rule rule : rules) ok &= rule.matches(last, second, third);
            if (!ok) continue;
            for (int work = Math.max(0, target - leeway); work <= Math.min(LIMIT, target + leeway); work++) {
                final int state = work * TRIPLES + triple;
                distance[state] = 0;
                queue[tail++] = state;
            }
        }
        while (head < tail) {
            final int state = queue[head++];
            final int work = state / TRIPLES, triple = state % TRIPLES;
            final int last = triple / 49, rest = triple % 49; // rest = the previous (last, second)
            for (int step = 0; step < STEP.length; step++) {
                if (KIND[step] != last) continue;
                final int from = work - STEP[step];
                if (from < 0 || from > LIMIT) continue;
                for (int third = 0; third < KINDS; third++) {
                    final int previous = from * TRIPLES + rest * 7 + third;
                    if (distance[previous] == UNREACHABLE) {
                        distance[previous] = (byte) (distance[state] + 1);
                        queue[tail++] = previous;
                    }
                }
            }
        }
    }

    private static int state(int work, int last, int second, int third) {
        return work * TRIPLES + kind(last) * 49 + kind(second) * 7 + kind(third);
    }

    private static int kind(int step) {
        return step < 0 ? 0 : KIND[step];
    }

    /** Fewest steps left from this state, or -1 if it cannot be finished. Steps are ForgeStep ordinals, -1 for none. */
    public int remaining(int work, int last, int second, int third) {
        if (work < 0 || work > LIMIT) return -1;
        final byte d = distance[state(work, last, second, third)];
        return d == UNREACHABLE ? -1 : d;
    }

    /**
     * A shortest sequence from this state. Of the equally short ones, prefers repeating the previous button, so there
     * is less mouse travel, then the option that keeps work furthest from both ends.
     */
    public List<Integer> solve(int work, int last, int second, int third) {
        int left = remaining(work, last, second, third);
        if (left < 0) return List.of();
        final List<Integer> result = new ArrayList<>(left);
        while (left > 0) {
            int best = -1, bestScore = Integer.MIN_VALUE;
            for (int step = 0; step < STEP.length; step++) {
                final int next = work + STEP[step];
                if (next < 0 || next > LIMIT || remaining(next, step, last, second) != left - 1) continue;
                final int score = (step == last ? 1000 : 0) + Math.min(next, LIMIT - next);
                if (score > bestScore) {
                    best = step;
                    bestScore = score;
                }
            }
            result.add(best);
            work += STEP[best];
            third = second;
            second = last;
            last = best;
            left--;
        }
        return result;
    }
}
