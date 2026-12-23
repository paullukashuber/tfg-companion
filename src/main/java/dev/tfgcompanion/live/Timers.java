package dev.tfgcompanion.live;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import org.jetbrains.annotations.Nullable;

import java.util.List;

/**
 * Things that finish by themselves, by "dimension|x,y,z". An entry has "kind", "name", maybe "item", "dim", "x", "y",
 * "z", "count", "start" and "end" in TFC calendar ticks, "about" if the end is an estimate, "ready" once it is over
 * (which is also when the player was told), and "cells", every block it covers.
 * <p>The calendar comes from the server and only moves while somebody plays, just like the devices themselves.
 * Every change returns a new object, so web threads can read the old one meanwhile. Free of Minecraft classes.
 */
public final class Timers {
    /** A device may stop a little before its end arrives here. Anything earlier was cancelled. */
    static final long SLACK = 100;
    static final int MAX = 200;

    /** What a device says about itself right now. Done means it is finished but still standing there, like ripe wheat. */
    public record Reading(String kind, String name, @Nullable String item, long start, long end, boolean done, boolean about, int count, List<long[]> cells) {
        /** Several parts of the same thing: finished when the last one is. */
        Reading plus(Reading other) {
            final java.util.ArrayList<long[]> all = new java.util.ArrayList<>(cells);
            all.addAll(other.cells);
            return new Reading(kind, name, item, Math.min(start, other.start), Math.max(end, other.end), done && other.done, about || other.about, count + other.count, all);
        }
    }

    private Timers() {}

    public static @Nullable String find(JsonObject timers, String dim, long x, long y, long z) {
        for (var e : timers.entrySet()) {
            final JsonObject t = e.getValue().getAsJsonObject();
            if (!t.get("dim").getAsString().equals(dim)) continue;
            for (JsonElement c : t.getAsJsonArray("cells")) {
                final JsonArray cell = c.getAsJsonArray();
                if (cell.get(0).getAsLong() == x && cell.get(1).getAsLong() == y && cell.get(2).getAsLong() == z) return e.getKey();
            }
        }
        return null;
    }

    /** Starts to follow something that is still running. */
    public static JsonObject add(JsonObject timers, String dim, Reading r, long now) {
        if (r.done || r.end <= now) return timers;
        final long[] at = r.cells.get(0);
        final JsonObject copy = shallow(timers);
        copy.add(dim + "|" + at[0] + "," + at[1] + "," + at[2], entry(dim, at, r, false));
        while (copy.size() > MAX) copy.remove(copy.keySet().iterator().next());
        return copy;
    }

    /**
     * Brings one entry up to date.
     *
     * @param loaded   whether the place can be seen right now; if not, only the clock counts
     * @param reading  what is there, null if nothing is running any more
     * @param finished gets the entry if it finished just now
     */
    public static JsonObject update(JsonObject timers, String key, boolean loaded, @Nullable Reading reading, long now, List<JsonObject> finished) {
        final JsonObject old = timers.getAsJsonObject(key);
        final boolean wasReady = old.get("ready").getAsBoolean(), over = old.get("end").getAsLong() <= now;
        final JsonObject next;
        if (!loaded) {
            if (wasReady || !over) return timers;
            next = old.deepCopy();
            next.addProperty("ready", true);
        } else if (reading == null) {
            // Gone. Crops have been harvested; a device that ended early was stopped or broken.
            if (old.get("kind").getAsString().equals("crop") || !wasReady && old.get("end").getAsLong() > now + SLACK) return remove(timers, key);
            if (wasReady) return timers;
            next = old.deepCopy();
            next.addProperty("ready", true);
        } else {
            final long[] at = {old.get("x").getAsLong(), old.get("y").getAsLong(), old.get("z").getAsLong()};
            // An estimate that has run out says nothing while the crop is standing there unripe.
            final boolean ready = reading.done || reading.end <= now && !reading.kind.equals("crop");
            // Finished is finished. The reading's times go on with the clock, which must not count as news.
            if (ready && wasReady) return timers;
            next = entry(old.get("dim").getAsString(), at, reading, ready);
            if (reading.about || reading.end == old.get("end").getAsLong()) next.add("start", old.get("start"));
            // The same barrel went straight on with something else. Other things only start over, as mats do in the rain.
            if (!ready && !wasReady && over && reading.kind.equals("barrel")) finished.add(old);
            if (next.equals(old)) return timers;
        }
        if (next.get("ready").getAsBoolean() && !wasReady) finished.add(next);
        final JsonObject copy = shallow(timers);
        copy.add(key, next);
        return copy;
    }

    public static JsonObject remove(JsonObject timers, String key) {
        if (!timers.has(key)) return timers;
        final JsonObject copy = shallow(timers);
        copy.remove(key);
        return copy;
    }

    /** Without the cells, which only matter here. */
    static JsonObject view(JsonObject timers) {
        final JsonObject out = new JsonObject();
        for (var e : timers.entrySet()) {
            final JsonObject copy = shallow(e.getValue().getAsJsonObject());
            copy.remove("cells");
            out.add(e.getKey(), copy);
        }
        return out;
    }

    /** What was saved, without damaged entries. */
    static JsonObject load(JsonObject saved) {
        final JsonObject out = new JsonObject();
        for (var e : saved.entrySet()) {
            try {
                final JsonObject t = e.getValue().getAsJsonObject();
                for (String s : new String[]{"kind", "name", "dim"}) t.get(s).getAsString();
                for (String n : new String[]{"x", "y", "z", "start", "end", "count"}) t.get(n).getAsLong();
                t.get("ready").getAsBoolean();
                if (t.getAsJsonArray("cells").isEmpty()) continue;
                for (JsonElement c : t.getAsJsonArray("cells")) for (int i = 0; i < 3; i++) c.getAsJsonArray().get(i).getAsLong();
                out.add(e.getKey(), t);
            } catch (RuntimeException ignored) { /* damaged */ }
        }
        return out;
    }

    private static JsonObject entry(String dim, long[] at, Reading r, boolean ready) {
        final JsonObject o = new JsonObject();
        o.addProperty("kind", r.kind);
        o.addProperty("name", r.name);
        if (r.item != null) o.addProperty("item", r.item);
        o.addProperty("dim", dim);
        o.addProperty("x", at[0]);
        o.addProperty("y", at[1]);
        o.addProperty("z", at[2]);
        o.addProperty("count", r.count);
        o.addProperty("start", r.start);
        o.addProperty("end", r.end);
        if (r.about) o.addProperty("about", true);
        o.addProperty("ready", ready);
        final JsonArray cells = new JsonArray();
        for (long[] c : r.cells) {
            final JsonArray cell = new JsonArray();
            for (long v : c) cell.add(v);
            cells.add(cell);
        }
        o.add("cells", cells);
        return o;
    }

    private static JsonObject shallow(JsonObject o) {
        final JsonObject copy = new JsonObject();
        o.entrySet().forEach(e -> copy.add(e.getKey(), e.getValue()));
        return copy;
    }
}
