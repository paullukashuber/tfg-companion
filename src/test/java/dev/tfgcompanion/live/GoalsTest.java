package dev.tfgcompanion.live;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.junit.jupiter.api.Test;

import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

class GoalsTest {
    private static JsonObject json(String s) { return JsonParser.parseString(s.replace('\'', '"')).getAsJsonObject(); }
    private static JsonObject goal(String name, String id, int count) {
        return json("{'name':'" + name + "','plan':'" + name + "*1','items':[{'ids':['" + id + "'],'name':'" + id + "','count':" + count + "},{'ids':['x:" + name + "'],'name':'own','count':1}]}");
    }
    private static String shown(JsonObject goals) {
        final JsonObject v = Goals.view(goals, Map.of());
        return !v.has("items") ? null : v.has("name") ? v.get("name").getAsString() : "All";
    }
    /** "id have/count" of every row. */
    private static String rows(JsonObject goals, Map<String, Integer> stock) {
        final StringBuilder s = new StringBuilder();
        for (var e : Goals.view(goals, stock).getAsJsonArray("items")) {
            final JsonObject r = e.getAsJsonObject();
            s.append(r.getAsJsonArray("ids").get(0).getAsString()).append(' ').append(r.get("have")).append('/').append(r.get("count")).append("; ");
        }
        return s.toString().trim();
    }
    private static JsonObject pour(String name) {
        return json("{'name':'" + name + "','steps':[{'id':'m:" + name + "','name':'P','root':1,'made':1,'in':[[1,144]]},{'id':'m:metal','name':'Metal','fluid':true}]}");
    }
    /** Two plates per machine, one ingot per plate. */
    private static JsonObject machine(String name, int count, int base) {
        return json("{'name':'" + name + "','plan':'x','steps':[{'id':'m:" + name + "','name':'M','root':" + count + ",'base':" + base + ",'made':1,'in':[[1,2]]},{'id':'m:plate','name':'Plate','made':1,'in':[[2,1]]},{'id':'m:ingot','name':'Ingot'}]}");
    }

    @Test
    void addsReplacesShowsAndRemoves() {
        JsonObject g = Goals.add(Goals.add(Goals.empty(), goal("a", "m:iron", 3)), goal("b", "m:iron", 4));
        assertEquals("b", shown(g));
        g = Goals.add(g, goal("a", "m:iron", 9));
        assertEquals(2, g.getAsJsonArray("list").size(), "same plan replaces");
        assertEquals("a", shown(g));
        g = Goals.next(g);
        assertEquals("b", shown(g));
        g = Goals.next(g);
        assertEquals("All", shown(g));
        assertEquals("m:iron 5/13; x:a 0/1; x:b 0/1;", rows(g, Map.of("m:iron", 5)));
        assertEquals("a", shown(Goals.next(g)));
        g = Goals.remove(g, "g:b|b*1");
        assertEquals("a", shown(g), "the sum of one goal is that goal");
        assertNull(shown(Goals.remove(g, "g:a|a*1")));
        assertNull(shown(Goals.next(Goals.empty())));
    }

    @Test
    void plansFollowTheStock() {
        final JsonObject g = Goals.add(Goals.empty(), machine("a", 3, 1));
        assertEquals("m:ingot 0/6;", rows(g, Map.of()));
        assertEquals("m:ingot 1/2;", rows(g, Map.of("m:plate", 4, "m:ingot", 1)), "made plates need no ingots");
        final var todo = Goals.view(g, Map.of("m:plate", 4)).getAsJsonArray("todo");
        assertEquals(2, todo.size());
        assertEquals("Plate", todo.get(0).getAsJsonObject().get("name").getAsString(), "parts before the machine");
        assertEquals(1, Goals.view(g, Map.of("m:plate", 6)).getAsJsonArray("todo").size(), "only the machine is left");
        assertEquals("m:ingot 0/6;", rows(g, Map.of("m:a", 1)), "owned before pinning");
        assertEquals("m:ingot 0/2;", rows(g, Map.of("m:a", 3)));
        assertEquals("", rows(g, Map.of("m:a", 4)), "all made");
    }

    @Test
    void fluidsAreCountedApartAndSpecialItemsNever() {
        // Head from a filled mold, which takes 144 mB of metal (one ingot) and an empty mold with the same id.
        final JsonObject g = Goals.add(Goals.empty(), json("{'name':'head','steps':[{'id':'m:head','name':'Head','root':1,'made':1,'in':[[1,1]]},{'id':'m:mold','name':'Filled','special':true,'made':1,'in':[[2,144],[3,1]]},{'id':'m:metal','name':'Metal','fluid':true,'made':144,'in':[[4,1]]},{'id':'m:mold','name':'Mold'},{'id':'m:ingot','name':'Ingot'}]}"));
        assertEquals("m:mold 1/1; m:ingot 0/1;", rows(g, Map.of("m:mold", 1, "m:metal", 999)));
        assertEquals(2, Goals.view(g, Map.of("m:mold", 1)).getAsJsonArray("todo").size(), "filled mold and head, not the metal");
        final JsonObject raw = Goals.view(Goals.add(Goals.empty(), json("{'name':'h','steps':[{'id':'m:head','name':'Head','root':2,'made':1,'in':[[1,144]]},{'id':'m:metal','name':'Metal','fluid':true}]}")), Map.of());
        assertEquals(0, raw.getAsJsonArray("items").size());
        assertEquals(288, raw.getAsJsonArray("fluids").get(0).getAsJsonObject().get("count").getAsInt());
        assertEquals("m:mold 1/1; m:ingot 0/1;", rows(g, Map.of("m:mold", 1, "fluid|m:metal", 100)), "too little metal still takes a whole batch");
        assertEquals("m:mold 1/1;", rows(g, Map.of("m:mold", 1, "fluid|m:metal", 144)), "metal in a tank needs no ingot");
        final JsonObject two = Goals.show(Goals.add(Goals.add(Goals.empty(), pour("a")), pour("b")), Goals.ALL);
        final JsonObject tank = Goals.view(two, Map.of("fluid|m:metal", 200)).getAsJsonArray("fluids").get(0).getAsJsonObject();
        assertEquals("200/288", tank.get("have") + "/" + tank.get("count"), "two goals share one tank");
    }

    @Test
    void allGoalsShareOneStock() {
        final JsonObject g = Goals.show(Goals.add(Goals.add(Goals.empty(), machine("a", 1, 0)), machine("b", 1, 0)), Goals.ALL);
        final String before = g.toString();
        assertEquals("m:ingot 0/2;", rows(g, Map.of("m:plate", 2)), "both goals want the same two plates");
        assertEquals("m:ingot 3/4;", rows(g, Map.of("m:ingot", 3)));
        assertEquals(before, g.toString());
    }

    @Test
    void readsOldFilesAndDropsDamage() {
        assertEquals("a", shown(Goals.load(json("{'goal':" + goal("a", "m:iron", 1) + "}"))));
        assertNull(shown(Goals.load(json("{'goal':{'name':'x'}}"))));
        assertNull(shown(Goals.load(json("{}"))));
        final JsonObject saved = Goals.show(Goals.add(Goals.add(Goals.empty(), goal("a", "m:iron", 3)), goal("b", "m:iron", 4)), Goals.ALL);
        final JsonObject file = new JsonObject();
        file.add("goals", saved);
        assertEquals(saved, Goals.load(file));
        file.getAsJsonObject("goals").getAsJsonArray("list").add(7);
        assertEquals(2, Goals.load(file).getAsJsonArray("list").size());
    }

    @Test
    void rejectsMalformed() {
        assertTrue(Goals.valid(goal("a", "m:iron", 1)));
        assertTrue(Goals.valid(machine("a", 1, 0)));
        for (String bad : new String[]{"{}", "{'name':'x','items':[]}", "{'name':'x','items':[{'ids':[],'name':'y','count':1}]}", "{'name':'x','items':[{'ids':['a'],'name':'y','count':0}]}", "{'name':'x','steps':[{'id':'a','name':'a','root':1,'made':1,'in':[[0,1]]}]}", "{'name':'x','steps':[{'id':'a','name':'a','made':0,'in':[]}]}", "{'name':{},'items':[{'ids':['a'],'name':'y','count':1}]}"}) assertFalse(Goals.valid(json(bad)), bad);
    }

    /** "name now/missing" of every part still to craft. */
    private static String now(JsonObject goals, Map<String, Integer> stock) {
        final StringBuilder s = new StringBuilder();
        for (var e : Goals.view(goals, stock).getAsJsonArray("todo")) {
            final JsonObject r = e.getAsJsonObject();
            s.append(r.get("name").getAsString()).append(' ').append(r.has("now") ? r.get("now").getAsInt() : 0).append('/').append(r.get("count").getAsInt() - r.get("have").getAsInt()).append("; ");
        }
        return s.toString().trim();
    }

    @Test
    void namesPartsThatAreAlreadyMade() {
        final JsonObject g = Goals.add(Goals.empty(), machine("a", 3, 0));
        assertEquals(0, Goals.view(g, Map.of("m:ingot", 9)).getAsJsonArray("made").size(), "raw materials are listed anyway");
        final JsonObject plate = Goals.view(g, Map.of("m:plate", 50)).getAsJsonArray("made").get(0).getAsJsonObject();
        assertEquals("Plate", plate.get("name").getAsString());
        assertEquals(6, plate.get("have").getAsInt(), "also when none has to be crafted any more");
        assertEquals(0, Goals.view(g, Map.of("m:m", 1)).getAsJsonArray("made").size(), "what the goal is for stays where it is");
    }

    @Test
    void saysWhatCanBeCraftedNow() {
        final JsonObject g = Goals.add(Goals.empty(), machine("a", 3, 0));
        assertEquals("Plate 0/6; M 0/3;", now(g, Map.of()));
        assertEquals("Plate 1/2; M 2/3;", now(g, Map.of("m:plate", 4, "m:ingot", 1)));
        final JsonObject shared = Goals.add(Goals.empty(), json("{'name':'s','steps':[{'id':'m:x','name':'X','root':1,'made':1,'in':[[1,1],[2,1]]},{'id':'m:bolt','name':'Bolt','made':4,'in':[[3,1]]},{'id':'m:rod','name':'Rod','made':1,'in':[[3,1]]},{'id':'m:ingot','name':'Ingot'}]}"));
        assertEquals("Rod 1/1; Bolt 0/1; X 0/1;", now(shared, Map.of("m:ingot", 1)), "one ingot is promised once");
        assertEquals("Rod 1/1; Bolt 1/1; X 0/1;", now(shared, Map.of("m:ingot", 2)), "a batch of four, but only one is needed");
        assertEquals("Bolt 3/3;", now(Goals.add(Goals.empty(), json("{'name':'b','steps':[{'id':'m:bolt','name':'Bolt','root':3,'made':4,'in':[[1,1]]},{'id':'m:ingot','name':'Ingot'}]}")), Map.of("m:ingot", 1)), "never more than needed");
        assertEquals("X 0/1;", now(Goals.add(Goals.empty(), json("{'name':'t','steps':[{'id':'m:x','name':'X','root':1,'made':1,'in':[[1,1],[1,1]]},{'id':'m:rod','name':'Rod'}]}")), Map.of("m:rod", 1)), "the same part in two slots");
        assertEquals("P 0/1;", now(Goals.add(Goals.empty(), pour("a")), Map.of("fluid|m:metal", 100)));
        assertEquals("P 1/1;", now(Goals.add(Goals.empty(), pour("a")), Map.of("fluid|m:metal", 144)));
        final JsonObject all = Goals.show(Goals.add(Goals.add(Goals.empty(), machine("a", 1, 0)), machine("b", 1, 0)), Goals.ALL);
        assertTrue(now(all, Map.of("m:ingot", 3)).contains("Plate 3/4;"), "goals share one stock");
    }
}
