package dev.tfgcompanion.live;

import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/** Free of Minecraft classes. */
final class WorldFile {
    private WorldFile() {}

    /** Renames a damaged a.json to a.broken-stamp.json and returns the new name. Null if that failed, the file is then where it was. */
    static @Nullable String setAside(Path file, String stamp) {
        final Path kept = file.resolveSibling(file.getFileName().toString().replaceFirst("\\.json$", "") + ".broken-" + stamp + ".json");
        try {
            return Files.move(file, kept).getFileName().toString();
        } catch (IOException e) {
            return null;
        }
    }
}
