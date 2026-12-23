package dev.tfgcompanion.export;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.mojang.blaze3d.platform.NativeImage;
import net.minecraft.client.Minecraft;
import net.minecraft.client.renderer.RenderType;
import net.minecraft.client.renderer.block.model.BakedQuad;
import net.minecraft.client.renderer.texture.TextureAtlas;
import net.minecraft.client.renderer.texture.TextureAtlasSprite;
import net.minecraft.client.resources.model.BakedModel;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.util.RandomSource;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.RenderShape;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.FluidState;
import net.minecraft.world.phys.AABB;
import net.minecraftforge.client.extensions.common.IClientFluidTypeExtensions;
import net.minecraftforge.client.model.data.ModelData;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Collects the exact quads the game would draw for a block and the textures they use, without duplicates. */
final class MeshBaker {
    final JsonArray meshes = new JsonArray();
    private final Map<String, Integer> ids = new HashMap<>();
    private final Map<TextureAtlasSprite, Integer> spriteIds = new HashMap<>();
    private final List<TextureAtlasSprite> sprites = new ArrayList<>();
    private final RandomSource random = RandomSource.create();

    /** One quad per string: "sprite,cull,layer,tint,x,y,z,u,v,...". Strings make deduplication trivial. */
    int bake(Level level, BlockPos pos, BlockState state) {
        final Set<String> quads = new LinkedHashSet<>();
        final Minecraft mc = Minecraft.getInstance();
        if (state.getRenderShape() == RenderShape.MODEL) {
            final BakedModel model = mc.getBlockRenderer().getBlockModel(state);
            final BlockEntity entity = level.getBlockEntity(pos);
            ModelData data = entity == null ? ModelData.EMPTY : entity.getModelData();
            data = model.getModelData(level, pos, state, data);
            random.setSeed(42);
            for (RenderType layer : model.getRenderTypes(state, random, data)) {
                for (int side = 0; side < 7; side++) {
                    final Direction cull = side == 6 ? null : Direction.from3DDataValue(side);
                    random.setSeed(42);
                    for (BakedQuad quad : model.getQuads(state, cull, random, data, layer)) {
                        final int tint = quad.isTinted() ? mc.getBlockColors().getColor(state, level, pos, quad.getTintIndex()) & 0xFFFFFF : 0xFFFFFF;
                        quads.add(encode(quad, side, layer == RenderType.translucent() ? 1 : 0, tint));
                    }
                }
            }
        }
        final FluidState fluid = state.getFluidState();
        if (!fluid.isEmpty()) {
            final IClientFluidTypeExtensions ext = IClientFluidTypeExtensions.of(fluid);
            final TextureAtlasSprite sprite = mc.getTextureAtlas(TextureAtlas.LOCATION_BLOCKS).apply(ext.getStillTexture());
            box(quads, new AABB(0, 0, 0, 1, fluid.isSource() ? 0.89 : 0.5, 1), sprite, 1, ext.getTintColor() & 0xFFFFFF);
        }
        if (quads.isEmpty()) {
            // Drawn by a block entity renderer in game (sheet piles, wheels, chests). Its outline shape is the next best thing.
            final TextureAtlasSprite sprite = mc.getBlockRenderer().getBlockModelShaper().getParticleIcon(state);
            for (AABB part : state.getShape(level, pos).toAabbs()) box(quads, part, sprite, 0, 0xFFFFFF);
        }
        final boolean opaque = state.canOcclude() && state.isSolidRender(level, pos);
        final String key = opaque + String.join(";", quads);
        return ids.computeIfAbsent(key, k -> {
            final JsonObject mesh = new JsonObject();
            if (opaque) mesh.addProperty("o", 1);
            final JsonArray list = new JsonArray();
            for (String q : quads) list.add(q);
            mesh.add("q", list);
            meshes.add(mesh);
            return meshes.size() - 1;
        });
    }

    private int sprite(TextureAtlasSprite sprite) {
        return spriteIds.computeIfAbsent(sprite, s -> {
            sprites.add(s);
            return sprites.size() - 1;
        });
    }

    private static String number(float f) {
        final long r = Math.round(f * 10000.0);
        return r % 10000 == 0 ? Long.toString(r / 10000) : Double.toString(r / 10000.0);
    }

    private String encode(BakedQuad quad, int cull, int layer, int tint) {
        final int[] v = quad.getVertices();
        final TextureAtlasSprite s = quad.getSprite();
        final StringBuilder b = new StringBuilder().append(sprite(s)).append(',').append(cull).append(',').append(layer).append(',').append(tint);
        final float du = s.getU1() - s.getU0(), dv = s.getV1() - s.getV0();
        final int stride = v.length / 4;
        for (int i = 0; i < 4; i++) {
            final int o = i * stride;
            for (int c = 0; c < 3; c++) b.append(',').append(number(Float.intBitsToFloat(v[o + c])));
            b.append(',').append(number((Float.intBitsToFloat(v[o + 4]) - s.getU0()) / du));
            b.append(',').append(number((Float.intBitsToFloat(v[o + 5]) - s.getV0()) / dv));
        }
        return b.toString();
    }

    private void box(Set<String> out, AABB b, TextureAtlasSprite sprite, int layer, int tint) {
        final float x0 = (float) b.minX, y0 = (float) b.minY, z0 = (float) b.minZ, x1 = (float) b.maxX, y1 = (float) b.maxY, z1 = (float) b.maxZ;
        final float[][] faces = {
                {x0, y0, z1, x0, y0, z0, x1, y0, z0, x1, y0, z1}, {x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0},
                {x1, y1, z0, x1, y0, z0, x0, y0, z0, x0, y1, z0}, {x0, y1, z1, x0, y0, z1, x1, y0, z1, x1, y1, z1},
                {x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1}, {x1, y1, z1, x1, y0, z1, x1, y0, z0, x1, y1, z0}};
        for (int f = 0; f < 6; f++) {
            final StringBuilder q = new StringBuilder().append(sprite(sprite)).append(',').append(6).append(',').append(layer).append(',').append(tint);
            for (int i = 0; i < 4; i++) {
                final float x = faces[f][i * 3], y = faces[f][i * 3 + 1], z = faces[f][i * 3 + 2];
                final float u = f >= 4 ? z : x, v = f < 2 ? z : 1 - y;
                for (float n : new float[]{x, y, z, u, v}) q.append(',').append(number(n));
            }
            out.add(q.toString());
        }
    }

    /** Packs the used sprites (first animation frame) into one image and returns their [x, y, w, h] in order. */
    NativeImage atlas(JsonArray rects) {
        final List<TextureAtlasSprite> order = new ArrayList<>(sprites);
        order.sort(Comparator.comparingInt((TextureAtlasSprite s) -> s.contents().height()).reversed());
        final int width = 2048;
        final Map<TextureAtlasSprite, int[]> placed = new HashMap<>();
        int x = 0, y = 0, row = 0;
        for (TextureAtlasSprite s : order) {
            final int w = s.contents().width(), h = s.contents().height();
            if (x + w > width) {
                x = 0;
                y += row;
                row = 0;
            }
            placed.put(s, new int[]{x, y, w, h});
            x += w;
            row = Math.max(row, h);
        }
        int height = 16;
        while (height < y + row) height *= 2;
        final NativeImage image = new NativeImage(width, height, true);
        placed.forEach((s, r) -> {
            for (int py = 0; py < r[3]; py++) for (int px = 0; px < r[2]; px++) image.setPixelRGBA(r[0] + px, r[1] + py, s.getPixelRGBA(0, px, py));
        });
        for (TextureAtlasSprite s : sprites) {
            final JsonArray rect = new JsonArray(4);
            for (int n : placed.get(s)) rect.add(n);
            rects.add(rect);
        }
        return image;
    }
}
