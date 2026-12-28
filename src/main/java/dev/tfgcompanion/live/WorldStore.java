package dev.tfgcompanion.live;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import dev.tfgcompanion.CompanionClient;
import dev.tfgcompanion.CompanionConfig;
import dev.tfgcompanion.TfgCompanion;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraftforge.fml.loading.FMLPaths;
import org.jetbrains.annotations.Nullable;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;

/**
 * Small per-world file for what the companion has to remember: the pinned goals, learnt anvil targets, items forged
 * so far, seen containers, running timers and watched machines.
 * Written on the client thread; the published JSON objects are never mutated afterwards, so web threads can read them.
 */
public final class WorldStore {
    private static final Gson GSON = new Gson();
    private static @Nullable Path file;
    /** readOnly: the file could be neither read nor set aside, so saving would destroy it. */
    private static boolean dirty, readOnly;
    private static volatile JsonObject goals = Goals.empty(), targets = new JsonObject(), containers = new JsonObject(), forged = new JsonObject(), timers = new JsonObject(), machines = new JsonObject();

    /** Loads the store for the current world if it is not open yet. Returns true the first time. */
    static boolean open(Minecraft mc) {
        if (file != null) return false;
        String key = "unknown";
        if (mc.getSingleplayerServer() != null) {
            key = "sp-" + mc.getSingleplayerServer().getWorldPath(LevelResource.ROOT).normalize().getFileName();
        } else {
            final ServerData server = mc.getCurrentServer();
            if (server != null) key = "mp-" + server.ip;
        }
        file = FMLPaths.GAMEDIR.get().resolve("tfgcompanion/worlds").resolve(key.replaceAll("[^A-Za-z0-9._ -]", "_") + ".json");
        if (Files.exists(file)) {
            try {
                final JsonObject json = GSON.fromJson(Files.readString(file), JsonObject.class);
                goals = Goals.load(json);
                if (json.has("targets")) targets = json.getAsJsonObject("targets");
                if (json.has("forged")) forged = json.getAsJsonObject("forged");
                if (json.has("containers")) containers = json.getAsJsonObject("containers");
                if (json.has("timers")) timers = Timers.load(json.getAsJsonObject("timers"));
                if (json.has("machines")) machines = Machines.load(json.getAsJsonObject("machines"));
            } catch (Exception e) {
                final String kept = WorldFile.setAside(file, LocalDateTime.now().format(DateTimeFormatter.ofPattern("yyyy-MM-dd_HH-mm-ss")));
                TfgCompanion.LOG.warn("Could not read {}, {}", file, kept == null ? "nothing will be saved" : "kept as " + kept, e);
                readOnly = kept == null;
                CompanionClient.say(readOnly ? Component.translatable("tfgcompanion.store.locked") : Component.translatable("tfgcompanion.store.broken", kept));
            }
        }
        return true;
    }

    public static void close() {
        save();
        file = null;
        dirty = readOnly = false;
        goals = Goals.empty();
        targets = new JsonObject();
        containers = new JsonObject();
        forged = new JsonObject();
        timers = new JsonObject();
        machines = new JsonObject();
        TimerWatch.reset();
        MachineWatch.reset();
    }

    static void save() {
        if (file == null || !dirty || readOnly) return;
        dirty = false;
        final JsonObject json = new JsonObject();
        json.add("goals", goals);
        json.add("targets", targets);
        json.add("containers", containers);
        json.add("forged", forged);
        json.add("timers", timers);
        json.add("machines", machines);
        try {
            Files.createDirectories(file.getParent());
            final Path temp = file.resolveSibling(file.getFileName() + ".tmp");
            Files.writeString(temp, GSON.toJson(json));
            Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception e) {
            TfgCompanion.LOG.warn("Could not save {}", file, e);
        }
    }

    public static JsonObject goals() { return goals; }
    public static JsonObject targets() { return targets; }
    public static JsonObject containers() { return containers; }
    public static JsonObject timers() { return timers; }
    public static JsonObject machines() { return machines; }

    public static void setMachines(JsonObject value) {
        machines = value;
        dirty = true;
    }

    public static void setTimers(JsonObject value) {
        if (value == timers) return;
        timers = value;
        dirty = true;
    }

    public static void setGoals(JsonObject value) {
        goals = value;
        dirty = true;
    }

    public static void setTargets(JsonObject value) {
        targets = value;
        dirty = true;
    }

    public static void learnTarget(String recipe, int target) {
        if (targets.has(recipe) && targets.get(recipe).getAsInt() == target) return;
        final JsonObject copy = targets.deepCopy();
        copy.addProperty(recipe, target);
        setTargets(copy);
    }

    /** Whether the guide may help with a recipe: the player has forged it before, or has switched the restriction off. */
    public static boolean guided(String recipe) {
        return !CompanionConfig.EARN_ANVIL_GUIDE.get() || forged.has(recipe);
    }

    public static int forgedCount() { return forged.size(); }

    /** Returns true if this was the first time. */
    public static boolean addForged(String recipe) {
        if (forged.has(recipe)) return false;
        final JsonObject copy = forged.deepCopy();
        copy.addProperty(recipe, true);
        forged = copy;
        dirty = true;
        return true;
    }

    /** The targets the website may show. */
    public static JsonObject guidedTargets() {
        final JsonObject all = targets, known = new JsonObject();
        all.entrySet().forEach(e -> { if (guided(e.getKey())) known.add(e.getKey(), e.getValue()); });
        return known;
    }

    public static void setContainers(JsonObject value) {
        containers = value;
        dirty = true;
    }
}
