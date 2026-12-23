package dev.tfgcompanion.live;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.dries007.tfc.common.capabilities.VesselLike;
import net.dries007.tfc.common.capabilities.food.FoodCapability;
import net.dries007.tfc.common.capabilities.food.FoodTrait;
import net.dries007.tfc.common.capabilities.food.IFood;
import net.dries007.tfc.common.capabilities.food.Nutrient;
import net.minecraft.world.item.ItemStack;
import net.minecraftforge.registries.ForgeRegistries;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;

/**
 * What food there is and when it goes bad, as the item tooltip says it. Rows are {"id", "n", "rot", "hunger",
 * "nut": five nutrients, "fx"?: the pack's own nutrients, which are
 * effects such as "toxins" or "warming", "traits"?, "in"?: the vessel it is in, "name"?: for meals, which differ by ingredients}.
 * "rot" is a calendar tick, 0 for rotten and -1 for never.
 */
final class FoodReader {
    static JsonArray read(List<ItemStack> stacks) {
        final Map<String, JsonObject> rows = new TreeMap<>();
        for (ItemStack stack : stacks) {
            add(rows, stack, null);
            final VesselLike vessel = VesselLike.get(stack);
            if (vessel == null || vessel.mode() != VesselLike.Mode.INVENTORY) continue;
            for (int i = 0; i < vessel.getSlots(); i++) add(rows, vessel.getStackInSlot(i), stack);
        }
        final JsonArray out = new JsonArray();
        rows.values().forEach(out::add);
        return out;
    }

    private static void add(Map<String, JsonObject> rows, ItemStack stack, @Nullable ItemStack in) {
        final IFood food = stack.isEmpty() ? null : FoodCapability.get(stack);
        if (food == null) return;
        final JsonObject row = new JsonObject();
        row.addProperty("id", ForgeRegistries.ITEMS.getKey(stack.getItem()).toString());
        final long date = food.getRottenDate();
        row.addProperty("rot", date == Long.MIN_VALUE ? 0 : date == Long.MAX_VALUE ? -1 : Math.max(1, date));
        row.addProperty("hunger", food.getData().hunger());
        final JsonArray nutrients = new JsonArray(), effects = new JsonArray();
        for (Nutrient n : Nutrient.VALUES) {
            final float value = food.getData().nutrient(n);
            if (n.ordinal() < 5) nutrients.add(Math.round(value * 100) / 100.0);
            else if (value > 0) effects.add(n.getSerializedName());
        }
        row.add("nut", nutrients);
        if (!effects.isEmpty()) row.add("fx", effects);
        final List<String> traits = new ArrayList<>();
        for (FoodTrait t : food.getTraits()) if (FoodTrait.getId(t) != null) traits.add(FoodTrait.getId(t).getPath());
        if (!traits.isEmpty()) {
            final JsonArray a = new JsonArray();
            traits.stream().sorted().forEach(a::add);
            row.add("traits", a);
        }
        if (in != null) row.addProperty("in", in.getHoverName().getString());
        final JsonObject same = rows.putIfAbsent(row.toString(), row);
        final JsonObject target = same == null ? row : same;
        target.addProperty("n", (target.has("n") ? target.get("n").getAsInt() : 0) + stack.getCount());
    }
}
