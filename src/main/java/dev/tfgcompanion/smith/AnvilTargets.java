package dev.tfgcompanion.smith;

import com.google.gson.JsonObject;
import dev.tfgcompanion.live.WorldStore;
import net.dries007.tfc.common.recipes.AnvilRecipe;
import net.dries007.tfc.common.recipes.TFCRecipeTypes;
import net.dries007.tfc.util.Helpers;
import net.minecraft.client.Minecraft;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.world.item.ItemStack;

/**
 * Where each recipe's target sits on the bar. It is derived from the world seed, so in singleplayer every target is
 * computed up front, while on a server each one is learnt the first time its plan is selected on an anvil.
 */
public final class AnvilTargets {
    private record Seeded(long seed) implements AnvilRecipe.Inventory {
        @Override public ItemStack getItem() { return ItemStack.EMPTY; }
        @Override public int getTier() { return 0; }
        @Override public long getSeed() { return seed; }
    }

    /** Fills in every target if this is a singleplayer world. Runs once per world load. */
    public static void computeAll(Minecraft mc) {
        final IntegratedServer server = mc.getSingleplayerServer();
        if (server == null || mc.level == null) return;
        final Seeded inventory = new Seeded(server.overworld().getSeed());
        final JsonObject targets = new JsonObject();
        Helpers.getRecipes(mc.level, TFCRecipeTypes.ANVIL).forEach((id, recipe) -> targets.addProperty(id.toString(), recipe.computeTarget(inventory)));
        WorldStore.setTargets(targets);
    }

    public static void learn(AnvilRecipe recipe, int target) {
        WorldStore.learnTarget(recipe.getId().toString(), target);
    }
}
