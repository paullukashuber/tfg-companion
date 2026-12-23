package dev.tfgcompanion.export;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.JsonElement;
import com.mojang.blaze3d.platform.NativeImage;

import java.io.BufferedWriter;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.zip.GZIPOutputStream;

/** Writes gzipped JSON and PNGs into one export folder. */
record DataWriter(Path dir) {
    private static final Gson GSON = new GsonBuilder().disableHtmlEscaping().create();

    void json(String name, JsonElement json) throws IOException {
        final Path file = dir.resolve(name + ".gz");
        Files.createDirectories(file.getParent());
        try (var w = new BufferedWriter(new OutputStreamWriter(new GZIPOutputStream(Files.newOutputStream(file), 1 << 16), StandardCharsets.UTF_8), 1 << 16)) {
            GSON.toJson(json, w);
        }
    }

    void png(String name, NativeImage image) throws IOException {
        final Path file = dir.resolve(name);
        Files.createDirectories(file.getParent());
        try (image) {
            image.writeToFile(file);
        }
    }
}
