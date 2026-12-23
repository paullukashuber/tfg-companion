package dev.tfgcompanion.export;

import com.google.gson.JsonElement;
import com.google.gson.JsonParser;
import com.mojang.serialization.JsonOps;
import dev.tfgcompanion.TfgCompanion;
import net.dries007.tfc.world.feature.vein.IVeinConfig;
import net.minecraft.world.level.levelgen.feature.ConfiguredFeature;
import net.minecraftforge.fml.ModList;
import net.minecraftforge.fml.loading.FMLPaths;

import java.io.IOException;
import java.io.Reader;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;

/**
 * Ore veins as the installed pack defines them. Servers never send world generation to players, but it is part of the
 * pack, so everyone who can join has the same files: in the mods, and in kubejs/data, which overrides them.
 */
final class PackVeins {
    private static final Pattern FILE = Pattern.compile("([a-z0-9_.-]+)/worldgen/configured_feature/(.+)\\.json");

    static Map<String, IVeinConfig> load() {
        final Map<String, IVeinConfig> veins = new TreeMap<>();
        ModList.get().getModFiles().forEach(info -> scan(info.getFile().findResource("data"), veins));
        scan(FMLPaths.GAMEDIR.get().resolve("kubejs/data"), veins);
        return veins;
    }

    private static void scan(Path data, Map<String, IVeinConfig> veins) {
        if (!Files.isDirectory(data)) return;
        try (Stream<Path> namespaces = Files.list(data)) {
            for (Path namespace : namespaces.toList()) {
                final Path features = namespace.resolve("worldgen/configured_feature");
                if (!Files.isDirectory(features)) continue;
                try (Stream<Path> files = Files.walk(features)) {
                    files.filter(Files::isRegularFile).forEach(file -> read(data, file, veins));
                }
            }
        } catch (IOException | UncheckedIOException e) {
            TfgCompanion.LOG.warn("Could not look for ore veins in {}", data, e);
        }
    }

    private static void read(Path data, Path file, Map<String, IVeinConfig> veins) {
        final Matcher m = FILE.matcher(data.relativize(file).toString().replace('\\', '/'));
        if (!m.matches()) return;
        try (Reader reader = Files.newBufferedReader(file)) {
            final JsonElement json = JsonParser.parseReader(reader);
            // Other features may refer to registries only a server has, so look at the type before decoding.
            if (!json.isJsonObject() || !json.getAsJsonObject().has("type") || !json.getAsJsonObject().get("type").getAsString().contains("vein")) return;
            ConfiguredFeature.DIRECT_CODEC.parse(JsonOps.INSTANCE, json).result().ifPresent(feature -> {
                if (feature.config() instanceof IVeinConfig vein) veins.put(m.group(1) + ":" + m.group(2), vein);
            });
        } catch (IOException | RuntimeException e) {
            TfgCompanion.LOG.debug("Skipping {}", file, e);
        }
    }
}
