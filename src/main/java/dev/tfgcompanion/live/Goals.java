package dev.tfgcompanion.live;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeSet;

/**
 * The pinned goals: {@code {"list": [goal], "shown": id or "all"}}. A goal has an id, a name, maybe the website's "plan"
 * text, and one of:
 * <ul>
 * <li>"items": [{"ids", "name", "count"}], a plain list to collect.
 * <li>"steps": [{"id", "name", "root"?, "base"?, "made"?, "in"?: [[step index, amount per batch]],
 *     "fluid"?, "special"?}], a crafting plan with
 *     the finished items first. Steps without "in" are raw materials. "base" is what the player had when pinning.
 *     Special items (a filled mold) look like plain ones by id, so they never count as owned.
 * </ul>
 * Every change returns a new object, so web threads can read the old one meanwhile. Free of Minecraft classes.
 */
public final class Goals {
    /** Shows every goal at once, added up. Goal ids never look like this, see {@link #add}. */
    public static final String ALL = "all";
    /** Comes before a fluid's id in the stock, because an item can have the same id. */
    static final String FLUID = "fluid|";
    private static final int MAX_GOALS = 30, MAX_ITEMS = 3000, MAX_TEXT = 20_000;

    private Goals() {}

    public static JsonObject empty() {
        final JsonObject o = new JsonObject();
        o.add("list", new JsonArray());
        o.addProperty("shown", "");
        return o;
    }

    /** The saved goals of a world. Before 0.2 there was a single one. Damaged entries are dropped. */
    static JsonObject load(JsonObject file) {
        JsonObject goals = empty();
        if (file.has("goals") && file.get("goals").isJsonObject()) {
            final JsonObject saved = file.getAsJsonObject("goals");
            if (saved.has("list") && saved.get("list").isJsonArray()) for (JsonElement e : saved.getAsJsonArray("list")) if (valid(e)) goals = add(goals, e.getAsJsonObject());
            if (saved.has("shown") && saved.get("shown").isJsonPrimitive()) goals = show(goals, saved.get("shown").getAsString());
        } else if (file.has("goal") && valid(file.get("goal"))) goals = add(goals, file.getAsJsonObject("goal"));
        return goals;
    }

    /** The HUD draws goals every frame, so nothing malformed may get in. */
    public static boolean valid(JsonElement element) {
        try {
            final JsonObject goal = element.getAsJsonObject();
            if (goal.get("name").getAsString().length() > 200 || goal.has("plan") && goal.get("plan").getAsString().length() > MAX_TEXT) return false;
            final boolean plan = goal.has("steps");
            final JsonArray rows = goal.getAsJsonArray(plan ? "steps" : "items");
            if (rows.isEmpty() || rows.size() > MAX_ITEMS) return false;
            for (int i = 0; i < rows.size(); i++) {
                final JsonObject row = rows.get(i).getAsJsonObject();
                row.get("name").getAsString();
                if (!plan) {
                    if (row.get("count").getAsInt() < 1 || row.getAsJsonArray("ids").isEmpty()) return false;
                    for (JsonElement id : row.getAsJsonArray("ids")) id.getAsString();
                    continue;
                }
                row.get("id").getAsString();
                if (number(row, "root") < 0 || number(row, "base") < 0) return false;
                if (!row.has("in")) continue;
                if (!(row.get("made").getAsDouble() > 0)) return false;
                // Inputs always come later in the list, so one pass from the top settles every amount.
                for (JsonElement e : row.getAsJsonArray("in")) {
                    final JsonArray in = e.getAsJsonArray();
                    if (in.get(0).getAsInt() <= i || in.get(0).getAsInt() >= rows.size() || !(in.get(1).getAsDouble() >= 0)) return false;
                }
            }
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /** Pins a goal and shows it. Pinning the same plan again replaces the old one. The oldest goal goes if there are too many. */
    public static JsonObject add(JsonObject goals, JsonObject goal) {
        final String id = "g:" + goal.get("name").getAsString() + (goal.has("plan") ? "|" + goal.get("plan").getAsString() : "");
        final JsonObject entry = goal.deepCopy();
        entry.addProperty("id", id);
        final JsonArray list = new JsonArray();
        boolean replaced = false;
        for (JsonElement e : goals.getAsJsonArray("list")) {
            final boolean same = id(e).equals(id);
            list.add(same ? entry : e);
            replaced |= same;
        }
        if (!replaced) list.add(entry);
        if (list.size() > MAX_GOALS) list.remove(0);
        return of(list, id);
    }

    public static JsonObject remove(JsonObject goals, String id) {
        final JsonArray list = new JsonArray();
        for (JsonElement e : goals.getAsJsonArray("list")) if (!id(e).equals(id)) list.add(e);
        return of(list, goals.get("shown").getAsString());
    }

    public static JsonObject show(JsonObject goals, String id) {
        return of(goals.getAsJsonArray("list"), id);
    }

    /** The goal after the shown one. After the last comes the sum of all, then the first again. */
    public static JsonObject next(JsonObject goals) {
        final JsonArray list = goals.getAsJsonArray("list");
        final String shown = goals.get("shown").getAsString();
        int at = -1;
        for (int i = 0; i < list.size(); i++) if (id(list.get(i)).equals(shown)) at = i;
        return of(list, at + 1 < list.size() ? id(list.get(at + 1)) : ALL);
    }

    /**
     * What to show: "list" with id, name, plan and progress of each goal, "shown", and for the shown one "items" with
     * count and have, plus "todo", the parts still to craft, first things first, with "now", how many the stock allows at once, and "fluids",
     * raw materials in mB that are listed apart, and "made", crafted parts that are already there. With all shown there is no "name", and goals share one stock, so nothing is counted twice.
     */
    public static JsonObject view(JsonObject goals, Map<String, Integer> stock) {
        final JsonArray list = goals.getAsJsonArray("list"), out = new JsonArray();
        final String shown = goals.get("shown").getAsString();
        final JsonObject o = new JsonObject();
        o.add("list", out);
        o.addProperty("shown", shown);
        final Map<String, Row> all = new LinkedHashMap<>();
        final Map<String, Row> todo = new LinkedHashMap<>(), fluids = new LinkedHashMap<>(), made = new LinkedHashMap<>();
        final Map<String, Integer> shared = new HashMap<>(stock);
        for (JsonElement e : list) {
            final JsonObject goal = e.getAsJsonObject();
            final Map<String, Row> rows = new LinkedHashMap<>();
            collect(goal, new HashMap<>(stock), rows, id(goal).equals(shown) ? todo : new HashMap<>(), id(goal).equals(shown) ? fluids : new HashMap<>(), id(goal).equals(shown) ? made : new HashMap<>());
            final JsonObject entry = new JsonObject();
            for (String key : new String[]{"id", "name", "plan"}) if (goal.has(key)) entry.add(key, goal.get(key));
            entry.addProperty("total", rows.size());
            entry.addProperty("done", rows.values().stream().filter(r -> r.have >= r.count).count());
            out.add(entry);
            if (shown.equals(ALL)) collect(goal, shared, all, todo, fluids, made);
            else if (id(goal).equals(shown)) {
                o.add("name", goal.get("name"));
                o.add("items", json(rows));
            }
        }
        if (shown.equals(ALL)) o.add("items", json(all));
        if (o.has("items")) {
            // Plans list the finished item first; work starts at the other end.
            final JsonArray last = json(todo), order = new JsonArray();
            for (int i = last.size() - 1; i >= 0; i--) order.add(last.get(i));
            o.add("todo", order);
            o.add("made", json(made));
            final JsonArray tanks = json(fluids);
            for (JsonElement e : tanks) e.getAsJsonObject().addProperty("fluid", true);
            o.add("fluids", tanks);
        }
        return o;
    }

    private static final class Row {
        final JsonArray ids;
        final String name;
        long count, have, now;

        Row(JsonArray ids, String name) {
            this.ids = ids;
            this.name = name;
        }
    }

    private static JsonArray json(Map<String, Row> rows) {
        final JsonArray items = new JsonArray();
        for (Row row : rows.values()) {
            final JsonObject o = new JsonObject();
            o.add("ids", row.ids);
            o.addProperty("name", row.name);
            o.addProperty("count", (int) Math.min(Integer.MAX_VALUE, row.count));
            o.addProperty("have", (int) Math.min(Integer.MAX_VALUE, row.have));
            if (row.now > 0) o.addProperty("now", (int) Math.min(Integer.MAX_VALUE, row.now));
            items.add(o);
        }
        return items;
    }

    /** Adds what a goal needs to {@code rows}, what has to be crafted to {@code todo}, and takes what is there out of {@code stock}. */
    private static void collect(JsonObject goal, Map<String, Integer> stock, Map<String, Row> rows, Map<String, Row> todo, Map<String, Row> fluids, Map<String, Row> made) {
        if (!goal.has("steps")) {
            for (JsonElement e : goal.getAsJsonArray("items")) {
                final JsonObject item = e.getAsJsonObject();
                final JsonArray ids = item.getAsJsonArray("ids");
                final long count = item.get("count").getAsInt();
                long have = 0;
                for (JsonElement id : ids) have += take(stock, id.getAsString(), count - have, 0);
                add(rows, ids, item.get("name").getAsString(), count, have);
            }
            return;
        }
        final JsonArray steps = goal.getAsJsonArray("steps");
        final double[] need = new double[steps.size()], got = new double[need.length], open = new double[need.length];
        final Row[] parts = new Row[need.length];
        for (int i = 0; i < need.length; i++) {
            final JsonObject step = steps.get(i).getAsJsonObject();
            final long wanted = (long) Math.ceil(need[i] + number(step, "root") - 1e-6);
            if (wanted <= 0) continue;
            final boolean fluid = step.has("fluid");
            final long have = step.has("special") ? 0 : take(stock, (fluid ? FLUID : "") + step.get("id").getAsString(), wanted, number(step, "base"));
            got[i] = have;
            final JsonArray ids = new JsonArray();
            ids.add(step.get("id"));
            if (!step.has("in")) {
                add(fluid ? fluids : rows, ids, step.get("name").getAsString(), wanted, have);
                continue;
            }
            if (have > 0 && !fluid && number(step, "root") == 0) add(made, ids, step.get("name").getAsString(), wanted, have);
            if (wanted > have && !fluid) parts[i] = add(todo, ids, step.get("name").getAsString(), wanted, have);
            open[i] = wanted - have;
            final double batches = Math.ceil((wanted - have) / step.get("made").getAsDouble() - 1e-6);
            for (JsonElement e : step.getAsJsonArray("in")) need[e.getAsJsonArray().get(0).getAsInt()] += e.getAsJsonArray().get(1).getAsDouble() * batches;
        }
        craftable(steps, got, open, parts);
    }

    /** Works out "now" of each part, those made first coming first. What one of them takes is gone for the next. */
    private static void craftable(JsonArray steps, double[] got, double[] open, Row[] parts) {
        for (int i = parts.length - 1; i >= 0; i--) {
            if (parts[i] == null) continue;
            final JsonObject step = steps.get(i).getAsJsonObject();
            final double made = step.get("made").getAsDouble();
            // The same part can sit in several slots.
            final Map<Integer, Double> inputs = new HashMap<>();
            for (JsonElement e : step.getAsJsonArray("in")) inputs.merge(e.getAsJsonArray().get(0).getAsInt(), e.getAsJsonArray().get(1).getAsDouble(), Double::sum);
            double batches = Math.ceil(open[i] / made - 1e-6);
            for (var in : inputs.entrySet()) if (in.getValue() > 0) batches = Math.min(batches, Math.floor(got[in.getKey()] / in.getValue() + 1e-6));
            for (var in : inputs.entrySet()) got[in.getKey()] -= in.getValue() * batches;
            parts[i].now += (long) Math.min(open[i], Math.floor(batches * made + 1e-6));
        }
    }

    private static Row add(Map<String, Row> rows, JsonArray ids, String name, long count, long have) {
        final TreeSet<String> key = new TreeSet<>();
        for (JsonElement id : ids) key.add(id.getAsString());
        final Row row = rows.computeIfAbsent(String.join(",", key), k -> new Row(ids, name));
        row.count += count;
        row.have += have;
        return row;
    }

    /** Takes up to {@code wanted} of an item but leaves {@code keep}. */
    private static long take(Map<String, Integer> stock, String id, long wanted, long keep) {
        final int there = stock.getOrDefault(id, 0);
        final long taken = Math.max(0, Math.min(wanted, there - keep));
        if (taken > 0) stock.put(id, (int) (there - taken));
        return taken;
    }

    private static long number(JsonObject o, String key) { return o.has(key) ? o.get(key).getAsLong() : 0; }

    private static String id(JsonElement goal) { return goal.getAsJsonObject().get("id").getAsString(); }

    /** Keeps "shown" pointing at something that exists; the sum only makes sense for two or more. */
    private static JsonObject of(JsonArray list, String shown) {
        boolean known = shown.equals(ALL) && list.size() > 1;
        for (JsonElement e : list) known |= id(e).equals(shown);
        final JsonObject o = new JsonObject();
        o.add("list", list);
        o.addProperty("shown", known ? shown : list.isEmpty() ? "" : id(list.get(list.size() - 1)));
        return o;
    }
}
