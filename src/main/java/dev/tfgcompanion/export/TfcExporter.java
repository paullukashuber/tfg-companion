package dev.tfgcompanion.export;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import net.dries007.tfc.common.blocks.crop.CropBlock;
import net.dries007.tfc.common.capabilities.heat.HeatCapability;
import net.dries007.tfc.common.capabilities.heat.IHeat;
import net.dries007.tfc.common.recipes.TFCRecipeTypes;
import net.dries007.tfc.util.Fuel;
import net.dries007.tfc.util.Helpers;
import net.dries007.tfc.util.Metal;
import net.dries007.tfc.util.climate.ClimateRange;
import net.dries007.tfc.world.feature.vein.ClusterVeinConfig;
import net.dries007.tfc.world.feature.vein.DiscVeinConfig;
import net.dries007.tfc.world.feature.vein.IVeinConfig;
import net.dries007.tfc.world.feature.vein.PipeVeinConfig;
import net.dries007.tfc.world.feature.vein.VeinConfig;
import net.minecraft.client.multiplayer.ClientLevel;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.state.BlockState;

import java.util.LinkedHashMap;
import java.util.Map;

/** Metals, alloys, fuels, crops and ore veins as the running pack defines them. */
final class TfcExporter {
    static JsonObject export(ClientLevel level, MinecraftServer server, StackTable table) {
        final JsonObject o = new JsonObject();

        final JsonArray metals = new JsonArray();
        for (Metal metal : Metal.MANAGER.getValues()) {
            final JsonObject m = new JsonObject();
            m.addProperty("id", metal.getId().toString());
            m.addProperty("name", metal.getDisplayName().getString());
            m.addProperty("tier", metal.getTier());
            m.addProperty("melt", metal.getMeltTemperature());
            final ItemStack[] ingots = metal.getIngotIngredient() == null ? new ItemStack[0] : metal.getIngotIngredient().getItems();
            if (ingots.length > 0) {
                m.addProperty("icon", table.id(ingots[0]));
                final IHeat heat = HeatCapability.get(ingots[0]);
                if (heat != null) {
                    m.addProperty("forge", heat.getWorkingTemperature());
                    m.addProperty("weld", heat.getWeldingTemperature());
                }
            }
            metals.add(m);
        }
        o.add("metals", metals);

        final JsonArray alloys = new JsonArray();
        Helpers.getRecipes(level, TFCRecipeTypes.ALLOY).values().forEach(recipe -> {
            final JsonObject a = new JsonObject();
            a.addProperty("result", recipe.getResult().getId().toString());
            final JsonArray parts = new JsonArray();
            recipe.getRanges().forEach((metal, range) -> {
                final JsonObject p = new JsonObject();
                p.addProperty("metal", metal.get().getId().toString());
                p.addProperty("min", range.min());
                p.addProperty("max", range.max());
                parts.add(p);
            });
            a.add("parts", parts);
            alloys.add(a);
        });
        o.add("alloys", alloys);

        final JsonArray fuels = new JsonArray();
        for (Fuel fuel : Fuel.MANAGER.getValues()) {
            for (Item item : fuel.getValidItems()) {
                final JsonObject f = new JsonObject();
                f.addProperty("item", table.id(new ItemStack(item)));
                f.addProperty("temperature", fuel.getTemperature());
                f.addProperty("ticks", fuel.getDuration());
                f.addProperty("purity", fuel.getPurity());
                fuels.add(f);
            }
        }
        o.add("fuels", fuels);

        final JsonArray crops = new JsonArray();
        for (Block block : BuiltInRegistries.BLOCK) {
            if (!(block instanceof CropBlock crop)) continue;
            final ClimateRange range = crop.getClimateRange();
            final JsonObject c = new JsonObject();
            c.addProperty("name", block.getName().getString());
            c.addProperty("icon", table.id(block.getCloneItemStack(level, net.minecraft.core.BlockPos.ZERO, block.defaultBlockState())));
            c.addProperty("minTemp", range.getMinTemperature(false));
            c.addProperty("maxTemp", range.getMaxTemperature(false));
            c.addProperty("minHydration", range.getMinHydration(false));
            c.addProperty("maxHydration", range.getMaxHydration(false));
            c.addProperty("nutrient", crop.getPrimaryNutrient().name().toLowerCase(java.util.Locale.ROOT));
            crops.add(c);
        }
        o.add("crops", crops);

        // Singleplayer knows what really generates. Elsewhere the installed pack has to do, see PackVeins.
        final JsonArray veins = new JsonArray();
        if (server != null) {
            server.registryAccess().registryOrThrow(Registries.CONFIGURED_FEATURE).entrySet().forEach(e -> {
                if (e.getValue().config() instanceof IVeinConfig vein) veins.add(vein(e.getKey().location().toString(), vein, table));
            });
        } else PackVeins.load().forEach((id, config) -> veins.add(vein(id, config, table)));
        o.add("veins", veins);
        return o;
    }

    private static JsonObject vein(String id, IVeinConfig shape, StackTable table) {
        final VeinConfig config = shape.config();
        final JsonObject v = new JsonObject();
        if (shape instanceof ClusterVeinConfig c) v.addProperty("size", c.size());
        else if (shape instanceof DiscVeinConfig c) {
            v.addProperty("size", c.size());
            v.addProperty("height", c.height());
        } else if (shape instanceof PipeVeinConfig c) {
            v.addProperty("radius", c.radius());
            v.addProperty("height", c.height());
        }
        if (config.nearLava()) v.addProperty("lava", true);
        config.indicator().ifPresent(i -> {
            // Signs lie on the ground only above ore that comes within this many blocks of it.
            if (i.rarity() > 0) v.addProperty("signDepth", i.depth());
            if (i.undergroundCount() > 0) v.addProperty("caveSigns", true);
        });
        v.addProperty("id", id);
        v.addProperty("minY", config.minY());
        v.addProperty("maxY", config.maxY());
        v.addProperty("rarity", config.rarity());
        v.addProperty("density", config.density());
        // The heights then count from the ground, not from the bottom of the world.
        if (config.projectToSurface()) v.addProperty("surface", true);
        config.biomes().ifPresent(tag -> v.addProperty("biomes", tag.location().toString()));
        final Map<Integer, Double> ores = new LinkedHashMap<>();
        final JsonArray rocks = new JsonArray();
        config.states().forEach((rock, weighted) -> {
            final int stack = table.id(new ItemStack(rock));
            if (stack >= 0) rocks.add(stack);
            double sum = 0;
            for (var w : weighted.weightedValues()) sum += w.getSecond();
            for (var w : weighted.weightedValues()) {
                final BlockState state = w.getFirst();
                final int ore = table.id(new ItemStack(state.getBlock()));
                if (ore >= 0) ores.merge(ore, w.getSecond() / Math.max(sum, 1e-9) / config.states().size(), Double::sum);
            }
        });
        v.add("rocks", rocks);
        final JsonArray oreJson = new JsonArray();
        ores.forEach((ore, share) -> {
            final JsonArray pair = new JsonArray(2);
            pair.add(ore);
            pair.add(Math.round(share * 1000) / 1000.0);
            oreJson.add(pair);
        });
        v.add("ores", oreJson);
        config.indicator().ifPresent(indicator -> {
            final JsonArray samples = new JsonArray();
            indicator.states().values().stream().map(s -> table.id(new ItemStack(s.getBlock()))).filter(i -> i >= 0).distinct().forEach(samples::add);
            v.add("indicators", samples);
        });
        return v;
    }
}
