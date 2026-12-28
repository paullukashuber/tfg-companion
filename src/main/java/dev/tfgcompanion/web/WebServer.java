package dev.tfgcompanion.web;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import dev.tfgcompanion.CompanionConfig;
import dev.tfgcompanion.TfgCompanion;
import dev.tfgcompanion.export.ExportManager;
import dev.tfgcompanion.live.ContainerNames;
import dev.tfgcompanion.live.Goals;
import dev.tfgcompanion.live.LiveState;
import dev.tfgcompanion.live.Machines;
import dev.tfgcompanion.live.Timers;
import dev.tfgcompanion.live.WorldStore;
import net.minecraft.client.Minecraft;
import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.BindException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.UnaryOperator;

/**
 * Serves the website and its data. Bound to this computer unless the player opts in to LAN access.
 *
 * <p>Any page in the player's browser can send requests to localhost, so: requests must name a host that cannot be
 * a rebound domain, changes need a custom header (which other sites cannot send without a CORS grant we never give),
 * and no response carries CORS headers. Web threads touch only immutable snapshots.
 */
public final class WebServer {
    private static final int MAX_STREAMS = 16, MAX_BODY = 256 * 1024;
    private static final Map<String, String> TYPES = Map.of("html", "text/html; charset=utf-8", "js", "text/javascript; charset=utf-8",
            "css", "text/css; charset=utf-8", "json", "application/json; charset=utf-8", "png", "image/png", "svg", "image/svg+xml", "txt", "text/plain; charset=utf-8", "woff2", "font/woff2");
    private static final AtomicInteger streams = new AtomicInteger();
    private static volatile @Nullable String url;

    public static @Nullable String url() { return url; }

    public static void start() {
        if (!CompanionConfig.WEB_ENABLED.get()) return;
        final int wanted = CompanionConfig.PORT.get();
        for (int port = wanted; port < wanted + 10; port++) {
            try {
                final boolean lan = CompanionConfig.ALLOW_LAN.get();
                listen(lan ? new InetSocketAddress(port) : new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port));
                // Windows tries IPv6 first for "localhost" and waits about two seconds before falling back.
                if (!lan) {
                    try {
                        listen(new InetSocketAddress(InetAddress.getByName("::1"), port));
                    } catch (IOException e) {
                        TfgCompanion.LOG.debug("No IPv6 loopback", e);
                    }
                }
                url = "http://localhost:" + port + "/";
                TfgCompanion.LOG.info("Website running at {}", url);
                return;
            } catch (BindException e) {
                TfgCompanion.LOG.info("Port {} is taken", port);
            } catch (IOException e) {
                TfgCompanion.LOG.error("Could not start the website", e);
                return;
            }
        }
    }

    private static void listen(InetSocketAddress address) throws IOException {
        final HttpServer server = HttpServer.create(address, 0);
        server.createContext("/", WebServer::handle);
        server.setExecutor(Executors.newCachedThreadPool(r -> {
            final Thread t = new Thread(r, "TFG Companion web");
            t.setDaemon(true);
            return t;
        }));
        server.start();
    }

    /** localhost or a literal IP. A DNS-rebinding attack always arrives with the attacker's domain name here. */
    static boolean trustedHost(@Nullable String host) {
        return host != null && host.matches("(localhost|\\d{1,3}(\\.\\d{1,3}){3}|\\[[0-9a-fA-F:]+])(:\\d{1,5})?");
    }

    private static void handle(HttpExchange exchange) {
        try (exchange) {
            exchange.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
            exchange.getResponseHeaders().set("Content-Security-Policy", "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'");
            if (!trustedHost(exchange.getRequestHeaders().getFirst("Host"))) {
                text(exchange, 403, "Forbidden host");
                return;
            }
            final String path = exchange.getRequestURI().getPath();
            switch (exchange.getRequestMethod()) {
                case "GET" -> get(exchange, path);
                case "POST" -> {
                    if (exchange.getRequestHeaders().getFirst("X-TFG-Companion") == null) text(exchange, 403, "Missing header");
                    else post(exchange, path);
                }
                default -> text(exchange, 405, "Method not allowed");
            }
        } catch (IOException e) {
            // The browser went away. Nothing to do.
        } catch (Exception e) {
            TfgCompanion.LOG.warn("Request failed: {}", exchange.getRequestURI(), e);
        }
    }

    private static void get(HttpExchange exchange, String path) throws IOException {
        switch (path) {
            case "/api/state" -> json(exchange, LiveState.json());
            case "/api/targets" -> json(exchange, WorldStore.guidedTargets().toString());
            case "/api/live" -> stream(exchange);
            default -> {
                if (path.startsWith("/data/")) data(exchange, path.substring(6));
                else asset(exchange, path.equals("/") ? "index.html" : path.substring(1));
            }
        }
    }

    private static void post(HttpExchange exchange, String path) throws Exception {
        final byte[] bytes = exchange.getRequestBody().readNBytes(MAX_BODY + 1);
        if (bytes.length > MAX_BODY) {
            text(exchange, 413, "Too large");
            return;
        }
        final JsonObject body;
        try {
            final JsonElement parsed = bytes.length == 0 ? new JsonObject() : JsonParser.parseString(new String(bytes, StandardCharsets.UTF_8));
            body = parsed.getAsJsonObject();
        } catch (RuntimeException e) {
            text(exchange, 400, "Not a JSON object");
            return;
        }
        final Minecraft mc = Minecraft.getInstance();
        if (mc.level == null) {
            text(exchange, 409, "Join a world first");
            return;
        }
        switch (path) {
            case "/api/goals" -> {
                final UnaryOperator<JsonObject> change;
                if (body.has("add") && Goals.valid(body.get("add"))) change = g -> Goals.add(g, body.getAsJsonObject("add"));
                else if (isText(body, "remove")) change = g -> Goals.remove(g, body.get("remove").getAsString());
                else if (isText(body, "show")) change = g -> Goals.show(g, body.get("show").getAsString());
                else {
                    text(exchange, 400, "Malformed goal");
                    return;
                }
                onClient(mc, () -> { WorldStore.setGoals(change.apply(WorldStore.goals())); return true; });
                json(exchange, "{\"ok\":true}");
            }
            case "/api/timers" -> {
                if (!isText(body, "dismiss")) {
                    text(exchange, 400, "dismiss is required");
                    return;
                }
                final String key = body.get("dismiss").getAsString();
                onClient(mc, () -> { WorldStore.setTimers(Timers.remove(WorldStore.timers(), key)); return true; });
                json(exchange, "{\"ok\":true}");
            }
            case "/api/machines" -> {
                if (!isText(body, "remove")) {
                    text(exchange, 400, "remove is required");
                    return;
                }
                final String key = body.get("remove").getAsString();
                onClient(mc, () -> { WorldStore.setMachines(Machines.remove(WorldStore.machines(), key)); return true; });
                json(exchange, "{\"ok\":true}");
            }
            case "/api/containers" -> {
                if (!isText(body, "key") || !isText(body, "name")) {
                    text(exchange, 400, "key and name are required");
                    return;
                }
                final String key = body.get("key").getAsString(), name = body.get("name").getAsString();
                onClient(mc, () -> { WorldStore.setContainers(ContainerNames.rename(WorldStore.containers(), key, name)); return true; });
                json(exchange, "{\"ok\":true}");
            }
            case "/api/show" -> {
                if (!body.has("id") || !body.has("shape")) {
                    text(exchange, 400, "id and shape are required");
                    return;
                }
                final String id = body.get("id").getAsString();
                final int shape = body.get("shape").getAsInt();
                if (onClient(mc, () -> ExportManager.showInWorld(id, shape)) == null) text(exchange, 404, "No such structure");
                else json(exchange, "{\"ok\":true}");
            }
            case "/api/export" -> {
                onClient(mc, () -> { ExportManager.request(); return true; });
                json(exchange, "{\"ok\":true}");
            }
            default -> text(exchange, 404, "Not found");
        }
    }

    private static boolean isText(JsonObject body, String key) {
        return body.has(key) && body.get(key).isJsonPrimitive();
    }

    private static <T> T onClient(Minecraft mc, java.util.function.Supplier<T> action) throws Exception {
        return CompletableFuture.supplyAsync(action, mc).get(10, TimeUnit.SECONDS);
    }

    /** Server-sent events: the current state whenever it changed, a comment now and then to notice closed tabs. */
    private static void stream(HttpExchange exchange) throws IOException {
        if (streams.incrementAndGet() > MAX_STREAMS) {
            streams.decrementAndGet();
            text(exchange, 503, "Too many open pages");
            return;
        }
        try {
            exchange.getResponseHeaders().set("Content-Type", "text/event-stream");
            exchange.getResponseHeaders().set("Cache-Control", "no-store");
            exchange.sendResponseHeaders(200, 0);
            final OutputStream out = exchange.getResponseBody();
            String sent = null;
            for (int idle = 0; ; idle++) {
                final String now = LiveState.json();
                if (!now.equals(sent)) {
                    out.write(("data: " + now + "\n\n").getBytes(StandardCharsets.UTF_8));
                    out.flush();
                    sent = now;
                    idle = 0;
                } else if (idle >= 40) {
                    out.write(":\n\n".getBytes(StandardCharsets.UTF_8));
                    out.flush();
                    idle = 0;
                }
                Thread.sleep(250);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            streams.decrementAndGet();
        }
    }

    private static void data(HttpExchange exchange, String name) throws IOException {
        final Path root = ExportManager.dataDir().toAbsolutePath().normalize();
        if (!name.matches("[a-z0-9_./-]+") || name.contains("..")) {
            text(exchange, 404, "Not found");
            return;
        }
        final Path plain = root.resolve(name).normalize(), zipped = root.resolve(name + ".gz").normalize();
        final Path file = Files.isRegularFile(zipped) ? zipped : plain;
        if (!file.startsWith(root) || !Files.isRegularFile(file)) {
            text(exchange, 404, "Not exported yet");
            return;
        }
        // Read whole: the export may replace the folder at any time and Windows cannot move open files.
        final byte[] bytes = Files.readAllBytes(file);
        if (file == zipped) exchange.getResponseHeaders().set("Content-Encoding", "gzip");
        // URLs carry the export key as a query, so they can be cached for good. meta.json is how a page learns the key.
        exchange.getResponseHeaders().set("Cache-Control", name.equals("meta.json") ? "no-store" : "max-age=31536000, immutable");
        send(exchange, 200, type(name), bytes);
    }

    private static void asset(HttpExchange exchange, String name) throws IOException {
        if (!name.matches("[A-Za-z0-9_./-]+") || name.contains("..")) {
            text(exchange, 404, "Not found");
            return;
        }
        final String dev = System.getProperty("tfgcompanion.web");
        try (InputStream in = dev != null ? open(Path.of(dev, name)) : WebServer.class.getResourceAsStream("/companion_web/" + name)) {
            if (in == null) {
                text(exchange, 404, "Not found");
                return;
            }
            exchange.getResponseHeaders().set("Cache-Control", "no-cache");
            send(exchange, 200, type(name), in.readAllBytes());
        }
    }

    private static @Nullable InputStream open(Path file) throws IOException {
        return Files.isRegularFile(file) ? Files.newInputStream(file) : null;
    }

    private static String type(String name) {
        return TYPES.getOrDefault(name.substring(name.lastIndexOf('.') + 1), "application/octet-stream");
    }

    private static void json(HttpExchange exchange, String body) throws IOException {
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        send(exchange, 200, TYPES.get("json"), body.getBytes(StandardCharsets.UTF_8));
    }

    private static void text(HttpExchange exchange, int code, String body) throws IOException {
        send(exchange, code, TYPES.get("txt"), body.getBytes(StandardCharsets.UTF_8));
    }

    private static void send(HttpExchange exchange, int code, String type, byte[] bytes) throws IOException {
        exchange.getResponseHeaders().set("Content-Type", type);
        exchange.sendResponseHeaders(code, bytes.length == 0 ? -1 : bytes.length);
        if (bytes.length > 0) exchange.getResponseBody().write(bytes);
    }
}
