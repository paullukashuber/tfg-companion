package dev.tfgcompanion.export;

import java.io.UncheckedIOException;
import com.google.gson.JsonObject;
import dev.emi.emi.api.EmiApi;
import dev.tfgcompanion.CompanionClient;
import dev.tfgcompanion.CompanionConfig;
import dev.tfgcompanion.TfgCompanion;
import net.minecraft.client.Minecraft;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.crafting.RecipeManager;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.eventbus.api.IEventBus;
import net.minecraftforge.fml.ModList;
import net.minecraftforge.fml.loading.FMLPaths;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.stream.Stream;

/**
 * Runs an export while the game stays playable: recipes on a worker thread, then structures and icons in small slices
 * per frame on the render thread. The finished folder replaces the old one in a single move.
 */
public final class ExportManager {
    /** Bump when the file format changes, so old exports are redone. */
    private static final int FORMAT = 6;
    private static final long FRAME_BUDGET = 6_000_000;
    /** Frames are capped while the window is in the background, and nobody notices longer ones. */
    private static final long BACKGROUND_BUDGET = 80_000_000;

    private static long budget() { return Minecraft.getInstance().isWindowActive() ? FRAME_BUDGET : BACKGROUND_BUDGET; }

    private enum Phase { IDLE, RECIPES, STRUCTURES, ICONS, WRITING }

    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor(r -> {
        final Thread t = new Thread(r, "TFG Companion export");
        t.setDaemon(true);
        t.setPriority(Thread.MIN_PRIORITY);
        return t;
    });

    private static Phase phase = Phase.IDLE;
    private static boolean checked, requested;
    private static int lastCount, stableTicks, structures;
    private static StackTable table;
    private static DataWriter out;
    private static JsonObject meta;
    private static CompletableFuture<?> work = CompletableFuture.completedFuture(null);
    private static MultiblockExporter multiblocks;
    private static IconAtlas icons;
    private static volatile JsonObject status = statusJson("idle", 0);

    public static JsonObject status() { return status; }

    public static Path dataDir() { return FMLPaths.GAMEDIR.get().resolve("tfgcompanion/data"); }

    public static void register(IEventBus bus) {
        bus.addListener((TickEvent.ClientTickEvent e) -> { if (e.phase == TickEvent.Phase.END) tick(); });
        bus.addListener((TickEvent.RenderTickEvent e) -> { if (e.phase == TickEvent.Phase.END) frame(); });
    }

    /** Asks for an export as soon as EMI is ready. */
    public static void request() {
        requested = true;
    }

    private static JsonObject statusJson(String phase, double progress) {
        final JsonObject o = new JsonObject();
        o.addProperty("phase", phase);
        o.addProperty("progress", Math.round(progress * 100) / 100.0);
        return o;
    }

    private static void tick() {
        final Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || mc.player == null || phase != Phase.IDLE || (checked && !requested)) return;
        // EMI's public API has no "ready" signal; its recipe list is empty until baked and then swapped in whole.
        final int count = EmiApi.getRecipeManager().getRecipes().size();
        stableTicks = count > 0 && count == lastCount ? stableTicks + 1 : 0;
        lastCount = count;
        if (stableTicks < 60) return;
        checked = true;
        final String key = key(mc);
        if (!requested && (!CompanionConfig.AUTO_EXPORT.get() || ExportKey.upToDate(key, existingKey()))) return;
        requested = false;
        start(mc, key);
    }

    /**
     * Fingerprint of everything the export depends on: mods, resource packs, language and the pack's scripts, then the
     * number of recipes, which only catches a server whose recipes differ. See {@link ExportKey}.
     */
    private static String key(Minecraft mc) {
        final StringBuilder b = new StringBuilder();
        ModList.get().getMods().stream().map(m -> m.getModId() + m.getVersion()).sorted().forEach(b::append);
        b.append(mc.options.resourcePacks);
        final Path scripts = FMLPaths.GAMEDIR.get().resolve("kubejs/server_scripts");
        if (Files.isDirectory(scripts)) {
            try (Stream<Path> files = Files.walk(scripts)) {
                files.filter(Files::isRegularFile).sorted().forEach(f -> b.append(f.getFileName()).append(f.toFile().length()).append(f.toFile().lastModified()));
            } catch (IOException | UncheckedIOException e) {
                TfgCompanion.LOG.debug("Could not look at the pack's scripts", e);
            }
        }
        return FORMAT + "-" + mc.options.languageCode + "-" + Integer.toHexString(b.toString().hashCode()) + "-" + mc.level.getRecipeManager().getRecipes().size();
    }

    private static String existingKey() {
        try {
            return Files.readString(dataDir().resolve("key.txt")).trim();
        } catch (IOException e) {
            return "";
        }
    }

    private static Path tempDir() { return dataDir().resolveSibling("data.new"); }

    private static void start(Minecraft mc, String key) {
        CompanionClient.say(Component.translatable("tfgcompanion.export.start"));
        table = new StackTable();
        meta = new JsonObject();
        meta.addProperty("format", FORMAT);
        // Data is cached for good under this name, so every export needs its own.
        meta.addProperty("key", key + "-" + Long.toString(System.currentTimeMillis(), 36));
        meta.addProperty("created", System.currentTimeMillis());
        meta.addProperty("pack", ModList.get().getModContainerById("tfg").map(c -> "TFG Core " + c.getModInfo().getVersion()).orElse("TerraFirmaGreg"));
        out = new DataWriter(tempDir());
        phase = Phase.RECIPES;
        status = statusJson("recipes", 0);
        final RecipeManager manager = mc.level.getRecipeManager();
        final var level = mc.level;
        final var server = mc.getSingleplayerServer();
        final StackTable t = table;
        final DataWriter w = out;
        final JsonObject m = meta;
        work = CompletableFuture.runAsync(() -> {
            try {
                delete(tempDir());
                Files.createDirectories(tempDir());
                final long begin = System.nanoTime();
                final int count = RecipeExporter.export(t, w, manager, m);
                w.json("tfc.json", TfcExporter.export(level, server, t));
                Files.writeString(tempDir().resolve("key.txt"), key);
                TfgCompanion.LOG.info("Exported {} recipes and {} stacks in {} ms", count, t.stacks.size(), (System.nanoTime() - begin) / 1_000_000);
            } catch (IOException e) {
                throw new RuntimeException(e);
            }
        }, WORKER);
    }

    private static void frame() {
        if (phase == Phase.IDLE) return;
        try {
            advance();
        } catch (Throwable t) {
            fail(t);
        }
    }

    private static void advance() throws Exception {
        switch (phase) {
            case RECIPES -> {
                if (!work.isDone()) return;
                work.join();
                multiblocks = new MultiblockExporter(table, out);
                phase = Phase.STRUCTURES;
            }
            case STRUCTURES -> {
                final long end = System.nanoTime() + budget();
                boolean done;
                do done = multiblocks.step(); while (!done && System.nanoTime() < end);
                status = statusJson("structures", (double) multiblocks.done() / Math.max(1, multiblocks.total()));
                if (!done) return;
                structures = multiblocks.finish();
                multiblocks = null;
                // The table is complete only now, since structures may add blocks no recipe mentions.
                out.json("stacks.json", table.stackJson);
                out.json("lists.json", table.listJson);
                final DataWriter w = out;
                icons = new IconAtlas(table.stacks, (page, image) -> work = work.thenRunAsync(() -> {
                    try {
                        w.png("icons-" + page + ".png", image);
                    } catch (IOException e) {
                        throw new RuntimeException(e);
                    }
                }, WORKER));
                phase = Phase.ICONS;
            }
            case ICONS -> {
                final boolean done = icons.step(budget());
                status = statusJson("icons", (double) icons.done() / Math.max(1, table.stacks.size()));
                if (!done) return;
                icons.close();
                icons = null;
                phase = Phase.WRITING;
            }
            case WRITING -> {
                if (!work.isDone()) return;
                work.join();
                meta.addProperty("stacks", table.stacks.size());
                meta.addProperty("iconPages", (table.stacks.size() + IconAtlas.PAGE - 1) / IconAtlas.PAGE);
                meta.addProperty("multiblocks", structures);
                out.json("meta.json", meta);
                publish();
                CompanionClient.say(Component.translatable("tfgcompanion.export.done", meta.get("recipes").getAsInt(), structures));
                TfgCompanion.LOG.info("Export finished: {} structures, {} icons", structures, table.stacks.size());
                reset("ready");
            }
            default -> { }
        }
    }

    private static void publish() throws IOException {
        final Path old = dataDir().resolveSibling("data.old");
        delete(old);
        if (Files.exists(dataDir())) Files.move(dataDir(), old);
        Files.move(tempDir(), dataDir());
        delete(old);
    }

    private static void fail(Throwable t) {
        TfgCompanion.LOG.error("Export failed", t);
        CompanionClient.say(Component.translatable("tfgcompanion.export.failed"));
        reset("failed");
    }

    public static void cancel() {
        checked = false;
        requested = false;
        stableTicks = 0;
        if (phase != Phase.IDLE) {
            TfgCompanion.LOG.info("Export cancelled because the world was left");
            reset("idle");
        }
    }

    private static void reset(String state) {
        if (icons != null) icons.close();
        icons = null;
        multiblocks = null;
        table = null;
        out = null;
        meta = null;
        phase = Phase.IDLE;
        status = statusJson(state, 1);
    }

    /** Only ever called with the companion's own data folders. */
    private static void delete(Path dir) throws IOException {
        if (!Files.exists(dir)) return;
        try (Stream<Path> files = Files.walk(dir)) {
            for (Path p : files.sorted(Comparator.reverseOrder()).toList()) Files.delete(p);
        }
    }

    /** Runs on the client thread. Returns the shown name, or null if there is no such structure. */
    public static String showInWorld(String id, int shape) {
        final Component name = MultiblockExporter.showInWorld(id, shape);
        if (name == null) return null;
        CompanionClient.say(Component.translatable("tfgcompanion.show.hint", name));
        return name.getString();
    }
}
