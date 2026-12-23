package dev.tfgcompanion.export;

/** Decides whether an earlier export still fits. Free of Minecraft classes so it can be tested alone. */
final class ExportKey {
    /** The pack registers a few recipes more or less on every start, so the count at the end only has to be close. */
    static boolean upToDate(String key, String existing) {
        final int a = key.lastIndexOf('-'), b = existing.lastIndexOf('-');
        if (b < 0 || !key.substring(0, a).equals(existing.substring(0, b))) return false;
        try {
            return Math.abs(Integer.parseInt(key.substring(a + 1)) - Integer.parseInt(existing.substring(b + 1))) <= 100;
        } catch (NumberFormatException e) {
            return false;
        }
    }
}
