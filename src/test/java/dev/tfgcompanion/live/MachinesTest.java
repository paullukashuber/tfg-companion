package dev.tfgcompanion.live;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class MachinesTest {
    private static final String KEY = "d|1,2,3";
    private final List<JsonObject> told = new ArrayList<>();
    private JsonObject machines = Machines.add(new JsonObject(), "Macerator", "gtceu:lv_macerator", "d", 1, 2, 3);

    private String step(boolean off, int idle, String reason) {
        machines = Machines.update(machines, KEY, off, idle, reason, told);
        return machines.getAsJsonObject(KEY).get("state").getAsString();
    }

    @Test
    void tellsOncePerStopAndIgnoresShortBreaks() {
        assertEquals("idle", step(false, 5000, null), "has never run, so it cannot have stopped");
        assertEquals("running", step(false, 0, null));
        assertEquals("running", step(false, Machines.PATIENCE - 1, null));
        assertEquals("running", step(false, 0, null));
        assertTrue(told.isEmpty());
        assertEquals("stopped", step(false, Machines.PATIENCE, "No power"));
        assertEquals("No power", told.get(0).get("reason").getAsString());
        final JsonObject before = machines;
        assertEquals("stopped", step(false, 9999, "Other"));
        assertSame(before, machines);
        assertEquals(1, told.size());
        assertEquals("running", step(false, 0, null));
        assertFalse(machines.getAsJsonObject(KEY).has("reason"));
        step(false, Machines.PATIENCE, null);
        assertEquals(2, told.size());
    }

    @Test
    void switchedOffIsNoNews() {
        step(false, 0, null);
        assertEquals("off", step(true, 9999, null));
        assertEquals("idle", step(false, 9999, null));
        assertTrue(told.isEmpty());
    }

    @Test
    void removesAndDropsDamage() {
        assertEquals(machines, Machines.load(machines));
        assertEquals(0, Machines.load(JsonParser.parseString("{\"a\":7,\"b\":{\"name\":\"x\"}}").getAsJsonObject()).size());
        assertEquals(0, Machines.remove(machines, KEY).size());
        assertSame(machines, Machines.remove(machines, "other"));
        assertEquals(1, machines.size());
    }
}
