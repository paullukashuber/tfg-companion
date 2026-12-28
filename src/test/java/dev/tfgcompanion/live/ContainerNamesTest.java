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

    @Test
    void refusesNonsense() {
        final JsonObject containers = new JsonObject();
        assertSame(containers, ContainerNames.rename(containers, KEY, "Ores"), "never seen");
        containers.add(KEY, chest("Chest"));
        assertEquals(ContainerNames.MAX, only(ContainerNames.rename(containers, KEY, "x".repeat(500))).get("name").getAsString().length());
    }
}
