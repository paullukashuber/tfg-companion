package dev.tfgcompanion.live;

import com.eerussianguy.firmalife.common.blockentities.CompostTumblerBlockEntity;
import com.eerussianguy.firmalife.common.blockentities.FoodShelfBlockEntity;
import com.eerussianguy.firmalife.common.blockentities.SimpleItemRecipeBlockEntity;
import com.eerussianguy.firmalife.common.blockentities.StringBlockEntity;
import net.minecraft.core.BlockPos;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import org.jetbrains.annotations.Nullable;

/** Only touched when Firmalife is there. */
final class FirmalifeBlocks {
    static @Nullable Timers.Reading read(Level level, BlockPos pos, BlockEntity entity, long now) {
        if (entity instanceof SimpleItemRecipeBlockEntity<?> drying) {
            final ItemStack stack = drying.viewStack();
            if (stack.isEmpty() || drying.getCachedRecipe() == null || drying.getTicksLeft() <= 0) return null;
            return TimerWatch.one(entity instanceof StringBlockEntity ? "smoking" : "drying", stack.getHoverName().getString(), TimerWatch.item(stack), pos, now + drying.getTicksLeft(), drying.getDuration());
        }
        if (entity instanceof CompostTumblerBlockEntity tumbler && tumbler.canWork() && !tumbler.isReady())
            return TimerWatch.one("compost", "", TimerWatch.item(new ItemStack(entity.getBlockState().getBlock())), pos, now + tumbler.getReadyTicks() - tumbler.getTicksSinceUpdate(), tumbler.getReadyTicks());
        return null;
    }

    /** Shelves and hangers show what is on them and have no screen. */
    static boolean isShelf(BlockEntity entity) { return entity instanceof FoodShelfBlockEntity; }
}
