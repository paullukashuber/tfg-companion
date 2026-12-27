package dev.tfgcompanion;

import com.mojang.blaze3d.platform.InputConstants;
import dev.emi.emi.api.EmiApi;
import dev.emi.emi.api.stack.EmiIngredient;
import dev.emi.emi.api.stack.EmiStack;
import dev.emi.emi.screen.RecipeScreen;
import dev.tfgcompanion.export.ExportManager;
import dev.tfgcompanion.hud.GoalHud;
import dev.tfgcompanion.live.ContainerMemory;
import dev.tfgcompanion.live.Goals;
import dev.tfgcompanion.live.LiveState;
import dev.tfgcompanion.live.MachineWatch;
import dev.tfgcompanion.live.TimerWatch;
import dev.tfgcompanion.live.WorldStore;
import dev.tfgcompanion.smith.AnvilGuide;
import dev.tfgcompanion.web.WebServer;
import net.minecraft.ChatFormatting;
import net.minecraft.Util;
import net.minecraft.client.KeyMapping;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.EditBox;
import net.minecraft.client.gui.screens.inventory.AbstractContainerScreen;
import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.commands.Commands;
import net.minecraft.network.chat.ClickEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.sounds.SoundEvents;
import net.minecraftforge.client.ConfigScreenHandler;
import net.minecraftforge.client.event.ClientPlayerNetworkEvent;
import net.minecraftforge.client.event.RegisterClientCommandsEvent;
import net.minecraftforge.client.event.RegisterKeyMappingsEvent;
import net.minecraftforge.client.event.ScreenEvent;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.eventbus.api.IEventBus;
import net.minecraftforge.fml.ModLoadingContext;
import net.minecraftforge.fml.config.ModConfig;
import net.minecraftforge.fml.event.lifecycle.FMLClientSetupEvent;
import net.minecraftforge.fml.javafmlmod.FMLJavaModLoadingContext;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

public final class CompanionClient {
    private static final KeyMapping OPEN_SITE = new KeyMapping("key.tfgcompanion.open", InputConstants.KEY_J, "key.categories.tfgcompanion");
    // Unbound on purpose: the pack has hardly a free key left, and most players will switch on the website.
    private static final KeyMapping NEXT_GOAL = new KeyMapping("key.tfgcompanion.next_goal", InputConstants.UNKNOWN.getValue(), "key.categories.tfgcompanion");
    private static final KeyMapping WATCH = new KeyMapping("key.tfgcompanion.watch", InputConstants.UNKNOWN.getValue(), "key.categories.tfgcompanion");
    private static final KeyMapping PLAN = new KeyMapping("key.tfgcompanion.plan", InputConstants.UNKNOWN.getValue(), "key.categories.tfgcompanion");
    private static boolean greeted;

    static void init() {
        ModLoadingContext.get().registerConfig(ModConfig.Type.CLIENT, CompanionConfig.SPEC);
        ModLoadingContext.get().registerExtensionPoint(ConfigScreenHandler.ConfigScreenFactory.class, () -> new ConfigScreenHandler.ConfigScreenFactory((mc, parent) -> new SettingsScreen(parent)));
        final IEventBus modBus = FMLJavaModLoadingContext.get().getModEventBus();
        modBus.addListener((RegisterKeyMappingsEvent e) -> { e.register(OPEN_SITE); e.register(NEXT_GOAL); e.register(WATCH); e.register(PLAN); });
        modBus.addListener((FMLClientSetupEvent e) -> WebServer.start());

        final IEventBus bus = MinecraftForge.EVENT_BUS;
        bus.addListener(CompanionClient::onTick);
        bus.addListener(CompanionClient::onScreenKey);
        bus.addListener(CompanionClient::onCommands);
        bus.addListener((ClientPlayerNetworkEvent.LoggingOut e) -> onLeave());
        AnvilGuide.register(bus);
        ContainerMemory.register(bus);
        TimerWatch.register(bus);
        GoalHud.register(bus);
        ExportManager.register(bus);
    }

    private static void onTick(TickEvent.ClientTickEvent event) {
        if (event.phase != TickEvent.Phase.END) return;
        final Minecraft mc = Minecraft.getInstance();
        if (mc.level == null || mc.player == null) return;
        if (!greeted && mc.player.tickCount > 100) {
            greeted = true;
            if (WebServer.url() != null) say(Component.translatable("tfgcompanion.ready", link(WebServer.url()), OPEN_SITE.getTranslatedKeyMessage()));
        }
        while (OPEN_SITE.consumeClick()) openSite("");
        while (NEXT_GOAL.consumeClick()) WorldStore.setGoals(Goals.next(WorldStore.goals()));
        while (WATCH.consumeClick()) MachineWatch.toggle(mc);
        LiveState.tick(mc);
    }

    /** Opens the crafting plan of the item under the mouse. Key mappings do not click while a screen is open, so this listens itself. */
    private static void onScreenKey(ScreenEvent.KeyPressed.Pre event) {
        if (!PLAN.isActiveAndMatches(InputConstants.getKey(event.getKeyCode(), event.getScanCode())) || Minecraft.getInstance().level == null) return;
        // Elsewhere, such as on a sign, EMI still answers for where the mouse was before.
        if (!(event.getScreen() instanceof AbstractContainerScreen<?> || event.getScreen() instanceof RecipeScreen)) return;
        // shortcut: text fields that are not Minecraft's own go unnoticed, check them too if someone types there with the mouse on an item.
        if (EmiApi.isSearchFocused() || event.getScreen().children().stream().anyMatch(c -> c instanceof EditBox box && box.canConsumeInput())) return;
        // What is inside a recipe has a call of its own.
        final EmiIngredient inRecipe = event.getScreen() instanceof RecipeScreen recipes ? recipes.getHoveredStack() : EmiStack.EMPTY;
        final EmiIngredient hovered = inRecipe.isEmpty() ? EmiApi.getHoveredStack(true).getStack() : inRecipe;
        if (hovered.isEmpty()) return;
        openSite("#/crafting?t=" + URLEncoder.encode(hovered.getEmiStacks().get(0).getId().toString(), StandardCharsets.UTF_8) + "*1");
        event.setCanceled(true);
    }

    private static void onLeave() {
        LiveState.clear();
        WorldStore.close();
        ExportManager.cancel();
    }

    private static void onCommands(RegisterClientCommandsEvent event) {
        event.getDispatcher().register(Commands.literal("companion")
                .executes(c -> { openSite(""); return 1; })
                .then(Commands.literal("export").executes(c -> { ExportManager.request(); return 1; }))
                .then(Commands.literal("guide")
                        .then(Commands.literal("earned").executes(c -> guide(true)))
                        .then(Commands.literal("always").executes(c -> guide(false))))
                .then(Commands.literal("timers")
                        .then(Commands.literal("on").executes(c -> timers(true)))
                        .then(Commands.literal("off").executes(c -> timers(false))))
                .then(Commands.literal("watch").executes(c -> { MachineWatch.toggle(Minecraft.getInstance()); return 1; }))
                .then(Commands.literal("cleargoal").executes(c -> { WorldStore.setGoals(Goals.empty()); return 1; })));
    }

    private static int guide(boolean earned) {
        CompanionConfig.EARN_ANVIL_GUIDE.set(earned);
        CompanionConfig.EARN_ANVIL_GUIDE.save();
        say(Component.translatable(earned ? "tfgcompanion.guide.earned" : "tfgcompanion.guide.always"));
        return 1;
    }

    private static int timers(boolean on) {
        CompanionConfig.TIMER_MESSAGES.set(on);
        CompanionConfig.TIMER_MESSAGES.save();
        say(Component.translatable(on ? "tfgcompanion.timers.on" : "tfgcompanion.timers.off"));
        return 1;
    }

    private static void openSite(String page) {
        if (WebServer.url() == null) say(Component.translatable("tfgcompanion.noserver").withStyle(ChatFormatting.RED));
        else Util.getPlatform().openUri(WebServer.url() + page);
    }

    private static Component link(String url) {
        return Component.literal(url).withStyle(s -> s.withColor(ChatFormatting.AQUA).withUnderlined(true)
                .withClickEvent(new ClickEvent(ClickEvent.Action.OPEN_URL, url)));
    }

    /** A chat line for something that happened by itself, with a sound, because chat is easy to miss. */
    public static void alert(Component message) {
        say(message);
        if (CompanionConfig.ALERT_SOUND.get()) Minecraft.getInstance().getSoundManager().play(SimpleSoundInstance.forUI(SoundEvents.NOTE_BLOCK_BELL, 1));
    }

    /** Chat line only this player sees. */
    public static void say(Component message) {
        final Minecraft mc = Minecraft.getInstance();
        if (mc.player != null) mc.player.displayClientMessage(Component.literal("[TFG Companion] ").withStyle(ChatFormatting.GOLD).append(message.copy().withStyle(s -> s.getColor() == null ? s.withColor(ChatFormatting.WHITE) : s)), false);
    }
}
