package dev.tfgcompanion.hud;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import dev.tfgcompanion.CompanionConfig;
import dev.tfgcompanion.live.LiveState;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.resources.language.I18n;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraftforge.client.event.RenderGuiEvent;
import net.minecraftforge.eventbus.api.IEventBus;
import net.minecraftforge.registries.ForgeRegistries;

/** Checklist for the goals pinned from the website: what is still missing, counting opened containers and seen tanks too. */
public final class GoalHud {
    private static final int MAX_ROWS = 8;

    public static void register(IEventBus bus) {
        bus.addListener((RenderGuiEvent.Post e) -> draw(e.getGuiGraphics()));
    }

    private static boolean done(JsonObject row) {
        return row.get("have").getAsInt() >= row.get("count").getAsInt();
    }

    private static void draw(GuiGraphics graphics) {
        final Minecraft mc = Minecraft.getInstance();
        final JsonObject goal = LiveState.goal();
        if (goal == null || mc.options.hideGui || mc.options.renderDebug || mc.screen != null || !CompanionConfig.GOAL_HUD.get()) return;
        final Font font = mc.font;
        final JsonArray rows = new JsonArray();
        rows.addAll(goal.getAsJsonArray("items"));
        rows.addAll(goal.getAsJsonArray("fluids"));

        final String title = font.plainSubstrByWidth(goal.has("name") ? goal.get("name").getAsString() : I18n.get("tfgcompanion.goal.all"), 150);
        int width = font.width(title), missing = 0;
        for (JsonElement e : rows) {
            final JsonObject row = e.getAsJsonObject();
            if (done(row)) continue;
            if (missing++ < MAX_ROWS) width = Math.max(width, 14 + font.width(label(row, font)));
        }
        final int lines = Math.max(1, Math.min(missing, MAX_ROWS)) + (missing > MAX_ROWS ? 1 : 0);
        final int left = graphics.guiWidth() - width - 8 - CompanionConfig.HUD_X.get(), top = graphics.guiHeight() * CompanionConfig.HUD_Y.get() / 100;
        graphics.fill(left - 4, top - 3, left + width + 4, top + 12 + lines * 11, 0x90100C08);
        graphics.drawString(font, title, left, top, 0xFFF0C060);

        int y = top + 12, drawn = 0;
        for (JsonElement e : rows) {
            final JsonObject row = e.getAsJsonObject();
            if (done(row)) continue;
            if (drawn++ == MAX_ROWS) break;
            final ResourceLocation id = ResourceLocation.tryParse(row.getAsJsonArray("ids").get(0).getAsString());
            final Item item = id == null ? null : !row.has("fluid") ? ForgeRegistries.ITEMS.getValue(id) : ForgeRegistries.FLUIDS.containsKey(id) ? ForgeRegistries.FLUIDS.getValue(id).getBucket() : null;
            if (item != null) {
                graphics.pose().pushPose();
                graphics.pose().translate(left, y - 1, 0);
                graphics.pose().scale(0.625f, 0.625f, 1);
                graphics.renderItem(new ItemStack(item), 0, 0);
                graphics.pose().popPose();
            }
            graphics.drawString(font, label(row, font), left + 14, y, 0xFFE8E0D0);
            y += 11;
        }
        if (missing == 0) graphics.drawString(font, net.minecraft.network.chat.Component.translatable("tfgcompanion.goal.done"), left, y, 0xFF7BE08A);
        else if (missing > MAX_ROWS) graphics.drawString(font, "+" + (missing - MAX_ROWS), left + 14, y, 0xFFA09888);
    }

    private static String label(JsonObject row, Font font) {
        return row.get("have").getAsInt() + "/" + row.get("count").getAsInt() + (row.has("fluid") ? " mB " : " ") + font.plainSubstrByWidth(row.get("name").getAsString(), 120);
    }
}
