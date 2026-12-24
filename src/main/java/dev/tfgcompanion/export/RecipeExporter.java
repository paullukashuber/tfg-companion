package dev.tfgcompanion.export;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.gregtechceu.gtceu.api.recipe.GTRecipe;
import com.gregtechceu.gtceu.api.recipe.RecipeCondition;
import dev.emi.emi.api.EmiApi;
import dev.emi.emi.api.recipe.EmiCraftingRecipe;
import dev.emi.emi.api.recipe.EmiRecipe;
import dev.emi.emi.api.recipe.EmiRecipeCategory;
import dev.emi.emi.api.stack.EmiIngredient;
import dev.emi.emi.api.stack.EmiStack;
import dev.tfgcompanion.TfgCompanion;
import net.dries007.tfc.common.capabilities.forge.ForgeRule;
import net.dries007.tfc.common.recipes.AnvilRecipe;
import net.dries007.tfc.common.recipes.HeatingRecipe;
import net.dries007.tfc.common.recipes.WeldingRecipe;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.crafting.AbstractCookingRecipe;
import net.minecraft.world.item.crafting.Recipe;
import net.minecraft.world.item.crafting.RecipeManager;

import java.io.IOException;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** Turns everything EMI knows into compact, chunked JSON. Runs on a worker thread; EMI's baked lists are immutable. */
final class RecipeExporter {
    private static final int CHUNK = 20_000;
    /** Not ways to make something: lookups, tag listings and structure previews. */
    private static final Set<String> SKIP = Set.of("emi:tag", "emi:info", "emi:fuel", "emi:composting", "emi:ingredient", "emi:anvil_repairing",
            "emi:grinding", "gtceu:multiblock_info", "gtceu:programmed_circuit", "gtceu:ore_processing_diagram", "gtceu:ore_vein_diagram",
            "gtceu:bedrock_fluid_diagram", "gtceu:bedrock_ore_diagram");

    /** Stand-ins that show the dimension a recipe needs. Nobody has to hand one in, and the conditions say the same. */
    private static final Pattern MARKER = Pattern.compile("^(gtceu:\\w+_marker|tfg:marker/\\w+)$");
    private static final Pattern DIMENSION = Pattern.compile("ResourceKey\\[[^/\\]]*/ (?:\\w+:)?(\\w+)]");

    static int export(StackTable table, DataWriter out, RecipeManager manager, JsonObject meta) throws IOException {
        final JsonArray categories = new JsonArray();
        final Map<EmiRecipeCategory, Integer> categoryIds = new HashMap<>();
        final Map<EmiRecipe, Integer> index = new java.util.IdentityHashMap<>();
        final Map<String, Integer> broken = new LinkedHashMap<>();
        final JsonArray fuels = new JsonArray();
        final Map<EmiRecipeCategory, Integer> fuelsPerCategory = new LinkedHashMap<>();
        JsonArray chunk = new JsonArray();
        int count = 0, chunks = 0;

        for (EmiRecipe recipe : EmiApi.getRecipeManager().getRecipes()) {
            final EmiRecipeCategory category = recipe.getCategory();
            if (SKIP.contains(category.getId().toString())) continue;
            try {
                final GTRecipe generator = generator(recipe, manager);
                final boolean makesNothing = recipe.getOutputs().stream().allMatch(EmiStack::isEmpty);
                if (makesNothing && generator == null) continue;
                final int cat = categoryIds.computeIfAbsent(category, c -> {
                    final JsonObject o = new JsonObject();
                    o.addProperty("id", c.getId().toString());
                    o.addProperty("name", c.getName().getString());
                    final JsonArray machines = new JsonArray();
                    for (EmiIngredient w : EmiApi.getRecipeManager().getWorkstations(c)) machines.add(table.ingredient(w));
                    o.add("machines", machines);
                    categories.add(o);
                    return categories.size() - 1;
                });
                if (generator != null) {
                    fuels.add(fuel(recipe, generator, cat, table));
                    fuelsPerCategory.merge(category, 1, Integer::sum);
                }
                // Most generators only make power. As recipes they would lead nowhere.
                if (makesNothing) continue;
                chunk.add(encode(recipe, cat, table, manager));
                index.put(recipe, count++);
            } catch (Exception e) {
                if (broken.merge(category.getId().toString(), 1, Integer::sum) == 1) TfgCompanion.LOG.warn("Skipping recipe {}", recipe.getId(), e);
            }
            if (chunk.size() == CHUNK) {
                out.json("recipes-" + chunks++ + ".json", chunk);
                chunk = new JsonArray();
            }
            if (Thread.interrupted()) throw new IOException("cancelled");
        }
        out.json("recipes-" + chunks++ + ".json", chunk);
        if (!broken.isEmpty()) TfgCompanion.LOG.warn("Recipes that could not be read, by category: {}", broken);
        out.json("fuels.json", fuels);
        final Map<String, Integer> found = new LinkedHashMap<>();
        fuelsPerCategory.forEach((c, n) -> found.put(c.getId().toString(), n));
        TfgCompanion.LOG.info("Fuels by category: {}", found);
        meta.add("categories", categories);
        meta.addProperty("recipeChunks", chunks);
        meta.addProperty("recipes", count);
        meta.add("defaults", defaults(table, index));
        return count;
    }

    /** Recipes the player picked as default in EMI, as [stack, recipe] pairs. EMI internals, so strictly optional. */
    private static JsonArray defaults(StackTable table, Map<EmiRecipe, Integer> index) {
        final JsonArray result = new JsonArray();
        try {
            for (var map : List.of(dev.emi.emi.bom.BoM.defaultRecipes, dev.emi.emi.bom.BoM.addedRecipes)) {
                map.forEach((ingredient, recipe) -> {
                    final Integer r = index.get(recipe);
                    if (r == null || ingredient.getEmiStacks().size() != 1) return;
                    final JsonArray pair = new JsonArray(2);
                    pair.add(table.id(ingredient.getEmiStacks().get(0)));
                    pair.add(r);
                    result.add(pair);
                });
            }
        } catch (Throwable t) {
            TfgCompanion.LOG.warn("EMI default recipes unavailable: {}", t.toString());
        }
        return result;
    }

    /** The recipe behind an EMI entry if it produces power. */
    private static GTRecipe generator(EmiRecipe recipe, RecipeManager manager) {
        final ResourceLocation id = realId(recipe);
        return id != null && manager.byKey(id).orElse(null) instanceof GTRecipe gt && gt.getOutputEUt().getTotalEU() > 0 ? gt : null;
    }

    /** [category, inputs, outputs, EU/t, ticks, conditions] */
    private static JsonArray fuel(EmiRecipe recipe, GTRecipe gt, int category, StackTable table) {
        final JsonArray json = new JsonArray(6);
        json.add(category);
        json.add(merge(recipe.getInputs(), table));
        json.add(merge(recipe.getOutputs(), table));
        json.add(gt.getOutputEUt().getTotalEU());
        json.add(gt.duration);
        json.add(conditions(gt));
        return json;
    }

    private static JsonArray conditions(GTRecipe gt) {
        final JsonArray conditions = new JsonArray();
        for (RecipeCondition<?> c : gt.conditions) conditions.add(DIMENSION.matcher(c.getTooltips().getString()).replaceAll(m -> m.group(1).replace('_', ' ')));
        return conditions;
    }

    /** [category, id, inputs, outputs, catalysts, extra]; inputs and outputs are flat [ingredient, amount, chance, ...]. */
    private static JsonArray encode(EmiRecipe recipe, int category, StackTable table, RecipeManager manager) {
        final JsonArray json = new JsonArray(6);
        json.add(category);
        final ResourceLocation id = realId(recipe);
        json.add(id == null ? "" : id.toString());

        final List<EmiIngredient> inputs = recipe.getInputs();
        json.add(merge(inputs, table));
        json.add(merge(recipe.getOutputs(), table));
        final JsonArray catalysts = new JsonArray();
        for (EmiIngredient c : recipe.getCatalysts()) if (!c.isEmpty()) catalysts.add(table.ingredient(c));
        json.add(catalysts);

        final JsonObject extra = extra(id, manager);
        if (recipe instanceof EmiCraftingRecipe crafting && !crafting.shapeless && inputs.size() <= 9) {
            final JsonArray grid = new JsonArray(9);
            for (EmiIngredient i : inputs) grid.add(table.ingredient(i));
            extra.add("grid", grid);
        }
        if (extra.size() > 0) json.add(extra);
        return json;
    }

    private static JsonArray merge(List<? extends EmiIngredient> ingredients, StackTable table) {
        final Map<List<Object>, Long> merged = new LinkedHashMap<>();
        for (EmiIngredient i : ingredients) {
            if (i.isEmpty() || i.getEmiStacks().stream().allMatch(s -> MARKER.matcher(s.getId().toString()).find())) continue;
            final int id = table.ingredient(i);
            if (id != -1) merged.merge(List.of(id, i.getChance()), Math.max(1, i.getAmount()), Long::sum);
        }
        final JsonArray json = new JsonArray(merged.size() * 3);
        merged.forEach((key, amount) -> {
            json.add((Integer) key.get(0));
            json.add(amount);
            json.add(Math.round((Float) key.get(1) * 10000) / 10000.0);
        });
        return json;
    }

    /** The pack's JEI bridge wraps ids as toomanyrecipeviewers:/namespace/path. Undo that to find the actual recipe. */
    private static ResourceLocation realId(EmiRecipe recipe) {
        final ResourceLocation id = recipe.getId();
        if (id == null || !id.getNamespace().equals("toomanyrecipeviewers") || !id.getPath().startsWith("/")) return id;
        final int split = id.getPath().indexOf('/', 1);
        final ResourceLocation real = split < 0 ? null : ResourceLocation.tryBuild(id.getPath().substring(1, split), id.getPath().substring(split + 1));
        return real == null ? id : real;
    }

    private static JsonObject extra(ResourceLocation id, RecipeManager manager) {
        final JsonObject o = new JsonObject();
        final Recipe<?> recipe = id == null ? null : manager.byKey(id).orElse(null);
        if (recipe instanceof GTRecipe gt) {
            final long in = gt.getInputEUt().getTotalEU(), out = gt.getOutputEUt().getTotalEU();
            if (in > 0) {
                o.addProperty("eu", in);
                o.addProperty("volt", gt.getInputEUt().voltage());
            } else if (out > 0) o.addProperty("eu", -out);
            o.addProperty("ticks", gt.duration);
            if (gt.data.contains("ebf_temp")) o.addProperty("coil", gt.data.getInt("ebf_temp"));
            if (gt.data.contains("fusion_tier")) o.addProperty("fusion", gt.data.getInt("fusion_tier"));
            final JsonArray conditions = conditions(gt);
            if (!conditions.isEmpty()) o.add("conditions", conditions);
        } else if (recipe instanceof AnvilRecipe anvil) {
            o.addProperty("tier", anvil.getMinTier());
            if (anvil.shouldApplyForgingBonus()) o.addProperty("bonus", true);
            final JsonArray rules = new JsonArray();
            for (ForgeRule rule : anvil.getRules()) rules.add(rule.name());
            o.add("rules", rules);
        } else if (recipe instanceof HeatingRecipe heating) {
            o.addProperty("heat", heating.getTemperature());
        } else if (recipe instanceof WeldingRecipe welding) {
            for (int tier = 0; tier <= 7; tier++) if (welding.isCorrectTier(tier)) {
                o.addProperty("tier", tier);
                break;
            }
        } else if (recipe instanceof AbstractCookingRecipe cooking) {
            o.addProperty("ticks", cooking.getCookingTime());
        }
        return o;
    }
}
