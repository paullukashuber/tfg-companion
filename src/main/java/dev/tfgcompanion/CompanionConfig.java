package dev.tfgcompanion;

import net.minecraftforge.common.ForgeConfigSpec;

/** Client config, written to config/tfgcompanion-client.toml. */
public final class CompanionConfig {
    public static final ForgeConfigSpec SPEC;
    public static final ForgeConfigSpec.BooleanValue ANVIL_GUIDE, EARN_ANVIL_GUIDE, GOAL_HUD, REMEMBER_CONTAINERS, TIMER_MESSAGES, ALERT_SOUND, AUTO_EXPORT, WEB_ENABLED, ALLOW_LAN;
    public static final ForgeConfigSpec.IntValue PORT, HUD_X, HUD_Y;

    static {
        final ForgeConfigSpec.Builder b = new ForgeConfigSpec.Builder();
        b.push("ingame");
        ANVIL_GUIDE = b.comment("Show the shortest hit sequence above the TFC anvil and outline the next button.").define("anvilGuide", true);
        EARN_ANVIL_GUIDE = b.comment("Only guide items you have already forged once by yourself in this world. /companion guide always|earned switches it in game.").define("earnAnvilGuide", true);
        GOAL_HUD = b.comment("Show the goal pinned from the website on the HUD.").define("goalHud", true);
        HUD_X = b.comment("Goal HUD distance from the right edge, in GUI pixels.").defineInRange("hudRight", 4, 0, 4000);
        HUD_Y = b.comment("Goal HUD vertical position, in percent of the screen height.").defineInRange("hudTopPercent", 45, 0, 95);
        REMEMBER_CONTAINERS = b.comment("Remember what was in containers you opened and tanks you looked at, so the website can count it. Stored locally per world.").define("rememberContainers", true);
        TIMER_MESSAGES = b.comment("Say in chat when something you have looked at is finished: barrels, kilns, charcoal pits, crops and so on, or when a machine you watch has stopped. /companion timers on|off switches it in game.").define("timerMessages", true);
        ALERT_SOUND = b.comment("Play a sound with the messages about finished things and stopped machines.").define("alertSound", true);
        b.pop().push("website");
        WEB_ENABLED = b.comment("Run the local website while the game is open.").define("enabled", true);
        PORT = b.comment("Preferred port. If it is taken, the next nine are tried.").defineInRange("port", 25580, 1024, 65000);
        ALLOW_LAN = b.comment(
                "Also accept connections from other devices in your network, for example a phone or tablet.",
                "Anyone in that network can then see your live game data. Needs a game restart.").define("allowLan", false);
        AUTO_EXPORT = b.comment("Export recipes, icons and multiblocks again whenever the pack's recipes or mods changed.").define("autoExport", true);
        b.pop();
        SPEC = b.build();
    }
}
