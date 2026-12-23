package dev.tfgcompanion.live;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.tfgcompanion.CompanionConfig;
import net.dries007.tfc.common.blockentities.InventoryBlockEntity;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.core.BlockPos;
import net.minecraft.world.Container;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.inventory.ResultSlot;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraftforge.common.capabilities.ForgeCapabilities;
import net.minecraftforge.event.entity.player.PlayerInteractEvent;
import net.minecraftforge.eventbus.api.IEventBus;
import net.minecraftforge.fml.ModList;
import net.minecraftforge.registries.ForgeRegistries;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * Remembers the contents of block containers the player opened. This only records what was on screen anyway,
 * so it works on any server and shows nothing the player has not seen.
 */
public final class ContainerMemory {
    private static BlockPos clicked;
    private static long clickedAt;
    private static BlockPos watching;
    private static final boolean FIRMALIFE = ModList.get().isLoaded("firmalife");

    public static void register(IEventBus bus) {
        bus.addListener((PlayerInteractEvent.RightClickBlock e) -> {
            if (!e.getLevel().isClientSide) return;
            clicked = e.getPos().immutable();
            clickedAt = System.currentTimeMillis();
        });
    }

    static void tick(Minecraft mc) {
        if (!CompanionConfig.REMEMBER_CONTAINERS.get()) return;
        if (!(mc.screen instanceof AbstractContainerScreen<?> screen) || screen instanceof InventoryScreen) {
            watching = null;
            return;
        }
        if (watching == null) {
            if (clicked == null || System.currentTimeMillis() - clickedAt > 3000) return;
            final BlockEntity entity = mc.level.getBlockEntity(clicked);
            clickedAt = 0;
            if (!(entity instanceof Container) && (entity == null || !entity.getCapability(ForgeCapabilities.ITEM_HANDLER).isPresent())) return;
            watching = clicked;
        }
        record(mc, screen);
    }

    private static void record(Minecraft mc, AbstractContainerScreen<?> screen) {
        final List<ItemStack> stacks = new ArrayList<>();
        // Nothing can be taken out of a sealed vessel or barrel, but it is all there.
        final boolean sealed = sealed(mc.level.getBlockState(watching));
        for (Slot slot : screen.getMenu().slots) {
            if (slot.container instanceof Inventory || slot instanceof ResultSlot || !slot.hasItem() || !sealed && !slot.mayPickup(mc.player)) continue;
            stacks.add(slot.getItem());
        }
        store(mc, watching, screen.getTitle().getString(), stacks);
    }

    private static boolean sealed(BlockState state) {
        for (var e : state.getValues().entrySet()) if (e.getKey().getName().equals("sealed")) return Boolean.TRUE.equals(e.getValue());
        return false;
    }

    private static JsonObject count(List<ItemStack> stacks) {
        final Map<String, Integer> counts = new TreeMap<>();
        for (ItemStack stack : stacks) if (!stack.isEmpty()) counts.merge(ForgeRegistries.ITEMS.getKey(stack.getItem()).toString(), stack.getCount(), Integer::sum);
        final JsonObject items = new JsonObject();
        counts.forEach(items::addProperty);
        return items;
    }

    private static List<ItemStack> contents(InventoryBlockEntity<?> entity) {
        final List<ItemStack> stacks = new ArrayList<>();
        for (int i = 0; i < entity.getInventory().getSlots(); i++) stacks.add(entity.getInventory().getStackInSlot(i));
        return stacks;
    }

    /** The player looks at a block. Food shelves have no screen, everything on them is in plain sight. */
    static void see(Minecraft mc, BlockPos pos) {
        if (FIRMALIFE && CompanionConfig.REMEMBER_CONTAINERS.get() && mc.level.getBlockEntity(pos) instanceof InventoryBlockEntity<?> shelf && FirmalifeBlocks.isShelf(shelf))
            store(mc, pos, shelf.getBlockState().getBlock().getName().getString(), contents(shelf));
    }

    /**
     * Sealing a vessel after its screen was closed, or a cellar, changes how long food keeps. TFC sends that along with
     * the block. Only the dates are taken over, and only while the contents are those the player has seen.
     */
    static void refreshFood(Minecraft mc) {
        if (!CompanionConfig.REMEMBER_CONTAINERS.get() || mc.screen instanceof AbstractContainerScreen<?>) return;
        final String dim = mc.level.dimension().location().toString();
        for (var e : WorldStore.containers().entrySet()) {
            final JsonObject c = e.getValue().getAsJsonObject();
            if (!c.has("food") || c.getAsJsonArray("food").isEmpty() || !c.get("dim").getAsString().equals(dim)) continue;
            final BlockPos pos = new BlockPos(c.get("x").getAsInt(), c.get("y").getAsInt(), c.get("z").getAsInt());
            if (!mc.level.isLoaded(pos) || !(mc.level.getBlockEntity(pos) instanceof InventoryBlockEntity<?> entity)) continue;
            final List<ItemStack> stacks = contents(entity);
            if (!count(stacks).equals(c.get("items"))) continue;
            final JsonArray food = FoodReader.read(stacks);
            if (food.equals(c.get("food"))) continue;
            final JsonObject copy = c.deepCopy();
            copy.add("food", food);
            put(e.getKey(), copy);
            return; // the map was replaced; the next one goes in the next round
        }
    }

    private static void store(Minecraft mc, BlockPos watching, String name, List<ItemStack> stacks) {
        final String key = mc.level.dimension().location() + "|" + watching.getX() + "," + watching.getY() + "," + watching.getZ();
        final JsonObject items = count(stacks);
        final JsonArray food = FoodReader.read(stacks);
        final JsonObject old = WorldStore.containers();
        if (old.has(key) ? old.getAsJsonObject(key).get("items").equals(items) && food.equals(old.getAsJsonObject(key).get("food")) : items.size() == 0) return;

        final JsonObject entry = new JsonObject();
        entry.addProperty("name", name);
        entry.addProperty("dim", mc.level.dimension().location().toString());
        entry.addProperty("x", watching.getX());
        entry.addProperty("y", watching.getY());
        entry.addProperty("z", watching.getZ());
        entry.addProperty("seen", System.currentTimeMillis());
        entry.add("items", items);
        entry.add("food", food);
        put(key, items.size() == 0 ? null : entry);
    }

    /** Forgets containers whose block is gone, checked only in loaded chunks near the player. */
    static void prune(Minecraft mc) {
        final String dim = mc.level.dimension().location().toString();
        for (var e : WorldStore.containers().entrySet()) {
            final JsonObject c = e.getValue().getAsJsonObject();
            if (!c.get("dim").getAsString().equals(dim)) continue;
            final BlockPos pos = new BlockPos(c.get("x").getAsInt(), c.get("y").getAsInt(), c.get("z").getAsInt());
            if (pos.distSqr(mc.player.blockPosition()) < 48 * 48 && mc.level.isLoaded(pos) && mc.level.getBlockEntity(pos) == null) {
                put(e.getKey(), null);
                return; // the map was replaced; the next one goes in the next round
            }
        }
    }

    private static void put(String key, JsonObject entry) {
        final JsonObject copy = new JsonObject();
        WorldStore.containers().entrySet().forEach(e -> copy.add(e.getKey(), e.getValue()));
        if (entry == null) copy.remove(key); else copy.add(key, entry);
        WorldStore.setContainers(copy);
    }
}
