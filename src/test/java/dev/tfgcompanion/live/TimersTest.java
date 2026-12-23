package dev.tfgcompanion.live;

import com.google.gson.JsonObject;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class TimersTest {
    private static final String KEY = "w|1,2,3";
    private final List<JsonObject> told = new ArrayList<>();

    private static Timers.Reading reading(String kind, long end, boolean done) {
        return new Timers.Reading(kind, "x", null, 0, end, done, kind.equals("crop"), 2, List.of(new long[]{1, 2, 3}, new long[]{1, 2, 4}));
    }

    private static JsonObject started(String kind) { return Timers.add(new JsonObject(), "w", reading(kind, 1000, false), 10); }

    private static boolean ready(JsonObject t) { return t.getAsJsonObject(KEY).get("ready").getAsBoolean(); }

    @Test void onlyFollowsWhatIsStillRunning() {
        assertEquals(0, Timers.add(new JsonObject(), "w", reading("kiln", 1000, false), 1000).size());
        assertEquals(0, Timers.add(new JsonObject(), "w", reading("crop", 1000, true), 10).size());
        assertEquals(1, started("kiln").size());
    }

    @Test void isFoundByEveryBlock() {
        assertEquals(KEY, Timers.find(started("charcoal"), "w", 1, 2, 4));
        assertNull(Timers.find(started("charcoal"), "nether", 1, 2, 4));
        assertNull(Timers.find(started("charcoal"), "w", 1, 2, 5));
    }

    @Test void finishesOnceWhileAway() {
        final JsonObject t = started("kiln");
        assertSame(t, Timers.update(t, KEY, false, null, 999, told));
        final JsonObject done = Timers.update(t, KEY, false, null, 1000, told);
        assertTrue(ready(done));
        assertFalse(ready(t), "readers keep the old object");
        assertSame(done, Timers.update(done, KEY, false, null, 2000, told));
        assertSame(done, Timers.update(done, KEY, true, null, 2000, told));
        assertEquals(1, told.size());
    }

    @Test void cancelledIsForgotten() {
        assertEquals(0, Timers.update(started("barrel"), KEY, true, null, 500, told).size());
        assertTrue(told.isEmpty());
        assertTrue(ready(Timers.update(started("barrel"), KEY, true, null, 1000 - Timers.SLACK, told)), "a little early is finished");
    }

    @Test void barrelThatGoesOnIsToldAndFollowed() {
        final JsonObject t = Timers.update(started("barrel"), KEY, true, reading("barrel", 5000, false), 1001, told);
        assertEquals(1, told.size());
        assertFalse(ready(t));
        assertEquals(5000, t.getAsJsonObject(KEY).get("end").getAsLong());
    }

    @Test void matThatStartsOverInTheRainIsNotDone() {
        assertFalse(ready(Timers.update(started("drying"), KEY, true, reading("drying", 5000, false), 1001, told)));
        assertTrue(told.isEmpty());
    }

    @Test void cropsAreRipeWhenTheyLookIt() {
        JsonObject t = Timers.update(started("crop"), KEY, true, reading("crop", 900, false), 1500, told);
        assertFalse(ready(t));
        assertTrue(told.isEmpty());
        t = Timers.update(t, KEY, true, reading("crop", 1500, true), 1500, told);
        assertTrue(ready(t));
        assertEquals(1, told.size());
        assertEquals(0, Timers.update(t, KEY, true, null, 1600, told).size(), "harvested");
    }

    @Test void nothingNewIsNoChange() {
        // What a growing crop and an egg report later: the same end, but a start that is always now.
        for (String kind : new String[]{"crop", "egg"}) {
            JsonObject t = started(kind);
            for (long now = 20; now < 60; now += 10) {
                final Timers.Reading later = new Timers.Reading(kind, "x", null, now, 1000, false, kind.equals("crop"), 2, List.of(new long[]{1, 2, 3}, new long[]{1, 2, 4}));
                assertSame(t, Timers.update(t, KEY, true, later, now, told), kind);
            }
        }
        // Ripe crops and dry bricks report now as their end.
        for (String kind : new String[]{"crop", "bricks"}) {
            final JsonObject done = Timers.update(started(kind), KEY, true, reading(kind, 1500, true), 1500, told);
            assertTrue(ready(done));
            assertSame(done, Timers.update(done, KEY, true, reading(kind, 1510, true), 1510, told), kind);
        }
        assertEquals(2, told.size());
    }

    @Test void survivesSavingAndDropsDamage() {
        final JsonObject t = started("kiln");
        t.add("bad", new JsonObject());
        assertEquals(started("kiln"), Timers.load(t));
        assertFalse(Timers.view(started("kiln")).getAsJsonObject(KEY).has("cells"));
        assertTrue(started("kiln").getAsJsonObject(KEY).has("cells"));
    }

    @Test void growthSlowsDownWithoutNutrients() {
        final double day = 24000, rate = 1 / (24 * day), use = 1 / (12 * day);
        assertEquals(24, Growth.ticksLeft(0, 0, rate, use, .5) / day, .01);
        assertEquals(12, Growth.ticksLeft(0, 1, rate, use, .5) / day, .01);
        assertEquals(18, Growth.ticksLeft(0, .5, rate, use, .5) / day, .01);
        assertEquals(6, Growth.ticksLeft(.5, 1, rate, use, .5) / day, .01);
        assertEquals(0, Growth.ticksLeft(1, 0, rate, use, .5));
    }
}
