package dev.tfgcompanion.live;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.ftb.mods.ftbquests.client.ClientQuestFile;
import dev.ftb.mods.ftbquests.quest.Quest;
import dev.ftb.mods.ftbquests.quest.QuestObject;
import dev.ftb.mods.ftbquests.quest.QuestObjectBase;
import dev.ftb.mods.ftbquests.quest.TeamData;
import dev.ftb.mods.ftbquests.quest.task.CheckmarkTask;
import dev.ftb.mods.ftbquests.quest.task.ItemTask;
import dev.ftb.mods.ftbquests.quest.task.Task;
import net.minecraft.ChatFormatting;
import net.minecraft.world.item.ItemStack;
import net.minecraftforge.registries.ForgeRegistries;
import org.jetbrains.annotations.Nullable;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Reads the player's place in FTB Quests' book, which the server sends to every client. Only touched if that mod is there. */
final class QuestBook {
    /** A filter can fit hundreds of items. They only serve to tell whether the player has one. */
    private static final int MAX_ITEMS = 100;
    private static @Nullable ClientQuestFile file;
    private static final Map<Long, AgePath.Quest> book = new HashMap<>();
    private static final Map<Long, JsonArray> items = new HashMap<>();

    /** { ages: [name], at, steps: [{ title, ready, waits?, tasks: [{ title, ids, n, done, tick }] }] }, or null without a book. */
    static @Nullable JsonObject read() {
        if (!ClientQuestFile.exists() || ClientQuestFile.INSTANCE.selfTeamData == null) return null;
        final TeamData team = ClientQuestFile.INSTANCE.selfTeamData;
        // Opening a world, and editing on the server, sends a new book.
        if (file != ClientQuestFile.INSTANCE) {
            file = ClientQuestFile.INSTANCE;
            book.clear();
            items.clear();
            // The space suit also accepts the armour of every age so far, from the combat tips. That is no part of the way.
            file.forAllQuests(q -> book.put(q.id, new AgePath.Quest(q.isOptional() || q.getChapter().getFilename().equals("tips__combat"), q.streamDependencies().map(d -> d.id).toList())));
        }
        // A later version of the pack may drop a quest. Its age is then left out.
        final List<AgePath.Age> ages = AgePath.AGES.stream().filter(a -> book.containsKey(a.inside()) && (a.gate() == 0 || book.containsKey(a.gate()))).toList();
        if (ages.isEmpty() || ages.get(0).gate() != 0) return null;
        final Set<Long> done = new HashSet<>();
        file.forAllQuests(q -> { if (team.isCompleted(q)) done.add(q.id); });

        final JsonObject o = new JsonObject();
        final JsonArray names = new JsonArray(), steps = new JsonArray();
        for (AgePath.Age a : ages) names.add(plain(file.getQuest(a.inside()).getChapter()));
        final List<Long> remaining = AgePath.remaining(ages, book, done);
        for (long id : remaining) {
            final Quest quest = file.getQuest(id);
            if (!quest.isVisible(team)) continue;
            final JsonObject step = new JsonObject();
            step.addProperty("title", plain(quest));
            final boolean open = team.canStartTasks(quest), ready = open || book.get(id).needs().stream().noneMatch(remaining::contains);
            step.addProperty("ready", ready);
            final Quest blocker = ready && !open ? blocker(quest, team, new HashSet<>()) : null;
            if (blocker != null) step.addProperty("waits", plain(blocker));
            final JsonArray tasks = new JsonArray();
            for (Task task : quest.getTasksAsList()) tasks.add(task(quest, task, team));
            step.add("tasks", tasks);
            steps.add(step);
        }
        o.add("ages", names);
        o.addProperty("at", AgePath.current(ages, done));
        o.add("steps", steps);
        return o;
    }

    /** A quest that was skipped, on an earlier way or as optional, but that the book wants before it opens this one. */
    private static @Nullable Quest blocker(Quest quest, TeamData team, Set<Long> seen) {
        for (QuestObject need : quest.streamDependencies().toList()) {
            if (!(need instanceof Quest q) || team.isCompleted(q) || !seen.add(q.id)) continue;
            final Quest first = team.canStartTasks(q) ? q : blocker(q, team, seen);
            if (first != null && first.isVisible(team)) return first;
        }
        return null;
    }

    private static JsonObject task(Quest quest, Task task, TeamData team) {
        final JsonObject o = new JsonObject();
        // Without a title of its own, a task that takes a filter is called after the filter item.
        final boolean filter = task instanceof ItemTask i && task.getRawTitle().isEmpty() && ForgeRegistries.ITEMS.getKey(i.getItemStack().getItem()).getNamespace().equals("ftbfiltersystem");
        o.addProperty("title", plain(filter ? quest : task));
        if (team.isCompleted(task)) o.addProperty("done", true);
        if (task instanceof CheckmarkTask) o.addProperty("tick", true);
        if (task instanceof ItemTask item) {
            o.addProperty("n", item.getMaxProgress());
            o.add("ids", items.computeIfAbsent(task.id, k -> {
                final JsonArray ids = new JsonArray();
                item.getValidDisplayItems().stream().map(ItemStack::getItem).distinct().limit(MAX_ITEMS).forEach(i -> ids.add(ForgeRegistries.ITEMS.getKey(i).toString()));
                return ids;
            }));
        }
        return o;
    }

    private static String plain(QuestObjectBase object) {
        return ChatFormatting.stripFormatting(object.getTitle().getString()).trim();
    }
}
