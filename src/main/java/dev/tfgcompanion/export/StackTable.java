package dev.tfgcompanion.export;

import com.google.gson.JsonArray;
import dev.emi.emi.api.stack.EmiIngredient;
import dev.emi.emi.api.stack.EmiStack;
import dev.emi.emi.api.stack.serializer.EmiIngredientSerializer;
import net.minecraft.ChatFormatting;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.material.Fluid;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Numbers every distinct item, fluid and ingredient list once, so recipes can refer to them by index.
 * A stack's index is also its position in the icon atlas. Used by one thread at a time.
 */
final class StackTable {
    private record Key(Object item, CompoundTag nbt) {}

    final List<EmiStack> stacks = new ArrayList<>();
    final JsonArray stackJson = new JsonArray();
    final JsonArray listJson = new JsonArray();
    private final Map<Key, Integer> ids = new HashMap<>();
    private final Map<List<Integer>, Integer> lists = new HashMap<>();

    /** Drops formatting codes, which many machine names contain. */
    static String plain(String text) {
        return ChatFormatting.stripFormatting(text).trim();
    }

    int id(ItemStack stack) {
        return id(EmiStack.of(stack));
    }

    int id(EmiStack stack) {
        if (stack.isEmpty()) return -1;
        final CompoundTag nbt = stack.getNbt();
        return ids.computeIfAbsent(new Key(stack.getKey(), nbt == null || nbt.isEmpty() ? null : nbt.copy()), k -> {
            String name;
            try {
                name = stack.getName().getString();
            } catch (Exception e) {
                name = stack.getId().toString();
            }
            // All circuits share one name; the number is what matters.
            if (nbt != null && stack.getId().toString().equals("gtceu:programmed_circuit")) name += " " + nbt.getInt("Configuration");
            final JsonArray json = new JsonArray(4);
            json.add(stack.getId().toString());
            json.add(plain(name));
            json.add(stack.getKey() instanceof Fluid ? 1 : stack.getItemStack().isEmpty() ? 2 : 0);
            // Marks a special version, such as a filled mold. Counting items by id cannot tell it from the plain one.
            if (nbt != null && !nbt.isEmpty() && !(nbt.size() == 1 && nbt.contains("Damage") && nbt.getInt("Damage") == 0)) json.add(1);
            stackJson.add(json);
            stacks.add(stack.copy().setAmount(1));
            return stacks.size() - 1;
        });
    }

    /** A single stack is its id; a choice of several is encoded as -2 - (index into the list table). -1 is empty. */
    int ingredient(EmiIngredient ingredient) {
        final List<EmiStack> options = ingredient.getEmiStacks();
        if (options.isEmpty()) return -1;
        if (options.size() == 1) return id(options.get(0));
        final List<Integer> list = options.stream().map(this::id).filter(i -> i >= 0).distinct().toList();
        if (list.isEmpty()) return -1;
        if (list.size() == 1) return list.get(0);
        return -2 - lists.computeIfAbsent(list, k -> {
            final JsonArray json = new JsonArray(2);
            final JsonArray members = new JsonArray(list.size());
            list.forEach(members::add);
            json.add(tag(ingredient));
            json.add(members);
            listJson.add(json);
            return listJson.size() - 1;
        });
    }

    /** "#item:forge:ingots/iron" for tags, empty otherwise. */
    private static String tag(EmiIngredient ingredient) {
        try {
            var json = EmiIngredientSerializer.getSerialized(ingredient);
            if (json != null && json.isJsonObject() && json.getAsJsonObject().has("id")) {
                json = json.getAsJsonObject().get("id");
            }
            if (json != null && json.isJsonPrimitive() && json.getAsString().startsWith("#")) return json.getAsString();
        } catch (Exception ignored) {
            // Only cosmetic.
        }
        return "";
    }
}
