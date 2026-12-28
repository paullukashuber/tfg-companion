package dev.tfgcompanion.live;

import com.google.gson.JsonObject;
import org.jetbrains.annotations.Nullable;

/**
 * Names players give their containers. The own name takes the place of "name", so everything that shows containers has it,
 * and "block" keeps what the game calls it. Free of Minecraft classes.
 */
public final class ContainerNames {
    static final int MAX = 40;

    private ContainerNames() {}

    /** Returns a new object, as web threads may be reading the old one. An empty name gives the game's name back. */
    public static JsonObject rename(JsonObject containers, String key, String name) {
        if (!containers.has(key)) return containers;
        final JsonObject copy = new JsonObject(), entry = containers.getAsJsonObject(key).deepCopy();
        containers.entrySet().forEach(e -> copy.add(e.getKey(), e.getValue()));
        final String text = name.strip(), block = entry.get(entry.has("block") ? "block" : "name").getAsString();
        entry.remove("block");
        entry.addProperty("name", text.isEmpty() ? block : text.substring(0, Math.min(MAX, text.length())));
        if (!text.isEmpty()) entry.addProperty("block", block);
        copy.add(key, entry);
        return copy;
    }

    /** A container that was opened again is written anew, but keeps its own name. */
    static void keep(JsonObject entry, @Nullable JsonObject old) {
        if (old == null || !old.has("block")) return;
        entry.add("block", entry.get("name"));
        entry.add("name", old.get("name"));
    }

    /** Both halves of a double chest hold the same, so they become one entry at {@code to}: what was seen last, under the own name either had. */
    static JsonObject join(JsonObject containers, String from, String to, int x, int y, int z) {
        if (!containers.has(from)) return containers;
        final JsonObject half = containers.getAsJsonObject(from), home = containers.getAsJsonObject(to), copy = new JsonObject();
        final boolean newer = home == null || half.get("seen").getAsLong() > home.get("seen").getAsLong();
        final JsonObject entry = (newer ? half : home).deepCopy(), other = newer ? home : half;
        if (!entry.has("block")) keep(entry, other);
        entry.addProperty("x", x);
        entry.addProperty("y", y);
        entry.addProperty("z", z);
        containers.entrySet().forEach(e -> { if (!e.getKey().equals(from)) copy.add(e.getKey(), e.getValue()); });
        copy.add(to, entry);
        return copy;
    }
}
