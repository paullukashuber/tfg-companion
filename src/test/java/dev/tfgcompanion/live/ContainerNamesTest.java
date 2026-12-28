package dev.tfgcompanion.live;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

class ContainerNamesTest {
    private static final String KEY = "d|1,2,3";
    private static JsonObject chest(String title) { return JsonParser.parseString("{\"name\":\"" + title + "\",\"items\":{}}").getAsJsonObject(); }
    private static JsonObject only(JsonObject containers) { return containers.getAsJsonObject(KEY); }

    @Test
    void aNameStaysUntilItIsTakenAway() {
        final JsonObject before = new JsonObject();
        before.add(KEY, chest("Chest"));
        final JsonObject named = ContainerNames.rename(before, KEY, "  Ores \n");
        assertEquals("Ores", only(named).get("name").getAsString());
        assertEquals("Chest", only(before).get("name").getAsString(), "web threads may still read the old one");

        final JsonObject reopened = chest("Large Chest");
        ContainerNames.keep(reopened, only(named));
        assertEquals("Ores", reopened.get("name").getAsString(), "opened again");
        assertEquals("Large Chest", reopened.get("block").getAsString());

        final JsonObject again = ContainerNames.rename(ContainerNames.rename(named, KEY, "Metals"), KEY, " ");
        assertEquals(chest("Chest"), only(again), "no name of its own any more");
        final JsonObject plain = chest("Chest");
        ContainerNames.keep(plain, only(before));
        ContainerNames.keep(plain, null);
        assertEquals(chest("Chest"), plain);
    }

    /** A double chest that was opened at both ends, when each half still counted on its own. */
    @Test
    void aDoubleChestCountsOnce() {
        final JsonObject before = JsonParser.parseString("{\"d|1,2,3\":{\"name\":\"Ores\",\"block\":\"Chest\",\"x\":1,\"y\":2,\"z\":3,\"seen\":5,\"items\":{\"tin\":9}},\"d|2,2,3\":{\"name\":\"Chest\",\"x\":2,\"y\":2,\"z\":3,\"seen\":8,\"items\":{\"tin\":4}}}").getAsJsonObject();
        final JsonObject newer = ContainerNames.join(before, "d|2,2,3", KEY, 1, 2, 3);
        assertEquals(2, before.size(), "web threads may still read the old one");
        assertEquals(1, newer.size());
        assertEquals("{\"tin\":4}", only(newer).get("items").toString(), "what was seen last");
        assertEquals("Ores", only(newer).get("name").getAsString());
        assertEquals("Chest", only(newer).get("block").getAsString());
        assertEquals(1, only(newer).get("x").getAsInt());

        final JsonObject older = ContainerNames.join(before, KEY, "d|2,2,3", 2, 2, 3).getAsJsonObject("d|2,2,3");
        assertEquals("{\"tin\":4}", older.get("items").toString());
        assertEquals("Ores", older.get("name").getAsString(), "the name survives from either half");

        before.remove(KEY);
        final JsonObject moved = ContainerNames.join(before, "d|2,2,3", KEY, 1, 2, 3);
        assertEquals("{\"tin\":4}", only(moved).get("items").toString());
        assertEquals(1, only(moved).get("x").getAsInt());
        assertSame(moved, ContainerNames.join(moved, "d|2,2,3", KEY, 1, 2, 3), "nothing left to do");
    }

    @Test
    void refusesNonsense() {
        final JsonObject containers = new JsonObject();
        assertSame(containers, ContainerNames.rename(containers, KEY, "Ores"), "never seen");
        containers.add(KEY, chest("Chest"));
        assertEquals(ContainerNames.MAX, only(ContainerNames.rename(containers, KEY, "x".repeat(500))).get("name").getAsString().length());
    }
}
