// The home host, as her Android window sees it (host/API.md): pairing, her chats, a turn and its steps, her vault, her
// switches, and the live stream. Plain java.net, so it runs on old Android and on a plain JVM (its tests) alike. One
// HostApi talks to one resident. Settings changes use PUT, which the host takes as it takes PATCH (old Android's
// HttpURLConnection has no PATCH).
package ae.pandoradee.window.core;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public final class HostApi {
    /** What the host said no with: its status (0: it didn't answer) and its plain words. */
    public static class HostException extends IOException {
        public final int status;
        public HostException(int status, String message) { super(message); this.status = status; }
    }

    /** A turn: running, done (reply), stopped, or failed (error, in plain words). */
    public static final class Turn {
        public String id, chat, state, reply, error; public int steps;
        public boolean running() { return "running".equals(state); }
        static Turn from(Object o) {
            Turn t = new Turn();
            t.id = Json.str(o, "turn", null); t.chat = Json.str(o, "chat", null); t.state = Json.str(o, "state", "failed");
            t.steps = (int) Json.num(o, "steps", 0); t.reply = Json.str(o, "reply", null); t.error = Json.str(o, "error", null);
            return t;
        }
    }

    /** What the stream says changed (kind db, ls, xdc, show), or a drop (live false). */
    public interface Watcher { void change(String kind, String key, String path); void live(boolean on); }

    /** The address in use now: the first of addresses that answers (it changes when one stops answering). */
    public volatile String base;
    public final String resident;
    /** Every address this window knows for her host, in the order to try them: home first, then the tailnet, then named
     *  ones (learned from /host/hello once paired), and any the person added. When the one in use stops answering, the
     *  next that answers is used, and the earlier ones are tried again now and then, so home is used again at home. */
    public final List<String> addresses = new java.util.concurrent.CopyOnWriteArrayList<String>();
    final Map<String, String> kinds = new java.util.concurrent.ConcurrentHashMap<String, String>();
    /** Told when the address in use changes, and when the host's list is learned (to keep it). */
    public interface Moves { void moved(String url); void learned(List<String> all); }
    public volatile Moves moves;
    /** How often a later address checks whether an earlier one (home) answers again (tests shorten it). */
    public volatile long homeEveryMs = 60000;
    volatile long nextHomeTry = 0;
    /** A request that never reached her host (as opposed to one it answered with a no). */
    static final class Unreached extends HostException { Unreached(String m) { super(0, m); } }
    public volatile String token;
    /** This window's own id: its own changes don't come back to it on the stream. */
    public final String page = UUID.randomUUID().toString().replace("-", "");

    public HostApi(String baseUrl, String resident, String token) throws HostException {
        String b = baseUrl == null ? "" : baseUrl.trim();
        while (b.endsWith("/")) b = b.substring(0, b.length() - 1);
        if (!b.startsWith("http://") && !b.startsWith("https://")) throw new HostException(0, "The host's address is an http or https one, like http://the-host:8741.");
        this.base = b; this.resident = resident == null ? "" : resident.trim(); this.token = token;
        addresses.add(b);
    }

    // ---- her host's addresses: home and away ----
    /** An http or https address with nothing after it (no path, query or credentials), or null. */
    public static String clean(String url) {
        try {
            java.net.URI u = new java.net.URI(url == null ? "" : url.trim());
            String sch = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
            if (!("http".equals(sch) || "https".equals(sch)) || u.getHost() == null || u.getRawUserInfo() != null || u.getRawQuery() != null || u.getRawFragment() != null) return null;
            String path = u.getRawPath(); if (path != null && path.length() > 0 && !"/".equals(path)) return null;
            return sch + "://" + (u.getHost().contains(":") && !u.getHost().startsWith("[") ? "[" + u.getHost() + "]" : u.getHost()) + (u.getPort() > 0 ? ":" + u.getPort() : "");
        } catch (Exception e) { return null; }
    }
    /** More addresses for her host (kept from before, or added by hand): after those already known. */
    public void addAddresses(List<String> urls) {
        if (urls == null) return;
        for (String a : urls) { String c = clean(a); if (c != null && !addresses.contains(c)) addresses.add(c); }
    }
    /** What kind of address the one in use is (home, tailnet, named, this machine), when the host said; else null. */
    public String kind() { return kinds.get(base); }
    /** The host's own list first (home, the tailnet, named, in its order), then the rest this window knew. */
    void learn(Object hello) {
        List<String> listed = new ArrayList<String>();
        for (Object x : Json.list(hello, "addresses")) { String c = clean(Json.str(x, "url", null)); if (c != null) { listed.add(c); String k = Json.str(x, "kind", null); if (k != null) kinds.put(c, k); } }
        if (listed.isEmpty()) return;
        List<String> merged = new ArrayList<String>(listed);
        for (String a : addresses) if (!merged.contains(a)) merged.add(a);
        if (merged.equals(new ArrayList<String>(addresses))) return;
        synchronized (addresses) { addresses.clear(); addresses.addAll(merged); }
        Moves m = moves; if (m != null) m.learned(new ArrayList<String>(merged));
    }
    /** Whether her host answers at an address (its hello, without this device's key: just whether it's her host). */
    boolean answers(String url, int ms) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url + (resident.length() > 0 ? "/r/" + enc(resident) : "") + "/host/hello").openConnection();
            c.setConnectTimeout(ms); c.setReadTimeout(ms); c.setUseCaches(false);
            return c.getResponseCode() == 200 && "pandora-dee-host".equals(Json.str(Json.parse(readAll(c.getInputStream())), "app", null));
        } catch (Exception e) { return false; } finally { if (c != null) c.disconnect(); }
    }
    void use(String url) { if (url.equals(base)) return; base = url; Moves m = moves; if (m != null) m.moved(url); }
    /** The address in use (was) stopped answering: the first other one that answers, in order. → whether one did. */
    public synchronized boolean moveOn(String was) {
        if (!was.equals(base)) return true; // another call moved on already
        for (String a : new ArrayList<String>(addresses)) {
            if (a.equals(was)) continue;
            if (answers(a, 4000)) { use(a); nextHomeTry = System.currentTimeMillis() + homeEveryMs; return true; }
        }
        return false;
    }
    /** Using a later address: now and then, whether an earlier one (home) answers again, to go back to it. → moved */
    boolean tryHome() {
        List<String> all = new ArrayList<String>(addresses); int i = all.indexOf(base);
        if (i <= 0 || System.currentTimeMillis() < nextHomeTry) return false;
        nextHomeTry = System.currentTimeMillis() + homeEveryMs;
        for (String a : all.subList(0, i)) if (answers(a, 1500)) { use(a); return true; }
        return false;
    }

    static String enc(String s) { try { return URLEncoder.encode(s == null ? "" : s, "UTF-8").replace("+", "%20"); } catch (IOException e) { return ""; } }
    String at(String path) { return base + (resident.length() > 0 ? "/r/" + enc(resident) : "") + path; }

    HttpURLConnection open(String method, String path, int readMs) throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(at(path)).openConnection();
        c.setRequestMethod(method);
        c.setConnectTimeout(10000); c.setReadTimeout(readMs);
        c.setUseCaches(false);
        if (token != null && token.length() > 0) c.setRequestProperty("Authorization", "Bearer " + token);
        c.setRequestProperty("X-Page", page);
        return c;
    }

    static String readAll(InputStream in) throws IOException {
        if (in == null) return "";
        ByteArrayOutputStream out = new ByteArrayOutputStream(); byte[] buf = new byte[8192]; int n;
        try { while ((n = in.read(buf)) > 0) out.write(buf, 0, n); } finally { in.close(); }
        return new String(out.toByteArray(), "UTF-8");
    }

    Object send(String method, String path, Object body, int readMs) throws HostException { return sendAnywhere(method, path, body, readMs); }
    Object sendOnce(String method, String path, Object body, int readMs) throws HostException {
        HttpURLConnection c = null;
        int status; String text;
        try {
            c = open(method, path, readMs);
            if (body != null) {
                byte[] b = Json.write(body).getBytes("UTF-8");
                c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                c.setFixedLengthStreamingMode(b.length);
                OutputStream os = c.getOutputStream(); os.write(b); os.close();
            }
            status = c.getResponseCode();
            text = readAll(status >= 400 ? c.getErrorStream() : c.getInputStream());
        } catch (IOException e) {
            throw new Unreached("The host didn't answer at that address.");
        } finally { if (c != null) c.disconnect(); }
        Object o = null; try { o = Json.parse(text); } catch (RuntimeException e) { o = null; }
        if (status >= 400) {
            String why = Json.str(o, "error", null);
            throw new HostException(status, why != null ? why : status == 401 ? "This device isn't paired with her (or was released): pair it again." : "The host said no (" + status + ").");
        }
        return o;
    }
    Object send(String method, String path, Object body) throws HostException { return send(method, path, body, 60000); }
    /** A request at the address in use; when it never reaches her host there, the same at the next address that answers. */
    Object sendAnywhere(String method, String path, Object body, int readMs) throws HostException {
        tryHome();
        String was = base;
        try { return sendOnce(method, path, body, readMs); }
        catch (Unreached e) {
            if (!moveOn(was)) throw new HostException(0, addresses.size() > 1 ? "Her host didn't answer at any of its addresses." : e.getMessage());
            try { return sendOnce(method, path, body, readMs); }
            catch (Unreached e2) { throw new HostException(0, "Her host didn't answer at any of its addresses."); }
        }
    }

    // ---- pairing ----
    /** Who she is, and whether this device is paired: { id, name, paired }. */
    public Map<String, Object> hello() throws HostException {
        Object o = send("GET", "/host/hello", null);
        if (!"pandora-dee-host".equals(Json.str(o, "app", null))) throw new HostException(0, "That address answers, but it isn't a Pandora Dee home host.");
        if (Json.bool(o, "paired", false)) learn(o);
        Object r = Json.get(o, "resident");
        return Json.o("id", Json.str(r, "id", ""), "name", Json.str(r, "name", ""), "paired", Json.bool(o, "paired", false));
    }
    /** Pair this device with the six-digit PIN the host shows; keeps the key it gets, and returns it. */
    public String pair(String pin, String deviceName) throws HostException {
        Object o = send("POST", "/host/pair", Json.o("pin", pin == null ? "" : pin.trim(), "name", deviceName));
        String t = Json.str(o, "token", null);
        if (t == null) throw new HostException(0, "The host paired nothing.");
        token = t; return t;
    }
    /** This device unpairs itself: its key stops working. */
    public void unpair() throws HostException { send("DELETE", "/host/pair", null); token = null; }

    // ---- her chats ----
    /** Her chat list, newest first: [{ id, title, updated }]. */
    public List<Object> chats() throws HostException { return Json.list(send("GET", "/host/state/db/sessions", null), "value"); }
    /** One chat: { id, title, messages } (null when it's gone). */
    public Map<String, Object> chat(String id) throws HostException { return Json.obj(send("GET", "/host/state/db/session:" + enc(id), null), "value"); }
    public Turn say(String text, String chat) throws HostException { return say(text, chat, null); }
    /** With files: [{ name, type, data (base64) }], 10 at most, 25 MB each, 64 MB in all (they're saved in her vault). */
    public Turn say(String text, String chat, List<Object> files) throws HostException {
        Map<String, Object> b = Json.o("text", text, "chat", chat);
        if (files != null && !files.isEmpty()) b.put("files", files);
        return Turn.from(send("POST", "/host/chat", b, 180000));
    }
    /** The turn; with waitMs, once it has more than seenSteps steps, or ends. */
    public Turn turn(String id, int waitMs, int seenSteps) throws HostException {
        return Turn.from(send("GET", "/host/chat/turn/" + enc(id) + "?wait=" + waitMs + "&steps=" + seenSteps, null, waitMs + 30000));
    }
    public Turn stop(String id) throws HostException { return Turn.from(send("POST", "/host/chat/turn/" + enc(id) + "/stop", Json.o())); }
    public Turn retry(String chat) throws HostException { return Turn.from(send("POST", "/host/chat/" + enc(chat) + "/retry", Json.o())); }
    public Turn edit(String chat, int at, String text) throws HostException { return Turn.from(send("POST", "/host/chat/" + enc(chat) + "/edit", Json.o("at", at, "text", text))); }
    public String branch(String chat, int upto) throws HostException { return Json.str(send("POST", "/host/chat/" + enc(chat) + "/branch", Json.o("upto", upto)), "chat", null); }
    public void rename(String chat, String title) throws HostException { send("PUT", "/host/chat/" + enc(chat), Json.o("title", title)); }
    public void delete(String chat) throws HostException { send("DELETE", "/host/chat/" + enc(chat), null); }

    /** Follow a turn to its end, asking the way an old device does (a long poll). */
    public Turn follow(Turn t) throws HostException {
        int seen = t.steps;
        while (t.running()) { t = turn(t.id, 25000, seen); seen = t.steps; }
        return t;
    }

    // ---- her vault ----
    public List<Object> vaultList(String path) throws HostException { return Json.list(send("GET", "/host/vault/list?path=" + enc(path), null), "items"); }
    public Map<String, Object> vaultRead(String path) throws HostException { Object o = send("GET", "/host/vault/file?path=" + enc(path), null); return o instanceof Map ? Json.o("path", Json.str(o, "path", path), "text", Json.str(o, "text", ""), "mtime", Json.num(o, "mtime", 0)) : null; }
    /** Save a note; mtime is its time when read (null: a new one). 409 when someone changed it since. Returns its new time. */
    public double vaultWrite(String path, String text, Double mtime) throws HostException { return Json.num(send("PUT", "/host/vault/file", Json.o("path", path, "text", text, "mtime", mtime)), "mtime", 0); }
    public List<Object> vaultSearch(String q) throws HostException { return Json.list(send("GET", "/host/vault/search?q=" + enc(q) + "&limit=20", null), "results"); }

    // ---- her switches ----
    /** How she is on the host: { switches: { id: { name, wanted, on, why } }, you: { mayChange, place }, napping, … }. */
    public Object status() throws HostException { return send("GET", "/host/status", null); }
    public void setSwitch(String id, boolean on) throws HostException { send("PUT", "/host/settings", Json.o("switches", Json.o(id, on))); }
    public void resume() throws HostException { send("POST", "/host/switches/resume", Json.o()); }
    /** Try her model again: whether it answered. */
    public boolean checkModel() throws HostException { return Json.bool(send("POST", "/host/model/check", Json.o(), 120000), "ok", false); }

    // ---- her settings the host uses (her journal, Storybook, tool router, search by meaning, making chats fit, …) ----
    /** { settings: { journalOn, storyOn, toolRouter, embedOn, compactAuto, compactPct, engine, knowledgeOn, … }, mayChange }. */
    // ---- this device's own tools, lent to her loop on the host (host/devices.cjs, host/API.md) ----
    /** Say which tools this device has (their definitions). Returns the names the host took. */
    public List<Object> offerTools(List<Object> tools) throws HostException { return Json.list(send("PUT", "/host/devices/offer", Json.o("tools", tools)), "tools"); }
    /** Her next call to this device, { id, tool, args }, waiting up to waitMs; null when none came. Throws a 409 when
     *  the host wants the tools offered again first (it forgot this window). */
    public Map<String, Object> nextCall(int waitMs) throws HostException {
        Object o = send("GET", "/host/devices/next?wait=" + waitMs, null, waitMs + 15000);
        if (Json.bool(o, "offer", false)) throw new HostException(409, "offer again");
        return Json.str(o, "id", null) == null ? null : (Map<String, Object>) o;
    }
    /** Answer one of her calls: words, and pictures (base64) and files ({ name, type, data }) it brings. */
    public void answer(String id, boolean ok, String out, List<Object> images, List<Object> imageTypes, List<Object> files) throws HostException {
        Map<String, Object> b = Json.o("id", id, "ok", ok, "out", out == null ? "" : out);
        if (images != null && !images.isEmpty()) { b.put("images", images); b.put("imageTypes", imageTypes); }
        if (files != null && !files.isEmpty()) b.put("files", files);
        send("POST", "/host/devices/result", b, 120000);
    }
    /** This window's tools go away (it closes, or the person stops lending them). */
    public void byeTools() throws HostException { send("POST", "/host/devices/bye", Json.o()); }

    public Object herSettings() throws HostException { return send("GET", "/host/her/settings", null); }
    public void setHerSetting(String key, Object value) throws HostException { send("PUT", "/host/her/settings", Json.o(key, value)); }

    // ---- the live stream ----
    /** Watch what changes until the thread is interrupted or stop() says so; opened again whenever it drops. */
    public void watch(Watcher w, java.util.concurrent.atomic.AtomicBoolean stop) throws HostException {
        int wait = 1000;
        while (!stop.get()) {
            HttpURLConnection c = null;
            try {
                c = open("GET", "/host/state/stream", 60000);
                int st = c.getResponseCode();
                if (st == 401) throw new HostException(401, "This device isn't paired with her (or was released): pair it again.");
                if (st >= 400) throw new IOException("no stream");
                BufferedReader rd = new BufferedReader(new InputStreamReader(c.getInputStream(), "UTF-8"));
                w.live(true); wait = 1000;
                String line;
                while (!stop.get() && (line = rd.readLine()) != null) {
                    if (tryHome()) break; // on a later address and home answers again: open the stream there
                    if (line.length() < 3) continue; // {} heartbeats
                    Object o; try { o = Json.parse(line); } catch (RuntimeException e) { continue; }
                    String kind = Json.str(o, "kind", null); if (kind == null) continue;
                    w.change(kind, Json.str(o, "key", null), Json.str(o, "path", null));
                }
            } catch (HostException e) {
                w.live(false); throw e;
            } catch (IOException e) {
                // dropped: open it again below, at the next of her host's addresses if this one has stopped answering
                String was = base;
                if (!stop.get() && !answers(was, 3000) && moveOn(was)) wait = 250;
            } finally { if (c != null) c.disconnect(); }
            if (stop.get()) return;
            w.live(false);
            try { Thread.sleep(wait); } catch (InterruptedException e) { return; }
            wait = Math.min(wait * 2, 30000);
            w.change("db", "sessions", null);
        }
    }

    /** Titles from a chat list, for checks. */
    public static List<String> titles(List<Object> chats) {
        List<String> r = new ArrayList<String>();
        for (Object c : chats) r.add(Json.str(c, "title", "A chat"));
        return r;
    }
}
