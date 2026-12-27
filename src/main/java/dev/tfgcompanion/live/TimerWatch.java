package dev.tfgcompanion.live;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.tfgcompanion.CompanionClient;
import dev.tfgcompanion.CompanionConfig;
import dev.tfgcompanion.TfgCompanion;
import net.dries007.tfc.common.blockentities.BarrelBlockEntity;
import net.dries007.tfc.common.blockentities.BloomeryBlockEntity;
import net.dries007.tfc.common.blockentities.BurningLogPileBlockEntity;
import net.dries007.tfc.common.blockentities.ComposterBlockEntity;
import net.dries007.tfc.common.blockentities.CropBlockEntity;
import net.dries007.tfc.common.blockentities.IFarmland;
import net.dries007.tfc.common.blockentities.NestBoxBlockEntity;
import net.dries007.tfc.common.blockentities.PitKilnBlockEntity;
import net.dries007.tfc.common.blockentities.TickCounterBlockEntity;
import net.dries007.tfc.common.blocks.crop.CropBlock;
import net.dries007.tfc.common.blocks.crop.CropHelpers;
import net.dries007.tfc.common.blocks.crop.DoubleCropBlock;
import net.dries007.tfc.common.blocks.devices.BarrelBlock;
import net.dries007.tfc.common.blocks.devices.BloomeryBlock;
import net.dries007.tfc.common.blocks.devices.DryingBricksBlock;
import net.dries007.tfc.common.blocks.devices.PitKilnBlock;
import net.dries007.tfc.common.blocks.devices.TFCComposterBlock;
import net.dries007.tfc.common.blocks.plant.fruit.FruitTreeSaplingBlock;
import net.dries007.tfc.common.blocks.wood.TFCSaplingBlock;
import net.dries007.tfc.common.capabilities.egg.EggCapability;
import net.dries007.tfc.common.capabilities.egg.IEgg;
import net.dries007.tfc.common.recipes.SealedBarrelRecipe;
import net.dries007.tfc.config.TFCConfig;
import net.dries007.tfc.util.calendar.Calendars;
import net.dries007.tfc.util.calendar.ICalendar;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.MutableComponent;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraftforge.event.entity.player.PlayerInteractEvent;
import net.minecraftforge.eventbus.api.IEventBus;
import net.minecraftforge.fml.ModList;
import net.minecraftforge.registries.ForgeRegistries;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.BiPredicate;

/**
 * Follows devices the player has looked at or used. It reads what the block overlay (Jade) shows for the block under
 * the crosshair anyway, so nothing appears that the player has not stood in front of. Known places are read again
 * while they are loaded.
 */
public final class TimerWatch {
    private static final int MAX_CELLS = 256, CLICK_TICKS = 100;
    private static final boolean FIRMALIFE = ModList.get().isLoaded("firmalife");
    private static @Nullable BlockPos looked, clicked;
    private static int clickLeft;
    private static boolean failed;

    public static void register(IEventBus bus) {
        bus.addListener((PlayerInteractEvent.RightClickBlock e) -> {
            if (!e.getLevel().isClientSide) return;
            // Sealing a barrel or lighting a kiln takes a moment to come back from the server.
            clicked = e.getPos().immutable();
            clickLeft = CLICK_TICKS;
        });
    }

    static void reset() {
        looked = clicked = null;
        clickLeft = 0;
    }

    /** Called now and then, with the ticks since the last call. */
    static void tick(Minecraft mc, int passed) {
        try {
            final List<JsonObject> finished = new ArrayList<>();
            final long now = Calendars.CLIENT.getTicks();
            refresh(mc.level, now, finished);
            final BlockPos pos = mc.hitResult instanceof BlockHitResult hit && hit.getType() == HitResult.Type.BLOCK ? hit.getBlockPos().immutable() : null;
            if (pos != null && pos.equals(looked)) {
                see(mc, pos, now);
                ContainerMemory.see(mc, pos);
            }
            looked = pos;
            if (clicked != null) {
                see(mc, clicked, now);
                if ((clickLeft -= passed) <= 0) clicked = null;
            }
            if (!finished.isEmpty() && CompanionConfig.TIMER_MESSAGES.get()) tell(finished);
        } catch (RuntimeException e) {
            if (!failed) TfgCompanion.LOG.error("Could not read timers", e);
            failed = true;
        }
    }

    private static void see(Minecraft mc, BlockPos at, long now) {
        final Level level = mc.level;
        final BlockPos pos = base(level, at);
        final String dim = level.dimension().location().toString(), key = Timers.find(WorldStore.timers(), dim, pos.getX(), pos.getY(), pos.getZ());
        if (key != null) {
            // Standing in front of a finished thing is all the reminder was for.
            if (WorldStore.timers().getAsJsonObject(key).get("ready").getAsBoolean()) WorldStore.setTimers(Timers.remove(WorldStore.timers(), key));
            return;
        }
        final Timers.Reading reading = read(level, pos, now);
        if (reading != null) WorldStore.setTimers(Timers.add(WorldStore.timers(), dim, reading, now));
    }

    private static void refresh(Level level, long now, List<JsonObject> finished) {
        final String dim = level.dimension().location().toString();
        JsonObject timers = WorldStore.timers();
        for (String key : List.copyOf(timers.keySet())) {
            final JsonObject t = timers.getAsJsonObject(key);
            boolean loaded = t.get("dim").getAsString().equals(dim);
            Timers.Reading reading = null;
            if (loaded) {
                final Set<BlockPos> done = new HashSet<>();
                for (JsonElement e : t.getAsJsonArray("cells")) {
                    final JsonArray c = e.getAsJsonArray();
                    final BlockPos pos = new BlockPos(c.get(0).getAsInt(), c.get(1).getAsInt(), c.get(2).getAsInt());
                    if (!level.isLoaded(pos)) { loaded = false; break; }
                    if (done.contains(pos)) continue;
                    final Timers.Reading part = read(level, pos, now);
                    if (part == null || !part.kind().equals(t.get("kind").getAsString())) continue;
                    for (long[] p : part.cells()) done.add(new BlockPos((int) p[0], (int) p[1], (int) p[2]));
                    reading = reading == null ? part : reading.plus(part);
                }
            }
            timers = Timers.update(timers, key, loaded, loaded ? reading : null, now, finished);
        }
        if (timers != WorldStore.timers()) WorldStore.setTimers(timers);
    }

    private static void tell(List<JsonObject> finished) {
        if (finished.size() == 1) {
            final JsonObject t = finished.get(0);
            CompanionClient.alert(Component.translatable("tfgcompanion.timer.done", label(t), t.get("x").getAsLong() + ", " + t.get("y").getAsLong() + ", " + t.get("z").getAsLong()));
            return;
        }
        final MutableComponent names = Component.empty();
        for (int i = 0; i < Math.min(4, finished.size()); i++) {
            if (i > 0) names.append(", ");
            names.append(label(finished.get(i)));
        }
        if (finished.size() > 4) names.append(", …");
        CompanionClient.alert(Component.translatable("tfgcompanion.timer.done.many", finished.size(), names));
    }

    private static MutableComponent label(JsonObject t) {
        final Component kind = Component.translatable("tfgcompanion.timer.kind." + t.get("kind").getAsString());
        final String name = t.get("name").getAsString();
        return name.isEmpty() ? kind.copy() : Component.translatable("tfgcompanion.timer.label", kind, name);
    }

    // ---- Reading blocks. The conditions are those of TFC's own tooltips.

    /** The block that holds the data: under a kiln's fire, under the upper half of a tall crop. */
    private static BlockPos base(Level level, BlockPos pos) {
        final BlockState state = level.getBlockState(pos);
        if (state.hasProperty(DoubleCropBlock.PART) && state.getValue(DoubleCropBlock.PART) == DoubleCropBlock.Part.TOP) return pos.below();
        return level.getBlockEntity(pos) == null && level.getBlockEntity(pos.below()) instanceof PitKilnBlockEntity ? pos.below() : pos;
    }

    private static @Nullable Timers.Reading read(Level level, BlockPos pos, long now) {
        final BlockEntity entity = level.getBlockEntity(pos);
        if (entity == null) return null;
        final BlockState state = level.getBlockState(pos);
        if (entity instanceof BarrelBlockEntity barrel) {
            if (!state.getValue(BarrelBlock.SEALED)) return null;
            final long left = barrel.getRemainingTicks();
            // Without an end, a recipe only keeps something fresh, such as pickled food in vinegar.
            if (left <= 0 || !(barrel.getRecipe() instanceof SealedBarrelRecipe recipe) || recipe.isInfinite()) return null;
            return one("barrel", recipe.getTranslationComponent().getString(), item(new ItemStack(state.getBlock())), pos, now + left, recipe.getDuration());
        }
        if (entity instanceof PitKilnBlockEntity kiln) {
            if (state.getValue(PitKilnBlock.STAGE) != PitKilnBlock.LIT) return null;
            final ItemStack inside = first(kiln.getInventory());
            return one("kiln", inside.isEmpty() ? "" : inside.getHoverName().getString(), item(inside), pos, kiln.getLitTick() + TFCConfig.SERVER.pitKilnTicks.get(), TFCConfig.SERVER.pitKilnTicks.get());
        }
        if (entity instanceof BurningLogPileBlockEntity) return group(level, pos, 1, "charcoal", "", item(new ItemStack(Items.CHARCOAL)), false, now,
                (p, s) -> level.getBlockEntity(p) instanceof BurningLogPileBlockEntity b && b.getLastUpdateTick() > 0, p -> ((BurningLogPileBlockEntity) level.getBlockEntity(p)).getLastUpdateTick(), p -> TFCConfig.SERVER.charcoalTicks.get(), p -> false);
        if (entity instanceof BloomeryBlockEntity bloomery) {
            final long left = state.getValue(BloomeryBlock.LIT) ? bloomery.getRemainingTicks() : 0;
            if (left <= 0 || bloomery.getCachedRecipe() == null) return null;
            final ItemStack result = bloomery.getCachedRecipe().getResultItem(level.registryAccess());
            return one("bloomery", result.getHoverName().getString(), item(result), pos, now + left, left + bloomery.getTicksSinceLit());
        }
        if (entity instanceof ComposterBlockEntity composter) {
            if (composter.isRotten() || composter.isReady() || !(state.getBlock() instanceof TFCComposterBlock) || state.getValue(TFCComposterBlock.STAGE) != 8) return null;
            return one("compost", "", item(new ItemStack(state.getBlock())), pos, now + composter.getReadyTicks() - composter.getTicksSinceUpdate(), composter.getReadyTicks());
        }
        if (entity instanceof NestBoxBlockEntity nest) {
            Timers.Reading eggs = null;
            for (int i = 0; i < nest.getInventory().getSlots(); i++) {
                final ItemStack stack = nest.getInventory().getStackInSlot(i);
                final IEgg egg = EggCapability.get(stack);
                if (egg == null || !egg.isFertilized()) continue;
                // Counted in days of the same ticks as everything else, not of the date.
                final long end = egg.getHatchDay() * ICalendar.TICKS_IN_DAY;
                if (end <= now) continue;
                if (eggs == null || end < eggs.end()) eggs = one("egg", stack.getHoverName().getString(), item(stack), pos, end, Math.max(1, end - now));
            }
            return eggs;
        }
        if (entity instanceof CropBlockEntity && state.getBlock() instanceof CropBlock crop) return group(level, pos, 2, "crop", crop.getName().getString(), item(crop.getCloneItemStack(level, pos, state)), true, now,
                (p, s) -> s.getBlock() == crop && base(level, p) == p && level.getBlockEntity(p) instanceof CropBlockEntity,
                p -> 0L, p -> ripeAt(level, p, crop), p -> level.getBlockState(p).getValue(crop.getAgeProperty()) >= crop.getMaxAge());
        if (entity instanceof TickCounterBlockEntity) {
            if (state.getBlock() instanceof DryingBricksBlock) return counters(level, pos, state, "bricks", now, TFCConfig.SERVER.mudBricksTicks.get(), false);
            if (state.getBlock() instanceof TFCSaplingBlock s) return counters(level, pos, state, "sapling", now, (long) (s.getDaysToGrow() * ICalendar.TICKS_IN_DAY * TFCConfig.SERVER.globalSaplingGrowthModifier.get()), true);
            if (state.getBlock() instanceof FruitTreeSaplingBlock s) return counters(level, pos, state, "sapling", now, (long) (s.getTreeGrowthDays() * ICalendar.TICKS_IN_DAY * TFCConfig.SERVER.globalFruitSaplingGrowthModifier.get()), true);
        }
        return FIRMALIFE ? FirmalifeBlocks.read(level, pos, entity, now) : null;
    }

    private static Timers.Reading counters(Level level, BlockPos pos, BlockState state, String kind, long now, long duration, boolean about) {
        return group(level, pos, 2, kind, state.getBlock().getName().getString(), item(new ItemStack(state.getBlock())), about, now,
                (p, s) -> s.getBlock() == state.getBlock() && level.getBlockEntity(p) instanceof TickCounterBlockEntity c && c.getLastUpdateTick() > 0,
                p -> ((TickCounterBlockEntity) level.getBlockEntity(p)).getLastUpdateTick(), p -> duration,
                p -> level.getBlockState(p).hasProperty(DryingBricksBlock.DRIED) && level.getBlockState(p).getValue(DryingBricksBlock.DRIED));
    }

    /**
     * When a crop is ripe if the weather stays right: a fixed rate, and up to twice that while its nutrient lasts
     * (see {@link CropHelpers#growthTickStep}).
     */
    private static long ripeAt(Level level, BlockPos pos, CropBlock block) {
        final CropBlockEntity crop = (CropBlockEntity) level.getBlockEntity(pos);
        final float nutrient = level.getBlockEntity(pos.below()) instanceof IFarmland farm ? farm.getNutrient(block.getPrimaryNutrient()) : 0;
        return crop.getLastGrowthTick() + Growth.ticksLeft(crop.getGrowth(), nutrient, CropHelpers.GROWTH_FACTOR / TFCConfig.SERVER.cropGrowthModifier.get(), CropHelpers.NUTRIENT_CONSUMPTION, CropHelpers.NUTRIENT_GROWTH_FACTOR);
    }

    static Timers.Reading one(String kind, String name, @Nullable String item, BlockPos pos, long end, long duration) {
        return new Timers.Reading(kind, name, item, end - duration, end, false, false, 1, List.of(cell(pos)));
    }

    private interface Ticks { long at(BlockPos pos); }

    /** Everything of the same sort within reach of each other counts as one: a field, a charcoal pit. */
    private static @Nullable Timers.Reading group(Level level, BlockPos from, int reach, String kind, String name, @Nullable String item, boolean about, long now,
                                                  BiPredicate<BlockPos, BlockState> same, Ticks start, Ticks duration, java.util.function.Predicate<BlockPos> done) {
        if (!same.test(from, level.getBlockState(from))) return null;
        final Set<BlockPos> seen = new HashSet<>(Set.of(from));
        final ArrayDeque<BlockPos> open = new ArrayDeque<>(seen);
        final List<long[]> cells = new ArrayList<>();
        long first = Long.MAX_VALUE, end = 0;
        boolean all = true;
        while (!open.isEmpty()) {
            final BlockPos pos = open.poll();
            cells.add(cell(pos));
            final long begin = start.at(pos);
            if (done.test(pos)) first = Math.min(first, now);
            else {
                all = false;
                final long over = begin + duration.at(pos);
                first = Math.min(first, begin == 0 ? now : begin);
                end = Math.max(end, over);
            }
            for (BlockPos p : BlockPos.betweenClosed(pos.offset(-reach, -1, -reach), pos.offset(reach, 1, reach))) {
                if (seen.size() >= MAX_CELLS || seen.contains(p) || !level.isLoaded(p)) continue;
                final BlockPos next = p.immutable();
                if (same.test(next, level.getBlockState(next)) && seen.add(next)) open.add(next);
            }
        }
        return new Timers.Reading(kind, name, item, first, all ? now : end, all, about, cells.size(), cells);
    }

    private static long[] cell(BlockPos pos) { return new long[]{pos.getX(), pos.getY(), pos.getZ()}; }

    static @Nullable String item(ItemStack stack) {
        return stack.isEmpty() ? null : ForgeRegistries.ITEMS.getKey(stack.getItem()).toString();
    }

    private static ItemStack first(net.minecraftforge.items.IItemHandler items) {
        for (int i = 0; i < items.getSlots(); i++) if (!items.getStackInSlot(i).isEmpty()) return items.getStackInSlot(i);
        return ItemStack.EMPTY;
    }
}
