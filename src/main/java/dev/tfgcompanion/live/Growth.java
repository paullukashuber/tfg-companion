package dev.tfgcompanion.live;

/** How long a crop still needs. Free of Minecraft classes so it can be tested alone. */
final class Growth {
    /**
     * @param rate     growth per tick from time alone
     * @param use      nutrient used per tick, as long as there is some
     * @param worth    growth per nutrient used
     */
    static long ticksLeft(double growth, double nutrient, double rate, double use, double worth) {
        final double left = 1 - growth;
        if (left <= 0) return 0;
        final double fedTicks = nutrient / use, fedRate = rate + use * worth;
        return (long) Math.ceil(left <= fedTicks * fedRate ? left / fedRate : fedTicks + (left - fedTicks * fedRate) / rate);
    }
}
