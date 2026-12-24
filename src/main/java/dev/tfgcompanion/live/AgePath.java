package dev.tfgcompanion.live;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Finds the way from one age of the pack to the next in its quest book. Free of Minecraft classes so it can be tested alone. */
final class AgePath {
    record Quest(boolean optional, List<Long> needs) {}

    /**
     * An age and how the book shows that it is reached: its gate, the last quest on the way there, or its opening quest,
     * which asks for the same item but nothing before it. `inside` is any quest of its chapter, for the name.
     */
    record Age(long gate, long opening, long inside) {}

    static final List<Age> AGES = List.of(
            new Age(0, 0, 0x48A8E3210B2BAE1CL), // Stone Age
            new Age(0x48A8E3210B2BAE1CL, 0x3C48CA0DAB4EE71BL, 0x3C48CA0DAB4EE71BL), // copper anvil
            new Age(0x52DAF93E2F3D688AL, 0x209958FE2EEA5D72L, 0x209958FE2EEA5D72L), // black steel anvil
            new Age(0x3D8174C64DDC268BL, 0x648BCF486E16CCB2L, 0x648BCF486E16CCB2L), // LV circuit
            new Age(0x71A3D034BBA13CF0L, 0x22E462070F8B027AL, 0x22E462070F8B027AL), // machine hulls from here on
            new Age(0x3E25696C98A6F123L, 0x52AD30F04DD5A812L, 0x52AD30F04DD5A812L),
            new Age(0x4214D5C501C35876L, 0x4EA8888B12D75BF1L, 0x4EA8888B12D75BF1L),
            new Age(0x3EC8D58DB73CEFE5L, 0, 0x6C19392E36A88F33L));

    /** The highest age that is reached. */
    static int current(List<Age> ages, Set<Long> done) {
        for (int i = ages.size() - 1; i > 0; i--) if (done.contains(ages.get(i).gate()) || done.contains(ages.get(i).opening())) return i;
        return 0;
    }

    /** What is left to do for the next age, in an order that works. Empty after the last age. */
    static List<Long> remaining(List<Age> ages, Map<Long, Quest> book, Set<Long> done) {
        final int at = current(ages, done);
        final List<Long> steps = new ArrayList<>();
        if (at + 1 >= ages.size()) return steps;
        // Whoever has reached an age is past everything on the way there, ticked off or not.
        final Set<Long> behind = new HashSet<>();
        for (int i = 1; i <= at; i++) {
            walk(ages.get(i).gate(), book, behind, new ArrayList<>());
            walk(ages.get(i).opening(), book, behind, new ArrayList<>());
        }
        behind.addAll(done);
        walk(ages.get(at + 1).gate(), book, behind, steps);
        return steps;
    }

    /**
     * Counts every quest a quest builds on, even where the book is content with one of them: it uses that to loosen the
     * order. Welding copper lists flux, copper, an anvil and a forge that way, and takes all four.
     */
    private static void walk(long id, Map<Long, Quest> book, Set<Long> seen, List<Long> steps) {
        final Quest quest = book.get(id);
        if (quest == null || !seen.add(id)) return;
        final boolean onlyOptional = quest.needs().stream().allMatch(n -> !book.containsKey(n) || book.get(n).optional());
        for (long need : quest.needs()) if (onlyOptional || book.containsKey(need) && !book.get(need).optional()) walk(need, book, seen, steps);
        steps.add(id);
    }
}
