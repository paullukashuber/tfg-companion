package dev.tfgcompanion.export;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ExportKeyTest {
    @Test
    void toleratesOnlySmallDriftInTheRecipeCount() {
        assertTrue(ExportKey.upToDate("3-en_us-9fab0128-111606", "3-en_us-9fab0128-111604"));
        assertTrue(ExportKey.upToDate("3-en_us--5-111606", "3-en_us--5-111606"));
        assertFalse(ExportKey.upToDate("3-en_us-9fab0128-111606", "3-en_us-9fab0128-110000"));
        assertFalse(ExportKey.upToDate("3-en_us-9fab0128-111606", "3-de_de-9fab0128-111606"));
        assertFalse(ExportKey.upToDate("3-en_us-9fab0128-111606", "4-en_us-9fab0128-111606"));
        assertFalse(ExportKey.upToDate("3-en_us-9fab0128-111606", "3-111606-99016deee8d39e08-en_us-640b54ce"));
        assertFalse(ExportKey.upToDate("3-en_us-9fab0128-111606", ""));
    }
}
