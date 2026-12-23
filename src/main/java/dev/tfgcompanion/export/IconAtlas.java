package dev.tfgcompanion.export;

import com.mojang.blaze3d.pipeline.RenderTarget;
import com.mojang.blaze3d.pipeline.TextureTarget;
import com.mojang.blaze3d.platform.Lighting;
import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.systems.RenderSystem;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexSorting;
import dev.emi.emi.api.stack.EmiIngredient;
import dev.emi.emi.api.stack.EmiStack;
import dev.tfgcompanion.TfgCompanion;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphics;
import org.joml.Matrix4f;

import java.util.List;
import java.util.function.BiConsumer;

/** Draws item and fluid icons into 2048 px pages, a time-boxed batch per frame. Render thread only. */
final class IconAtlas implements AutoCloseable {
    static final int CELL = 32, COLUMNS = 64, PAGE = COLUMNS * COLUMNS, SIZE = CELL * COLUMNS;

    private final List<EmiStack> stacks;
    private final BiConsumer<Integer, NativeImage> onPage;
    private RenderTarget target;
    private int next;
    private int failures;

    IconAtlas(List<EmiStack> stacks, BiConsumer<Integer, NativeImage> onPage) {
        this.stacks = stacks;
        this.onPage = onPage;
    }

    int done() { return next; }

    /** Draws until the budget is used up. Returns true once every icon has been handed to the page consumer. */
    boolean step(long budgetNanos) {
        if (next >= stacks.size()) return true;
        final Minecraft mc = Minecraft.getInstance();
        final long end = System.nanoTime() + budgetNanos;
        if (target == null) {
            target = new TextureTarget(SIZE, SIZE, true, Minecraft.ON_OSX);
            target.setClearColor(0, 0, 0, 0);
            target.clear(Minecraft.ON_OSX);
        }

        final Matrix4f oldProjection = RenderSystem.getProjectionMatrix();
        final VertexSorting oldSorting = RenderSystem.getVertexSorting();
        final PoseStack modelView = RenderSystem.getModelViewStack();
        target.bindWrite(true);
        // 16 GUI units per cell, so items render at exactly CELL pixels.
        RenderSystem.setProjectionMatrix(new Matrix4f().setOrtho(0, COLUMNS * 16, COLUMNS * 16, 0, 1000, 21000), VertexSorting.ORTHOGRAPHIC_Z);
        modelView.pushPose();
        modelView.setIdentity();
        modelView.translate(0, 0, -11000);
        RenderSystem.applyModelViewMatrix();
        Lighting.setupFor3DItems();
        final GuiGraphics graphics = new GuiGraphics(mc, mc.renderBuffers().bufferSource());
        try {
            do {
                final int cell = next % PAGE;
                final int x = cell % COLUMNS * 16, y = cell / COLUMNS * 16;
                graphics.pose().pushPose();
                try {
                    stacks.get(next).render(graphics, x, y, 0, EmiIngredient.RENDER_ICON);
                    graphics.flush();
                } catch (Throwable t) {
                    if (failures++ < 5) TfgCompanion.LOG.warn("No icon for {}: {}", stacks.get(next), t.toString());
                    try { graphics.flush(); } catch (Throwable ignored) { /* half-built buffer of the same bad item */ }
                }
                graphics.pose().popPose();
                next++;
                if (next % PAGE == 0 || next == stacks.size()) {
                    final NativeImage image = new NativeImage(SIZE, SIZE, false);
                    RenderSystem.bindTexture(target.getColorTextureId());
                    image.downloadTexture(0, false);
                    image.flipY();
                    onPage.accept((next - 1) / PAGE, image);
                    target.clear(Minecraft.ON_OSX);
                    target.bindWrite(true);
                }
            } while (next < stacks.size() && System.nanoTime() < end);
        } finally {
            modelView.popPose();
            RenderSystem.applyModelViewMatrix();
            RenderSystem.setProjectionMatrix(oldProjection, oldSorting);
            mc.getMainRenderTarget().bindWrite(true);
        }
        return next >= stacks.size();
    }

    @Override
    public void close() {
        if (target != null) target.destroyBuffers();
        target = null;
    }
}
