package dev.tfgcompanion.live;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.gregtechceu.gtceu.api.machine.MetaMachine;
import com.gregtechceu.gtceu.common.machine.storage.DrumMachine;
import com.gregtechceu.gtceu.common.machine.storage.QuantumTankMachine;
import dev.tfgcompanion.CompanionConfig;
import net.dries007.tfc.common.blockentities.BarrelBlockEntity;
import net.dries007.tfc.common.blockentities.InventoryBlockEntity;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.gui.screens.inventory.InventoryScreen;
import net.minecraft.core.BlockPos;
import net.minecraft.world.Container;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.inventory.ResultSlot;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.ChestBlock;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.ChestType;
import net.minecraftforge.common.capabilities.ForgeCapabilities;
import net.minecraftforge.event.entity.player.PlayerInteractEvent;
import net.minecraftforge.eventbus.api.IEventBus;
import net.minecraftforge.fluids.FluidStack;
import net.minecraftforge.fml.ModList;
import net.minecraftforge.registries.ForgeRegistries;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.TreeMap;

/**
 * Remembers the contents of block containers the player opened. This only records what was on screen anyway,
 * so it works on any server and shows nothing the player has not seen. Tanks count once the player has looked at them:
 * what is in them is what the block overlay (Jade) shows. They have "fluids", mB by id, even when they are empty.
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
        if (!CompanionConfig.REMEMBER_CONTAINERS.get()) return;
        if (FIRMALIFE && mc.level.getBlockEntity(pos) instanceof InventoryBlockEntity<?> shelf && FirmalifeBlocks.isShelf(shelf)) {
            store(mc, pos, shelf.getBlockState().getBlock().getName().getString(), contents(shelf));
            return;
        }
        final JsonObject fluids = fluids(mc.level, pos), old = WorldStore.containers().getAsJsonObject(key(mc, pos));
        if (fluids == null) return;
        // The items in a barrel stay unknown until it is opened.
        if (old == null) store(mc, pos, ChatFormatting.stripFormatting(mc.level.getBlockState(pos).getBlock().getName().getString()), List.of());
        else if (!fluids.equals(old.get("fluids"))) put(key(mc, pos), withFluids(old, fluids));
    }

    /** What is in a block made to store fluids, null for any other block. Machines use up what is in them, so they do not count. */
    private static @Nullable JsonObject fluids(Level level, BlockPos pos) {
        final JsonObject out = new JsonObject();
        if (level.getBlockEntity(pos) instanceof BarrelBlockEntity barrel) {
            barrel.getCapability(ForgeCapabilities.FLUID_HANDLER).ifPresent(tank -> {
                for (int i = 0; i < tank.getTanks(); i++) add(out, tank.getFluidInTank(i), tank.getFluidInTank(i).getAmount());
            });
            return out;
        }
        final MetaMachine machine = MetaMachine.getMachine(level, pos);
        if (machine instanceof DrumMachine drum) add(out, drum.getStored(), drum.getStored().getAmount());
        else if (machine instanceof QuantumTankMachine tank) add(out, tank.getStored(), tank.getStoredAmount());
        else return null;
        return out;
    }

    /** Fluids with extra data, such as potions, cannot be told apart by id. */
    private static void add(JsonObject fluids, FluidStack fluid, long amount) {
        if (!fluid.isEmpty() && !fluid.hasTag() && amount > 0) fluids.addProperty(ForgeRegistries.FLUIDS.getKey(fluid.getFluid()).toString(), amount);
    }

    private static @Nullable JsonObject withFluids(JsonObject container, @Nullable JsonObject fluids) {
        final boolean noItems = container.getAsJsonObject("items").size() == 0;
        if (fluids == null && noItems && !container.has("block")) return null;
        final JsonObject copy = container.deepCopy();
        copy.remove("fluids");
        if (fluids != null) copy.add("fluids", fluids);
        if (noItems) copy.addProperty("seen", System.currentTimeMillis());
        return copy;
    }

    /** Tanks fill and drain by themselves. Known ones are read again while they are loaded. */
    static void refreshFluids(Minecraft mc) {
        if (!CompanionConfig.REMEMBER_CONTAINERS.get()) return;
        final String dim = mc.level.dimension().location().toString();
        final JsonObject all = new JsonObject();
        boolean changed = false;
        for (var e : WorldStore.containers().entrySet()) {
            JsonObject c = e.getValue().getAsJsonObject();
            final BlockPos pos = new BlockPos(c.get("x").getAsInt(), c.get("y").getAsInt(), c.get("z").getAsInt());
            // A block that is gone is up to prune().
            if (c.has("fluids") && c.get("dim").getAsString().equals(dim) && mc.level.isLoaded(pos) && mc.level.getBlockEntity(pos) != null) {
                final JsonObject fluids = fluids(mc.level, pos);
                if (!c.get("fluids").equals(fluids)) {
                    c = withFluids(c, fluids);
                    changed = true;
                }
            }
            if (c != null) all.add(e.getKey(), c);
        }
        if (changed) WorldStore.setContainers(all);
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

    private static void store(Minecraft mc, BlockPos clicked, String name, List<ItemStack> stacks) {
        final BlockPos watching = home(mc, clicked);
        final String key = key(mc, watching);
        final JsonObject items = count(stacks);
        final JsonArray food = FoodReader.read(stacks);
        final JsonObject fluids = fluids(mc.level, watching), old = WorldStore.containers().getAsJsonObject(key);
        final boolean nothing = items.size() == 0 && fluids == null;
        if (old == null ? nothing : old.get("items").equals(items) && food.equals(old.get("food")) && Objects.equals(fluids, old.get("fluids"))) return;

        final JsonObject entry = new JsonObject();
        entry.addProperty("name", name);
        entry.addProperty("dim", mc.level.dimension().location().toString());
        entry.addProperty("x", watching.getX());
        entry.addProperty("y", watching.getY());
        entry.addProperty("z", watching.getZ());
        entry.addProperty("seen", System.currentTimeMillis());
        entry.add("items", items);
        entry.add("food", food);
        if (fluids != null) entry.add("fluids", fluids);
        ContainerNames.keep(entry, old);
        put(key, nothing && !entry.has("block") ? null : entry);
    }

    private static String key(Minecraft mc, BlockPos pos) {
        return mc.level.dimension().location() + "|" + pos.getX() + "," + pos.getY() + "," + pos.getZ();
    }

    /** A double chest is remembered at one of its halves, whichever was clicked. Brings what is known of the other half there. */
    private static BlockPos home(Minecraft mc, BlockPos pos) {
        final BlockState state = mc.level.getBlockState(pos);
        if (!(state.getBlock() instanceof ChestBlock) || state.getValue(ChestBlock.TYPE) == ChestType.SINGLE) return pos;
        final BlockPos other = pos.relative(ChestBlock.getConnectedDirection(state)), home = pos.compareTo(other) < 0 ? pos : other;
        final JsonObject joined = ContainerNames.join(WorldStore.containers(), key(mc, home == pos ? other : pos), key(mc, home), home.getX(), home.getY(), home.getZ());
        if (joined != WorldStore.containers()) WorldStore.setContainers(joined);
        return home;
    }

    /** Forgets containers whose block is gone and joins double chests, checked only in loaded chunks near the player. */
    static void prune(Minecraft mc) {
        final String dim = mc.level.dimension().location().toString();
        for (var e : WorldStore.containers().entrySet()) {
            final JsonObject c = e.getValue().getAsJsonObject();
            if (!c.get("dim").getAsString().equals(dim)) continue;
            final BlockPos pos = new BlockPos(c.get("x").getAsInt(), c.get("y").getAsInt(), c.get("z").getAsInt());
            if (pos.distSqr(mc.player.blockPosition()) >= 48 * 48 || !mc.level.isLoaded(pos)) continue;
            final JsonObject before = WorldStore.containers();
            if (mc.level.getBlockEntity(pos) == null) put(e.getKey(), null); else home(mc, pos);
            if (WorldStore.containers() != before) {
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
