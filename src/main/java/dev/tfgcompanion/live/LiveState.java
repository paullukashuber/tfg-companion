package dev.tfgcompanion.live;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import dev.tfgcompanion.CompanionConfig;
import dev.tfgcompanion.TfgCompanion;
import dev.tfgcompanion.export.ExportManager;
import dev.tfgcompanion.smith.AnvilGuide;
import dev.tfgcompanion.smith.AnvilTargets;
import net.dries007.tfc.common.blocks.soil.FarmlandBlock;
import net.dries007.tfc.common.capabilities.food.Nutrient;
import net.dries007.tfc.common.capabilities.food.TFCFoodData;
import net.dries007.tfc.common.capabilities.heat.HeatCapability;
import net.dries007.tfc.util.calendar.Calendars;
import net.dries007.tfc.util.calendar.ICalendar;
import net.dries007.tfc.util.climate.Climate;
import net.minecraft.client.Minecraft;
import net.minecraft.client.player.LocalPlayer;
import net.minecraft.core.BlockPos;
import net.minecraft.world.item.ItemStack;
import net.minecraftforge.fml.ModList;
import net.minecraftforge.registries.ForgeRegistries;
import org.jetbrains.annotations.Nullable;

import java.util.HashMap;
import java.util.Map;

/** Builds an immutable JSON snapshot on the client thread twice a second. Web threads only ever read the string. */
public final class LiveState {
    private static volatile String json = "{\"inWorld\":false}";
    private static volatile @Nullable JsonObject goal;
    private static final boolean QUESTS = ModList.get().isLoaded("ftbquests");
    private static @Nullable JsonObject path;
    private static int ticks;
    private static boolean failed, pathFailed;

    public static String json() { return json; }
    /** What the HUD lists, see {@link Goals#view}. Null if nothing is pinned. */
    public static @Nullable JsonObject goal() { return goal; }

    public static void clear() {
        json = "{\"inWorld\":false}";
        goal = null;
        path = null;
    }

    public static void tick(Minecraft mc) {
        if (WorldStore.open(mc)) ticks = 0;
        ticks++;
        // Recipes arrive with the login packets, slightly before the integrated server is fully up.
        if (ticks == 40) AnvilTargets.computeAll(mc);
        AnvilGuide.tick(mc);
        if (ticks % 5 == 0) ContainerMemory.tick(mc);
        if (ticks % 100 == 0) ContainerMemory.prune(mc);
        if (ticks % 100 == 50) ContainerMemory.refreshFood(mc);
        // Seldom, because every change makes the website redraw.
        if (ticks % 200 == 150) ContainerMemory.refreshFluids(mc);
        // Not before the server has sent its calendar.
        if (ticks > 40 && ticks % 10 == 5) TimerWatch.tick(mc, 10);
        if (ticks > 40 && ticks % 20 == 15) MachineWatch.tick(mc, 20);
        if (ticks % 200 == 0) WorldStore.save();
        if (QUESTS && ticks % 100 == 60) {
            try {
                path = QuestBook.read();
            } catch (RuntimeException | LinkageError e) {
                if (!pathFailed) TfgCompanion.LOG.error("Could not read the quest book", e);
                pathFailed = true;
                path = null;
            }
        }
        if (ticks % 10 != 0) return;
        try {
            json = build(mc).toString();
        } catch (Exception e) {
            if (!failed) TfgCompanion.LOG.error("Could not read live state", e);
            failed = true;
        }
    }

    private static JsonObject build(Minecraft mc) {
        final LocalPlayer player = mc.player;
        final BlockPos pos = player.blockPosition();
        final JsonObject o = new JsonObject();
        o.addProperty("inWorld", true);
        o.addProperty("singleplayer", mc.getSingleplayerServer() != null);
        o.addProperty("dim", mc.level.dimension().location().toString());
        o.addProperty("x", pos.getX());
        o.addProperty("y", pos.getY());
        o.addProperty("z", pos.getZ());

        final ICalendar calendar = Calendars.CLIENT;
        o.addProperty("date", calendar.getCalendarTimeAndDate().getString());
        o.addProperty("month", calendar.getCalendarMonthOfYear().ordinal());
        o.addProperty("temperature", Climate.getTemperature(mc.level, pos));
        o.addProperty("avgTemperature", Climate.getAverageTemperature(mc.level, pos));
        o.addProperty("rainfall", Climate.getRainfall(mc.level, pos));
        o.addProperty("hydration", FarmlandBlock.getHydration(mc.level, pos.below()));

        o.addProperty("health", player.getHealth());
        o.addProperty("maxHealth", player.getMaxHealth());
        o.addProperty("food", player.getFoodData().getFoodLevel());
        if (player.getFoodData() instanceof TFCFoodData food) {
            o.addProperty("thirst", food.getThirst());
            final JsonObject nutrition = new JsonObject();
            for (Nutrient n : Nutrient.VALUES) nutrition.addProperty(n.getSerializedName(), food.getNutrition().getNutrient(n));
            o.add("nutrition", nutrition);
        }

        final Map<String, Integer> counts = new HashMap<>();
        final java.util.List<ItemStack> carried = new java.util.ArrayList<>();
        for (int i = 0; i < player.getInventory().getContainerSize(); i++) {
            final ItemStack stack = player.getInventory().getItem(i);
            carried.add(stack);
            if (!stack.isEmpty()) counts.merge(ForgeRegistries.ITEMS.getKey(stack.getItem()).toString(), stack.getCount(), Integer::sum);
        }
        final JsonObject items = new JsonObject();
        counts.forEach(items::addProperty);
        o.add("inventory", items);
        o.add("containers", WorldStore.containers());
        o.add("carriedFood", FoodReader.read(carried));
        o.addProperty("tick", Calendars.CLIENT.getTicks());
        o.add("timers", Timers.view(WorldStore.timers()));
        o.add("machines", WorldStore.machines());

        final ItemStack held = player.getMainHandItem();
        if (!held.isEmpty()) {
            final JsonObject h = new JsonObject();
            h.addProperty("id", ForgeRegistries.ITEMS.getKey(held.getItem()).toString());
            h.addProperty("name", held.getHoverName().getString());
            h.addProperty("temperature", HeatCapability.getTemperature(held));
            o.add("held", h);
        }

        final AnvilGuide.State anvil = AnvilGuide.read();
        if (anvil != null) {
            final JsonObject a = new JsonObject();
            a.addProperty("recipe", anvil.recipe().getId().toString());
            a.addProperty("total", anvil.total());
            a.addProperty("temperature", anvil.temperature());
            a.addProperty("workingTemperature", anvil.workingTemperature());
            o.add("anvil", a);
            if (anvil.locked()) a.addProperty("locked", true);
            else {
                a.addProperty("work", anvil.work());
                a.addProperty("target", anvil.target());
                if (anvil.bonus() != null) a.addProperty("bonus", anvil.bonus().name());
                a.addProperty("spare", anvil.spare());
                final JsonArray last = new JsonArray(), steps = new JsonArray();
                last.add(anvil.last());
                last.add(anvil.second());
                last.add(anvil.third());
                anvil.steps().forEach(steps::add);
                a.add("last", last);
                a.add("steps", steps);
            }
        }
        final Map<String, Integer> stock = new HashMap<>(counts);
        for (var c : WorldStore.containers().entrySet()) {
            final JsonObject container = c.getValue().getAsJsonObject();
            for (var e : container.getAsJsonObject("items").entrySet()) stock.merge(e.getKey(), e.getValue().getAsInt(), Integer::sum);
            // Super tanks hold more than an int.
            if (container.has("fluids")) for (var e : container.getAsJsonObject("fluids").entrySet())
                stock.put(Goals.FLUID + e.getKey(), (int) Math.min(Integer.MAX_VALUE, stock.getOrDefault(Goals.FLUID + e.getKey(), 0) + e.getValue().getAsLong()));
        }
        final JsonObject goals = Goals.view(WorldStore.goals(), stock);
        goal = goals.has("items") ? goals : null;
        o.add("goals", goals);
        if (path != null) o.add("path", path);
        o.addProperty("earnGuide", CompanionConfig.EARN_ANVIL_GUIDE.get());
        o.addProperty("forged", WorldStore.forgedCount());
        o.add("export", ExportManager.status());
        return o;
    }
}
