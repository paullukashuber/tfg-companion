package dev.tfgcompanion.live;

import com.google.gson.JsonObject;
import com.gregtechceu.gtceu.api.machine.MetaMachine;
import com.gregtechceu.gtceu.api.machine.feature.IRecipeLogicMachine;
import com.gregtechceu.gtceu.api.machine.trait.RecipeLogic;
import dev.tfgcompanion.CompanionClient;
import dev.tfgcompanion.CompanionConfig;
import net.minecraft.ChatFormatting;
import net.minecraft.client.Minecraft;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraftforge.registries.ForgeRegistries;
import org.jetbrains.annotations.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** Says when a GregTech machine the player picked has stopped. Only machines in loaded chunks can be read. */
public final class MachineWatch {
    /** Ticks each machine has been without work while it was loaded. */
    private static final Map<String, Integer> idle = new HashMap<>();

    static void reset() { idle.clear(); }

    /** Starts or ends watching the machine under the crosshair. */
    public static void toggle(Minecraft mc) {
        final BlockPos pos = mc.hitResult instanceof BlockHitResult hit && hit.getType() == HitResult.Type.BLOCK ? hit.getBlockPos() : null;
        if (pos == null || logic(mc.level, pos) == null) {
            CompanionClient.say(Component.translatable("tfgcompanion.machine.none"));
            return;
        }
        final var block = mc.level.getBlockState(pos).getBlock();
        final String dim = mc.level.dimension().location().toString(), key = Machines.key(dim, pos.getX(), pos.getY(), pos.getZ()), name = ChatFormatting.stripFormatting(block.getName().getString());
        final boolean watched = WorldStore.machines().has(key);
        idle.remove(key);
        WorldStore.setMachines(watched ? Machines.remove(WorldStore.machines(), key) : Machines.add(WorldStore.machines(), name, ForgeRegistries.BLOCKS.getKey(block).toString(), dim, pos.getX(), pos.getY(), pos.getZ()));
        CompanionClient.say(Component.translatable(watched ? "tfgcompanion.machine.unwatched" : "tfgcompanion.machine.watched", name));
    }

    /** Called now and then, with the ticks since the last call. */
    static void tick(Minecraft mc, int passed) {
        final String dim = mc.level.dimension().location().toString();
        final List<JsonObject> stopped = new ArrayList<>();
        JsonObject machines = WorldStore.machines();
        for (String key : List.copyOf(machines.keySet())) {
            final JsonObject m = machines.getAsJsonObject(key);
            final BlockPos pos = new BlockPos(m.get("x").getAsInt(), m.get("y").getAsInt(), m.get("z").getAsInt());
            if (!m.get("dim").getAsString().equals(dim) || !mc.level.isLoaded(pos)) {
                idle.remove(key);
                continue;
            }
            final RecipeLogic logic = logic(mc.level, pos);
            if (logic == null) {
                // Near the player a missing machine is really gone, not just late to arrive.
                if (pos.distSqr(mc.player.blockPosition()) < 48 * 48) machines = Machines.remove(machines, key);
                idle.remove(key);
                continue;
            }
            final int without = logic.isWorking() ? 0 : idle.getOrDefault(key, 0) + passed;
            idle.put(key, without);
            final Component reason = logic.isWaiting() ? logic.getWaitingReason() : null;
            machines = Machines.update(machines, key, logic.isSuspend(), without, reason == null || reason.getString().isBlank() ? null : ChatFormatting.stripFormatting(reason.getString()), stopped);
        }
        if (machines != WorldStore.machines()) WorldStore.setMachines(machines);
        if (!stopped.isEmpty() && CompanionConfig.TIMER_MESSAGES.get()) tell(stopped);
    }

    private static void tell(List<JsonObject> stopped) {
        final JsonObject m = stopped.get(0);
        if (stopped.size() == 1) {
            final Component where = Component.translatable("tfgcompanion.machine.stopped", m.get("name").getAsString(), m.get("x").getAsInt() + ", " + m.get("y").getAsInt() + ", " + m.get("z").getAsInt());
            CompanionClient.alert(m.has("reason") ? where.copy().append(". " + m.get("reason").getAsString()) : where);
            return;
        }
        // A power cut stops everything at once.
        final String names = stopped.stream().limit(4).map(x -> x.get("name").getAsString()).collect(Collectors.joining(", "));
        CompanionClient.alert(Component.translatable("tfgcompanion.machine.stopped.many", stopped.size(), stopped.size() > 4 ? names + ", …" : names));
    }

    private static @Nullable RecipeLogic logic(Level level, BlockPos pos) {
        return MetaMachine.getMachine(level, pos) instanceof IRecipeLogicMachine machine ? machine.getRecipeLogic() : null;
    }
}
