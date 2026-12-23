package dev.tfgcompanion.export;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.gregtechceu.gtceu.api.machine.IMachineBlockEntity;
import com.gregtechceu.gtceu.api.machine.MachineDefinition;
import com.gregtechceu.gtceu.api.machine.MultiblockMachineDefinition;
import com.gregtechceu.gtceu.api.machine.feature.multiblock.IMultiController;
import com.gregtechceu.gtceu.api.pattern.BlockPattern;
import com.gregtechceu.gtceu.api.pattern.MultiblockShapeInfo;
import com.gregtechceu.gtceu.api.pattern.TraceabilityPredicate;
import com.gregtechceu.gtceu.api.pattern.predicates.SimplePredicate;
import com.gregtechceu.gtceu.api.registry.GTRegistries;
import com.lowdragmc.lowdraglib.utils.BlockInfo;
import com.lowdragmc.lowdraglib.utils.TrackedDummyWorld;
import dev.tfgcompanion.TfgCompanion;
import net.minecraft.client.Minecraft;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.Rotation;
import net.minecraft.world.level.block.state.BlockState;
import vazkii.patchouli.api.IMultiblock;
import vazkii.patchouli.api.IStateMatcher;
import vazkii.patchouli.api.PatchouliAPI;
import vazkii.patchouli.client.book.BookEntry;
import vazkii.patchouli.client.book.page.PageMultiblock;
import vazkii.patchouli.common.book.Book;
import vazkii.patchouli.common.book.BookRegistry;

import java.io.IOException;
import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Exports every GregTech controller and every structure page of the in-game books. Must run on the render thread because
 * block models are queried, so {@link #step} does one structure at a time.
 */
final class MultiblockExporter {
    private static final int MAX_SHAPES = 8;

    private interface Source { JsonObject export() throws Exception; }
    private record Entry(String id, Source source) {}
    private record Cell(int mesh, int stack, int options) {}

    private final StackTable table;
    private final DataWriter out;
    private final MeshBaker baker = new MeshBaker();
    private final List<Entry> queue = new ArrayList<>();
    private final JsonArray index = new JsonArray();
    private int next;

    MultiblockExporter(StackTable table, DataWriter out) {
        this.table = table;
        this.out = out;
        for (MachineDefinition definition : GTRegistries.MACHINES) {
            if (definition instanceof MultiblockMachineDefinition multi && multi.isRenderXEIPreview()) {
                queue.add(new Entry(multi.getId().toString(), () -> gregtech(multi)));
            }
        }
        for (var found : bookMultiblocks().entrySet()) queue.add(new Entry(found.getKey(), () -> book(found.getValue())));
    }

    int total() { return queue.size(); }
    int done() { return next; }

    boolean step() {
        if (next >= queue.size()) return true;
        final Entry entry = queue.get(next++);
        try {
            final JsonObject json = entry.source.export();
            if (json != null) {
                final String file = "multiblocks/" + entry.id.replaceAll("[^a-z0-9_]", "_") + ".json";
                final JsonObject summary = new JsonObject();
                summary.addProperty("id", entry.id);
                summary.addProperty("file", file);
                for (String key : new String[]{"name", "source", "icon", "size", "blocks", "chapter"}) if (json.has(key)) summary.add(key, json.get(key));
                index.add(summary);
                out.json(file, json);
            }
        } catch (Throwable t) {
            TfgCompanion.LOG.warn("Skipping multiblock {}", entry.id, t);
        }
        return next >= queue.size();
    }

    int finish() throws IOException {
        final JsonArray rects = new JsonArray();
        out.png("blocks.png", baker.atlas(rects));
        final JsonObject meshes = new JsonObject();
        meshes.add("sprites", rects);
        meshes.add("meshes", baker.meshes);
        out.json("meshes.json", meshes);
        out.json("multiblocks.json", index);
        return index.size();
    }

    // ---- GregTech

    /** The machine's name without colour codes. A few addon machines have no translation; make their id readable. */
    private static Component name(MultiblockMachineDefinition definition) {
        final String key = definition.getDescriptionId();
        if (net.minecraft.client.resources.language.I18n.exists(key)) return Component.literal(StackTable.plain(net.minecraft.client.resources.language.I18n.get(key)));
        return Component.literal(org.apache.commons.lang3.text.WordUtils.capitalize(definition.getId().getPath().replace('_', ' ')));
    }

    private JsonObject gregtech(MultiblockMachineDefinition definition) {
        final List<MultiblockShapeInfo> all = definition.getMatchingShapes();
        if (all.isEmpty()) return null;
        final JsonObject json = new JsonObject();
        json.addProperty("name", name(definition).getString());
        json.addProperty("source", "GregTech");
        json.addProperty("icon", table.id(definition.asStack()));

        // Variable-length machines can have dozens of near-identical shapes. Keep the ends and an even spread between.
        final JsonArray shapes = new JsonArray();
        final int count = Math.min(all.size(), MAX_SHAPES);
        for (int i = 0; i < count; i++) {
            final int source = count == 1 ? 0 : Math.round((float) i * (all.size() - 1) / (count - 1));
            final JsonObject shape = gregtechShape(all.get(source));
            shape.addProperty("shape", source);
            shapes.add(shape);
        }
        json.add("size", shapes.get(0).getAsJsonObject().get("size"));
        json.add("blocks", shapes.get(0).getAsJsonObject().get("blocks"));
        json.add("shapes", shapes);
        return json;
    }

    /** A preview shape placed in a scratch world, with GregTech's own rules for each position if the pattern matched. */
    private record Placed(TrackedDummyWorld world, Map<BlockPos, BlockInfo> blocks, Map<BlockPos, TraceabilityPredicate> predicates, BlockPos controller) {}

    private static Placed place(MultiblockShapeInfo info) {
        final TrackedDummyWorld world = new TrackedDummyWorld();
        final Map<BlockPos, BlockInfo> blocks = new LinkedHashMap<>();
        IMultiController controller = null;
        BlockPos controllerPos = null;
        final BlockInfo[][][] grid = info.getBlocks();
        for (int x = 0; x < grid.length; x++) for (int y = 0; y < grid[x].length; y++) for (int z = 0; z < grid[x][y].length; z++) {
            final BlockInfo block = grid[x][y][z];
            if (block == null || block.getBlockState().isAir()) continue;
            // Patterns look one block past their edge, so keep clear of the world's bottom.
            final BlockPos pos = new BlockPos(x, y + 64, z);
            if (block.getBlockEntity(pos) instanceof IMachineBlockEntity holder && holder.getMetaMachine() instanceof IMultiController c) {
                holder.getSelf().setLevel(world);
                controller = c;
                controllerPos = pos;
            }
            blocks.put(pos, BlockInfo.fromBlockState(block.getBlockState()));
        }
        world.addBlocks(blocks);
        Map<BlockPos, TraceabilityPredicate> predicates = Map.of();
        if (controller != null) {
            world.setInnerBlockEntity(controller.self().holder.getSelf());
            try {
                final BlockPattern pattern = controller.getPattern();
                if (pattern != null && pattern.checkPatternAt(controller.getMultiblockState(), true)) {
                    final Map<BlockPos, TraceabilityPredicate> found = controller.getMultiblockState().getMatchContext().get("predicates");
                    if (found != null) predicates = found;
                }
            } catch (Exception e) {
                TfgCompanion.LOG.debug("No alternatives for {}", controller.self().getDefinition().getId(), e);
            }
        }
        return new Placed(world, blocks, predicates, controllerPos);
    }

    private JsonObject gregtechShape(MultiblockShapeInfo info) {
        final Placed placed = place(info);
        return shape(placed.world, placed.blocks.keySet(), placed.predicates, placed.controller);
    }

    // ---- Patchouli books (TFC's bloomery, blast furnace, charcoal forge, ...)

    private record BookPage(String name, String chapter, IMultiblock multiblock, ItemStack icon) {}

    private static Map<String, BookPage> bookMultiblocks() {
        final Map<String, BookPage> found = new LinkedHashMap<>();
        try {
            final Field object = PageMultiblock.class.getDeclaredField("multiblockObj"), name = PageMultiblock.class.getDeclaredField("name");
            object.setAccessible(true);
            name.setAccessible(true);
            // The pack only loads its books the first time one is opened, so do that same load now if it has not happened.
            if (BookRegistry.INSTANCE.books.values().stream().allMatch(b -> b.getContents() == null || b.getContents().entries.isEmpty())) {
                final long begin = System.nanoTime();
                vazkii.patchouli.client.book.ClientBookRegistry.INSTANCE.reload();
                TfgCompanion.LOG.info("Loaded in-game books in {} ms", (System.nanoTime() - begin) / 1_000_000);
            }
            final Set<IMultiblock> seen = new HashSet<>();
            for (Book book : BookRegistry.INSTANCE.books.values()) {
                if (book.getContents() == null) continue;
                for (BookEntry entry : book.getContents().entries.values()) {
                    int page = 0;
                    for (var p : entry.getPages()) {
                        page++;
                        if (!(p instanceof PageMultiblock) || !(object.get(p) instanceof IMultiblock multiblock) || !seen.add(multiblock)) continue;
                        final String title = (String) name.get(p), chapter = entry.getName().getString();
                        found.put(entry.getId() + "/" + page, new BookPage(title == null || title.isBlank() ? chapter : net.minecraft.client.resources.language.I18n.get(title), chapter, multiblock, ItemStack.EMPTY));
                    }
                }
            }
        } catch (Throwable t) {
            TfgCompanion.LOG.warn("Book structures unavailable", t);
        }
        return found;
    }

    private JsonObject book(BookPage page) {
        final ClientLevel level = Minecraft.getInstance().level;
        final TrackedDummyWorld world = new TrackedDummyWorld();
        final Map<BlockPos, BlockInfo> blocks = new LinkedHashMap<>();
        for (IMultiblock.SimulateResult r : page.multiblock.simulate(level, new BlockPos(0, 64, 0), Rotation.NONE, true).getSecond()) {
            final BlockState state = r.getStateMatcher().getDisplayedState(0);
            if (!state.isAir()) blocks.put(r.getWorldPosition(), BlockInfo.fromBlockState(state));
        }
        if (blocks.size() < 2) return null; // plants, single machines
        world.addBlocks(blocks);
        final JsonObject shape = shape(world, blocks.keySet(), Map.of(), null), json = new JsonObject();
        shape.addProperty("shape", 0);
        json.addProperty("name", StackTable.plain(page.name));
        json.addProperty("chapter", StackTable.plain(page.chapter));
        json.addProperty("source", "Field guide");
        json.add("size", shape.get("size"));
        json.add("blocks", shape.get("blocks"));
        final JsonArray shapes = new JsonArray();
        shapes.add(shape);
        json.add("shapes", shapes);
        return json;
    }

    // ---- Shared

    /** cells: distinct [mesh, stack, options]; at: flat x,y,z,cell; options: what else fits in a position, with limits. */
    private JsonObject shape(TrackedDummyWorld world, Set<BlockPos> positions, Map<BlockPos, TraceabilityPredicate> predicates, BlockPos controller) {
        int minX = Integer.MAX_VALUE, minY = minX, minZ = minX, maxX = Integer.MIN_VALUE, maxY = maxX, maxZ = maxX;
        for (BlockPos p : positions) {
            minX = Math.min(minX, p.getX()); minY = Math.min(minY, p.getY()); minZ = Math.min(minZ, p.getZ());
            maxX = Math.max(maxX, p.getX()); maxY = Math.max(maxY, p.getY()); maxZ = Math.max(maxZ, p.getZ());
        }
        final Map<Cell, Integer> cells = new LinkedHashMap<>();
        final Map<TraceabilityPredicate, Integer> optionIds = new IdentityHashMap<>();
        final JsonArray cellJson = new JsonArray(), at = new JsonArray(), options = new JsonArray();
        for (BlockPos pos : positions) {
            final BlockState state = world.getBlockState(pos);
            ItemStack stack = state.getBlock().getCloneItemStack(world, pos, state);
            if (stack.isEmpty() && !state.getFluidState().isEmpty()) stack = state.getFluidState().getType().getBucket().getDefaultInstance();
            int option = -1;
            final TraceabilityPredicate predicate = predicates.get(pos);
            if (predicate != null && !pos.equals(controller)) option = optionIds.computeIfAbsent(predicate, p -> {
                final JsonArray json = options(p);
                if (json.isEmpty()) return -1;
                options.add(json);
                return options.size() - 1;
            });
            final Cell cell = new Cell(baker.bake(world, pos, state), table.id(stack), option);
            final int id = cells.computeIfAbsent(cell, c -> {
                final JsonArray json = new JsonArray(3);
                json.add(c.mesh);
                json.add(c.stack);
                json.add(c.options);
                cellJson.add(json);
                return cellJson.size() - 1;
            });
            at.add(pos.getX() - minX);
            at.add(pos.getY() - minY);
            at.add(pos.getZ() - minZ);
            at.add(id);
        }
        final JsonObject json = new JsonObject();
        final JsonArray size = new JsonArray();
        size.add(maxX - minX + 1);
        size.add(maxY - minY + 1);
        size.add(maxZ - minZ + 1);
        json.add("size", size);
        json.addProperty("blocks", positions.size());
        if (controller != null) {
            final JsonArray c = new JsonArray();
            c.add(controller.getX() - minX);
            c.add(controller.getY() - minY);
            c.add(controller.getZ() - minZ);
            json.add("controller", c);
        }
        json.add("cells", cellJson);
        json.add("at", at);
        json.add("options", options);
        return json;
    }

    private JsonArray options(TraceabilityPredicate predicate) {
        final JsonArray json = new JsonArray();
        for (List<SimplePredicate> group : List.of(predicate.common, predicate.limited)) for (SimplePredicate simple : group) {
            if (simple == null || simple.candidates == null) continue;
            final JsonArray items = new JsonArray();
            simple.getCandidates().stream().map(table::id).filter(i -> i >= 0).distinct().forEach(items::add);
            if (items.isEmpty()) continue;
            final JsonObject o = new JsonObject();
            o.add("items", items);
            if (simple.minCount > 0) o.addProperty("min", simple.minCount);
            if (simple.maxCount > 0) o.addProperty("max", simple.maxCount);
            json.add(o);
        }
        return json;
    }

    // ---- Outline in the world

    /** Shows the structure in the world through Patchouli's build guide, which also ticks off placed blocks. */
    static Component showInWorld(String id, int shape) {
        for (MachineDefinition definition : GTRegistries.MACHINES) {
            if (!(definition instanceof MultiblockMachineDefinition multi) || !multi.getId().toString().equals(id)) continue;
            final List<MultiblockShapeInfo> shapes = multi.getMatchingShapes();
            if (shape < 0 || shape >= shapes.size()) return null;
            final Component name = name(multi);
            show(outline(shapes.get(shape)), name);
            return name;
        }
        final BookPage page = bookMultiblocks().get(id);
        if (page == null) return null;
        final Component name = Component.literal(page.name);
        show(page.multiblock, name);
        return name;
    }

    private static void show(IMultiblock multiblock, Component name) {
        vazkii.patchouli.client.handler.MultiblockVisualizationHandler.setMultiblock(multiblock, name, null, false);
    }

    private static IMultiblock outline(MultiblockShapeInfo info) {
        final Placed placed = place(info);
        final int lowest = placed.blocks.keySet().stream().mapToInt(BlockPos::getY).min().orElse(0);
        final BlockPos origin = placed.controller != null ? placed.controller : placed.blocks.keySet().iterator().next();
        // Anchor on the ground below the controller, whatever layer the controller itself is on.
        final BlockPos anchor = new BlockPos(origin.getX(), lowest, origin.getZ());
        final Map<TraceabilityPredicate, Set<Block>> cache = new IdentityHashMap<>();
        final Map<BlockPos, IStateMatcher> matchers = new HashMap<>();
        placed.blocks.forEach((pos, block) -> {
            // Patchouli would put the back towards the player. Turned around, the controller faces whoever places it.
            final BlockState state = block.getBlockState().rotate(Rotation.CLOCKWISE_180);
            final TraceabilityPredicate predicate = placed.predicates.get(pos);
            final Set<Block> ok = predicate == null || pos.equals(placed.controller) ? Set.of(state.getBlock()) : cache.computeIfAbsent(predicate, MultiblockExporter::accepted);
            matchers.put(pos.subtract(anchor).rotate(Rotation.CLOCKWISE_180), PatchouliAPI.get().predicateMatcher(state, s -> s.is(state.getBlock()) || ok.contains(s.getBlock())));
        });
        return PatchouliAPI.get().makeSparseMultiblock(matchers);
    }

    /** Every block GregTech would take in a position, e.g. any hatch or bus in place of a casing. */
    private static Set<Block> accepted(TraceabilityPredicate predicate) {
        final Set<Block> blocks = new HashSet<>();
        for (List<SimplePredicate> group : List.of(predicate.common, predicate.limited)) for (SimplePredicate simple : group) {
            if (simple != null && simple.candidates != null) Arrays.stream(simple.candidates.get()).forEach(b -> blocks.add(b.getBlockState().getBlock()));
        }
        return blocks;
    }
}
