package dev.tfgcompanion.smith;

import dev.tfgcompanion.CompanionClient;
import dev.tfgcompanion.CompanionConfig;
import dev.tfgcompanion.live.WorldStore;
import net.dries007.tfc.client.screen.AnvilScreen;
import net.dries007.tfc.common.blockentities.AnvilBlockEntity;
import net.dries007.tfc.common.capabilities.Capabilities;
import net.dries007.tfc.common.capabilities.forge.ForgeRule;
import net.dries007.tfc.common.capabilities.forge.ForgeStep;
import net.dries007.tfc.common.capabilities.forge.ForgeSteps;
import net.dries007.tfc.common.capabilities.forge.Forging;
import net.dries007.tfc.common.capabilities.forge.ForgingBonus;
import net.dries007.tfc.common.capabilities.heat.HeatCapability;
import net.dries007.tfc.common.capabilities.heat.IHeat;
import net.dries007.tfc.common.recipes.AnvilRecipe;
import net.dries007.tfc.config.TFCConfig;
import net.minecraft.Util;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.network.chat.Component;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraftforge.client.event.ScreenEvent;
import net.minecraftforge.eventbus.api.IEventBus;
import org.jetbrains.annotations.Nullable;

import java.util.Arrays;
import java.util.List;

/** Reads the open anvil, solves it, and draws the answer above the anvil screen. Never clicks anything itself. */
public final class AnvilGuide {
    /** Everything the overlay and the website need to know about the item on the anvil. */
    public record State(AnvilRecipe recipe, ItemStack item, int work, int target, int leeway, int last, int second, int third, int total,
                        List<Integer> steps, int optimalTotal, @Nullable ForgingBonus bonus, int spare,
                        float temperature, float workingTemperature) {
        /** Not forged by the player yet, so nothing about the solution may be shown. */
        public boolean locked() { return !WorldStore.guided(recipe.getId().toString()); }
        public boolean tooCold() { return workingTemperature > 0 && temperature < workingTemperature; }
    }

    private record Key(int target, int leeway, List<ForgeRule> rules) {}

    private static Key cachedKey;
    private static ForgeSolver cachedSolver;

    public static void register(IEventBus bus) {
        bus.addListener((ScreenEvent.Render.Post e) -> {
            if (e.getScreen() instanceof AnvilScreen screen && CompanionConfig.ANVIL_GUIDE.get()) draw(screen, e.getGuiGraphics());
        });
    }

    private static @Nullable State before;
    private static @Nullable Item beforeItem;

    /**
     * Notices when the player finishes an item: the piece on the anvil was a hit or a few away from done, and in its
     * place now lies the result. A hit or two may arrive together on a slow connection.
     */
    public static void tick(Minecraft mc) {
        if (!(mc.screen instanceof AnvilScreen screen) || mc.level == null) {
            before = null;
            return;
        }
        final AnvilBlockEntity anvil = screen.getMenu().getBlockEntity();
        final Item item = input(anvil).getItem();
        if (before != null && item != beforeItem) {
            if (before.total > 0 && !before.steps.isEmpty() && before.steps.size() <= 3 && input(anvil).is(before.recipe.getResultItem(mc.level.registryAccess()).getItem())
                    && WorldStore.addForged(before.recipe.getId().toString()) && CompanionConfig.EARN_ANVIL_GUIDE.get() && CompanionConfig.ANVIL_GUIDE.get()) {
                CompanionClient.say(Component.translatable("tfgcompanion.anvil.unlocked", input(anvil).getHoverName()));
            }
            before = null;
        }
        final State now = read(anvil);
        if (now != null) {
            before = now;
            beforeItem = item;
        }
    }

    private static ItemStack input(AnvilBlockEntity anvil) {
        return anvil.getCapability(Capabilities.ITEM).map(c -> c.getStackInSlot(AnvilBlockEntity.SLOT_INPUT_MAIN)).orElse(ItemStack.EMPTY);
    }

    private static ForgeSolver solver(int target, int leeway, ForgeRule[] rules) {
        final Key key = new Key(target, leeway, List.of(rules));
        if (!key.equals(cachedKey)) {
            cachedSolver = new ForgeSolver(target, leeway, Arrays.stream(rules).map(r -> ForgeSolver.Rule.parse(r.name())).toList());
            cachedKey = key;
        }
        return cachedSolver;
    }

    private static int ordinal(@Nullable ForgeStep step) {
        return step == null ? -1 : step.ordinal();
    }

    /** State of the anvil the player has open, or null if none is open or no plan is selected. */
    @Nullable
    public static State read() {
        final Minecraft mc = Minecraft.getInstance();
        return mc.screen instanceof AnvilScreen screen ? read(screen.getMenu().getBlockEntity()) : null;
    }

    @Nullable
    private static State read(AnvilBlockEntity anvil) {
        final Forging forging = anvil.getMainInputForging();
        if (forging == null || anvil.getLevel() == null) return null;
        final AnvilRecipe recipe = forging.getRecipe(anvil.getLevel());
        if (recipe == null) return null;

        final ItemStack stack = input(anvil);
        final int target = forging.getWorkTarget(), leeway = TFCConfig.SERVER.anvilAcceptableWorkRange.get();
        final ForgeSteps done = forging.getSteps();
        final int last = ordinal(done.last()), second = ordinal(done.secondLast()), third = ordinal(done.thirdLast());
        final List<Integer> steps = solver(target, leeway, recipe.getRules()).solve(forging.getWork(), last, second, third);
        AnvilTargets.learn(recipe, target);

        // Same arithmetic as AnvilBlockEntity.work, including TFC's own idea of the optimum.
        ForgingBonus bonus = null;
        int spare = 0;
        final int optimal = ForgeRule.calculateOptimalStepsToTarget(target, recipe.getRules());
        if (recipe.shouldApplyForgingBonus() && !steps.isEmpty()) {
            final int total = done.total() + steps.size();
            bonus = ForgingBonus.byRatio((float) total / optimal);
            while (spare < 99 && ForgingBonus.byRatio((float) (total + spare + 1) / optimal) == bonus) spare++;
        }
        final IHeat heat = HeatCapability.get(stack);
        return new State(recipe, stack, forging.getWork(), target, leeway, last, second, third, done.total(), steps, optimal, bonus, spare,
                heat == null ? 0 : heat.getTemperature(), heat == null ? 0 : heat.getWorkingTemperature());
    }

    private static void draw(AnvilScreen screen, GuiGraphics graphics) {
        final State state = read(screen.getMenu().getBlockEntity());
        if (state == null) return;
        final Font font = Minecraft.getInstance().font;
        final int left = screen.getGuiLeft(), width = screen.getXSize(), height = 26, top = Math.max(0, screen.getGuiTop() - height - 1);

        graphics.pose().pushPose();
        graphics.pose().translate(0, 0, 200);
        graphics.fill(left, top, left + width, top + height, 0xF0181410);
        graphics.renderOutline(left, top, width, height, 0xFF8A6A3A);

        if (state.locked()) {
            graphics.drawString(font, Component.translatable("tfgcompanion.anvil.locked"), left + 5, top + 4, 0xFFE9D8B4);
            graphics.drawString(font, Component.translatable("tfgcompanion.anvil.locked2"), left + 5, top + 15, 0xFFB8B0A0);
            graphics.pose().popPose();
            return;
        }
        if (state.steps.isEmpty()) {
            graphics.drawString(font, Component.translatable("tfgcompanion.anvil.unsolvable"), left + 5, top + 9, 0xFF6B5A);
            graphics.pose().popPose();
            return;
        }

        // Runs of the same button are drawn once with a count, so long sequences still fit.
        int x = left + 5;
        for (int i = 0; i < state.steps.size(); ) {
            final int step = state.steps.get(i);
            int run = i;
            while (run < state.steps.size() && state.steps.get(run) == step) run++;
            if (i == 0) graphics.fill(x - 1, top + 3, x + 11, top + 15, 0xFF3FA34D);
            AnvilScreen.drawStepIcon(graphics, ForgeStep.VALUES[step], x, top + 4);
            x += 11;
            if (run - i > 1) {
                final String count = "×" + (run - i);
                graphics.drawString(font, count, x, top + 5, 0xFFE9D8B4);
                x += font.width(count);
            }
            x += 4;
            i = run;
        }

        final Component status;
        final int color;
        if (state.tooCold()) {
            status = Component.translatable("tfgcompanion.anvil.cold", Math.round(state.temperature), Math.round(state.workingTemperature));
            color = 0xFF7FB8FF;
        } else if (state.bonus == null) {
            status = Component.translatable("tfgcompanion.anvil.hits", state.steps.size());
            color = 0xFFB8B0A0;
        } else {
            status = Component.translatable("tfgcompanion.anvil.rating", state.steps.size(),
                    Component.translatable("tfgcompanion.bonus." + state.bonus.name().toLowerCase(java.util.Locale.ROOT)), state.spare);
            color = state.bonus == ForgingBonus.PERFECTLY_FORGED ? 0xFF7BE08A : 0xFFF0C060;
        }
        graphics.drawString(font, status, left + 5, top + 16, color);

        // Outline the button to press next.
        final ForgeStep next = ForgeStep.VALUES[state.steps.get(0)];
        final int bx = left + next.buttonX(), by = screen.getGuiTop() + next.buttonY();
        final int pulse = 160 + (int) (95 * Math.sin(Util.getMillis() / 180.0));
        final int outline = pulse << 24 | (state.tooCold() ? 0x7FB8FF : 0x5CFF7A);
        graphics.renderOutline(bx - 1, by - 1, 18, 18, outline);
        graphics.renderOutline(bx - 2, by - 2, 20, 20, outline);
        graphics.pose().popPose();
    }
}
