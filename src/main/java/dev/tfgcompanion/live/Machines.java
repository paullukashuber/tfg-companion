package dev.tfgcompanion.live;

import com.google.gson.JsonObject;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/**
 * Machines the player wants to hear about, by "dimension|x,y,z". An entry has "name", "item", "dim", "x", "y", "z",
 * "state", and maybe "reason" while it is stopped.
 * Every change returns a new object, so web threads can read the old one meanwhile. Free of Minecraft classes.
 */
public final class Machines {
    /** Ticks without work before a machine counts as stopped. Many pause between two batches. */
    static final int PATIENCE = 600;
    /** Idle has not run since it is watched. Off was switched off, by the player or their automation, which is no news. */
    static final String RUNNING = "running", STOPPED = "stopped", IDLE = "idle", OFF = "off";

    private Machines() {}

    static String key(String dim, int x, int y, int z) { return dim + "|" + x + "," + y + "," + z; }

    static JsonObject add(JsonObject machines, String name, String item, String dim, int x, int y, int z) {
        final JsonObject entry = new JsonObject();
        entry.addProperty("name", name);
        entry.addProperty("item", item);
        entry.addProperty("dim", dim);
        entry.addProperty("x", x);
        entry.addProperty("y", y);
        entry.addProperty("z", z);
        entry.addProperty("state", IDLE);
        return with(machines, key(dim, x, y, z), entry);
    }

    public static JsonObject remove(JsonObject machines, String key) {
        return machines.has(key) ? with(machines, key, null) : machines;
    }

    /**
     * Brings one entry up to date.
     *
     * @param idle    ticks since it was last seen working, 0 if it is working now
     * @param reason  what keeps it from working, if it says so
     * @param stopped gets the entry if it counts as stopped from now on
     */
    static JsonObject update(JsonObject machines, String key, boolean off, int idle, @Nullable String reason, List<JsonObject> stopped) {
        final JsonObject old = machines.getAsJsonObject(key);
        final String was = old.get("state").getAsString();
        final String now = off ? OFF : idle == 0 ? RUNNING : was.equals(RUNNING) && idle >= PATIENCE ? STOPPED : was.equals(OFF) ? IDLE : was;
        if (now.equals(was)) return machines;
        final JsonObject next = old.deepCopy();
        next.addProperty("state", now);
        next.remove("reason");
        if (now.equals(STOPPED)) {
            if (reason != null) next.addProperty("reason", reason);
            stopped.add(next);
        }
        return with(machines, key, next);
    }

    /** What was saved, without damaged entries. */
    static JsonObject load(JsonObject saved) {
        final JsonObject out = new JsonObject();
        for (var e : saved.entrySet()) {
            try {
                final JsonObject m = e.getValue().getAsJsonObject();
                for (String s : new String[]{"name", "item", "dim", "state"}) m.get(s).getAsString();
                for (String n : new String[]{"x", "y", "z"}) m.get(n).getAsInt();
                out.add(e.getKey(), m);
            } catch (RuntimeException ignored) { /* damaged */ }
        }
        return out;
    }

    private static JsonObject with(JsonObject machines, String key, @Nullable JsonObject entry) {
        final JsonObject copy = new JsonObject();
        machines.entrySet().forEach(e -> copy.add(e.getKey(), e.getValue()));
        if (entry == null) copy.remove(key); else copy.add(key, entry);
        return copy;
    }
}
