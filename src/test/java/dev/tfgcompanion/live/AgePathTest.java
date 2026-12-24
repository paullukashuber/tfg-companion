package dev.tfgcompanion.live;

import dev.tfgcompanion.live.AgePath.Age;
import dev.tfgcompanion.live.AgePath.Quest;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

class AgePathTest {
    // 1 rock, 2 forge and 3 saw lead to gate 10. 4 is optional. 21 needs the opening quest 20 and leads to gate 30.
    private static final Map<Long, Quest> BOOK = Map.of(1L, quest(), 2L, quest(1), 3L, quest(1), 4L, new Quest(true, List.of()), 10L, quest(2, 3, 4),
            20L, quest(), 21L, quest(20, 3, 99), 22L, quest(4), 30L, quest(21, 22));
    private static final List<Age> AGES = List.of(new Age(0, 0, 1), new Age(10, 20, 20), new Age(30, 0, 30));

    private static Quest quest(long... needs) {
        return new Quest(false, java.util.Arrays.stream(needs).boxed().toList());
    }

    private static List<Long> left(Long... done) {
        return AgePath.remaining(AGES, BOOK, Set.of(done));
    }

    @Test
    void listsEverythingOnceInOrderWithoutOptional() {
        assertEquals(List.of(1L, 2L, 3L, 10L), left());
    }

    @Test
    void aFinishedQuestTakesItsWayThereWithIt() {
        assertEquals(List.of(1L, 3L, 10L), left(2L));
        assertEquals(List.of(10L), left(2L, 3L));
    }

    @Test
    void theOpeningQuestIsEnoughToBeInAnAge() {
        assertEquals(1, AgePath.current(AGES, Set.of(20L)));
        // 3 was never ticked off, but it lies before the age, and so does the opening quest once the gate is done.
        // 99 is not in the book. 4 is optional, but all that 22 needs.
        assertEquals(List.of(21L, 4L, 22L, 30L), left(20L));
        assertEquals(List.of(21L, 4L, 22L, 30L), left(10L));
    }

    @Test
    void theLastAgeHasNothingLeft() {
        assertEquals(2, AgePath.current(AGES, Set.of(30L)));
        assertEquals(List.of(), left(30L));
    }
}
