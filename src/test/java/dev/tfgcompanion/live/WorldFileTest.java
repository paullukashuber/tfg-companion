package dev.tfgcompanion.live;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.*;

class WorldFileTest {
    @TempDir Path dir;

    @Test
    void keepsTheDamagedFile() throws IOException {
        final Path file = Files.writeString(dir.resolve("a.json"), "{");
        assertEquals("a.broken-1.json", WorldFile.setAside(file, "1"));
        assertFalse(Files.exists(file));
        assertEquals("{", Files.readString(dir.resolve("a.broken-1.json")));
    }

    @Test
    void neverReplacesAnEarlierCopy() throws IOException {
        Files.writeString(dir.resolve("a.broken-1.json"), "first");
        final Path file = Files.writeString(dir.resolve("a.json"), "");
        assertNull(WorldFile.setAside(file, "1"));
        assertTrue(Files.exists(file));
        assertEquals("first", Files.readString(dir.resolve("a.broken-1.json")));
    }
}
