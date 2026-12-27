package dev.tfgcompanion;

import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.components.Button;
import net.minecraft.client.gui.components.ContainerObjectSelectionList;
import net.minecraft.client.gui.components.CycleButton;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.components.Tooltip;
import net.minecraft.client.gui.components.events.GuiEventListener;
import net.minecraft.client.gui.narration.NarratableEntry;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.CommonComponents;
import net.minecraft.network.chat.Component;
import net.minecraftforge.common.ForgeConfigSpec;
import net.minecraftforge.common.ForgeConfigSpec.ConfigValue;
import org.jetbrains.annotations.Nullable;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** The Config button in the mod list. Texts and limits come from {@link CompanionConfig}. Nothing changes before Done. */
final class SettingsScreen extends Screen {
    private static final List<ConfigValue<?>> INGAME = List.of(CompanionConfig.ANVIL_GUIDE, CompanionConfig.EARN_ANVIL_GUIDE, CompanionConfig.TIMER_MESSAGES, CompanionConfig.ALERT_SOUND,
            CompanionConfig.REMEMBER_CONTAINERS, CompanionConfig.GOAL_HUD, CompanionConfig.HUD_X, CompanionConfig.HUD_Y);
    private static final List<ConfigValue<?>> WEBSITE = List.of(CompanionConfig.WEB_ENABLED, CompanionConfig.PORT, CompanionConfig.ALLOW_LAN, CompanionConfig.AUTO_EXPORT);
    /** Read once, when the website starts. */
    private static final Set<ConfigValue<?>> RESTART = Set.of(CompanionConfig.WEB_ENABLED, CompanionConfig.PORT, CompanionConfig.ALLOW_LAN);

    private final Screen parent;
    private final Map<ConfigValue<?>, Object> changed = new LinkedHashMap<>();
    private final Set<ConfigValue<?>> invalid = new HashSet<>();
    private Rows rows;
    private Button done;

    SettingsScreen(Screen parent) {
        super(Component.translatable("tfgcompanion.config"));
        this.parent = parent;
    }

    @Override
    protected void init() {
        // Also runs when the window changes its size. What was typed but does not fit is dropped then.
        invalid.clear();
        rows = addRenderableWidget(new Rows());
        addRenderableWidget(Button.builder(CommonComponents.GUI_CANCEL, b -> onClose()).bounds(width / 2 - 155, height - 27, 150, 20).build());
        done = addRenderableWidget(Button.builder(CommonComponents.GUI_DONE, b -> save()).bounds(width / 2 + 5, height - 27, 150, 20).build());
    }

    @Override
    public void tick() {
        for (Row row : rows.children()) if (row.widget instanceof EditBox box) box.tick();
    }

    @Override
    public void render(GuiGraphics graphics, int mouseX, int mouseY, float partialTick) {
        super.render(graphics, mouseX, mouseY, partialTick);
        graphics.drawCenteredString(font, title, width / 2, 12, 0xFFFFFF);
    }

    @Override
    public void onClose() {
        minecraft.setScreen(parent);
    }

    @SuppressWarnings("unchecked")
    private void save() {
        changed.forEach((setting, value) -> ((ConfigValue<Object>) setting).set(value));
        if (!changed.isEmpty()) CompanionConfig.SPEC.save();
        onClose();
    }

    private AbstractWidget widget(ConfigValue<?> setting, Component label, ForgeConfigSpec.ValueSpec spec) {
        final Object now = changed.getOrDefault(setting, setting.get());
        if (now instanceof Boolean on) return CycleButton.onOffBuilder(on).displayOnlyValue().create(0, 0, 80, 20, label, (b, value) -> changed.put(setting, value));
        final EditBox box = new EditBox(font, 0, 0, 78, 18, label);
        box.setMaxLength(5);
        box.setFilter(s -> s.chars().allMatch(c -> c >= '0' && c <= '9'));
        box.setValue(now.toString());
        box.setResponder(s -> {
            final boolean fits = !s.isEmpty() && spec.test(Integer.valueOf(s));
            if (fits) {
                changed.put(setting, Integer.valueOf(s));
                invalid.remove(setting);
            } else invalid.add(setting);
            box.setTextColor(fits ? EditBox.DEFAULT_TEXT_COLOR : 0xFF5555);
            done.active = invalid.isEmpty();
        });
        return box;
    }

    private final class Rows extends ContainerObjectSelectionList<Row> {
        Rows() {
            super(SettingsScreen.this.minecraft, SettingsScreen.this.width, SettingsScreen.this.height, 32, SettingsScreen.this.height - 34, 25);
            addEntry(new Row(Component.translatable("tfgcompanion.config.ingame")));
            for (ConfigValue<?> setting : INGAME) addEntry(new Row(setting));
            addEntry(new Row(Component.translatable("tfgcompanion.config.website")));
            for (ConfigValue<?> setting : WEBSITE) addEntry(new Row(setting));
        }

        @Override
        public int getRowWidth() { return Math.min(340, width - 30); }

        @Override
        protected int getScrollbarPosition() { return (width + getRowWidth()) / 2 + 6; }
    }

    private final class Row extends ContainerObjectSelectionList.Entry<Row> {
        private final Component label;
        private final @Nullable AbstractWidget widget;
        private final @Nullable Tooltip tooltip;
        private final boolean restart;

        Row(Component heading) {
            label = heading;
            widget = null;
            tooltip = null;
            restart = false;
        }

        Row(ConfigValue<?> setting) {
            final ForgeConfigSpec.ValueSpec spec = CompanionConfig.SPEC.getSpec().get(setting.getPath());
            label = Component.translatable("tfgcompanion.config." + setting.getPath().get(1));
            tooltip = Tooltip.create(Component.literal(spec.getComment()));
            restart = RESTART.contains(setting);
            widget = widget(setting, label, spec);
            widget.setTooltip(tooltip);
        }

        @Override
        public void render(GuiGraphics graphics, int index, int top, int left, int rowWidth, int rowHeight, int mouseX, int mouseY, boolean hovered, float partialTick) {
            if (widget == null) {
                graphics.drawString(font, label.copy().withStyle(ChatFormatting.BOLD), left, top + 9, 0xFFFFFF);
                return;
            }
            graphics.drawString(font, label, left, top + (restart ? 1 : 6), 0xFFFFFF);
            if (restart) graphics.drawString(font, Component.translatable("tfgcompanion.config.restart"), left, top + 11, 0xA0A0A0);
            widget.setPosition(left + rowWidth - 84, top);
            widget.render(graphics, mouseX, mouseY, partialTick);
            if (hovered && !widget.isMouseOver(mouseX, mouseY)) setTooltipForNextRenderPass(tooltip.toCharSequence(minecraft));
        }

        @Override
        public List<? extends GuiEventListener> children() { return widget == null ? List.of() : List.of(widget); }

        @Override
        public List<? extends NarratableEntry> narratables() { return widget == null ? List.of() : List.of(widget); }
    }
}
