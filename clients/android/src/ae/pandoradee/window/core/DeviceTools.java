// This phone's tools, for her loop on the host (host/devices.cjs, host/API.md "A device's own tools"), while her
// window is open and the person lends them (Settings, off until they turn it on). The same desktop tool her computer
// windows lend, with what a phone can do without asking Android for any new permission:
//   notify            a short notice on the screen: asks no one, it only tells
//   clipboard_write   puts text on the clipboard: asks no one, as her Atelier's phone tool does
//   clipboard_read    what's on the clipboard     ┐ each asks the person first, every time,
//   open              a link, in their browser    │ in a dialog that says what she asks for
//   pick_file         files they choose to give   ┘ her (kept in her vault, under /attachments/<day>/)
// The screen and its windows are a computer's: a phone's screen is her Android app's own screen tool.
// Plain Java: the app gives it its hands (Hands), and Check gives it stand-ins, so the same code is tested on a JVM.
package ae.pandoradee.window.core;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

public final class DeviceTools {
    /** What the phone does for her. Each is called off the screen's thread; ask and pickFiles wait for the person. */
    public interface Hands {
        /** The person's yes, asked in a dialog that says what she asks for. */
        boolean ask(String what);
        void notice(String title, String body);
        /** false when the clipboard can't be reached */
        boolean clipboardWrite(String text);
        /** the clipboard's text, "" when it holds none, null when it can't be read */
        String clipboardRead();
        boolean open(String url);
        /** files the person picks ({ name, type, data (base64) }), an empty list when they pick none */
        List<Object> pickFiles(String prompt);
    }

    public static final List<Object> ACTIONS = new ArrayList<Object>(Arrays.asList("notify", "clipboard_write", "clipboard_read", "open", "pick_file"));

    /** The tool's definition, as the host takes it. */
    public static Map<String, Object> def() {
        return Json.o("type", "function", "function", Json.o(
            "name", "desktop",
            "description", "This Android phone of {{PERSON_NAME}}'s, while its window of yours is open. notify: a short notice on its screen (title, body). clipboard_write: put text on its clipboard (text). clipboard_read: what's on its clipboard. open: open a web link in their browser (url). pick_file: ask them to choose files to give you (prompt: what for); they're kept in your vault. All but notify and clipboard_write ask them first, every time. (Its screen is your Android app's screen tool, not this one.)",
            "parameters", Json.o("type", "object", "properties", Json.o(
                "action", Json.o("type", "string", "enum", ACTIONS),
                "title", Json.o("type", "string", "description", "notify: its title"),
                "body", Json.o("type", "string", "description", "notify: what it says"),
                "text", Json.o("type", "string", "description", "clipboard_write: the text"),
                "url", Json.o("type", "string", "description", "open: an http or https link"),
                "prompt", Json.o("type", "string", "description", "pick_file: what the files are for, in a few words")),
                "required", new ArrayList<Object>(Arrays.asList("action")))));
    }

    /** One answer: { ok, out, files }. */
    public static final class Answer { public boolean ok; public String out; public List<Object> files = new ArrayList<Object>(); Answer(boolean ok, String out) { this.ok = ok; this.out = out; } }

    /** One of her calls, run with the phone's hands. */
    public static Answer run(Map<String, Object> call, Hands h, String whose) {
        Object args = Json.obj(call, "args");
        String action = Json.str(args, "action", "");
        if ("notify".equals(action)) {
            String title = Json.str(args, "title", ""), body = Json.str(args, "body", "");
            if (title.length() == 0 && body.length() == 0) return new Answer(false, "Give the notice a title or some words.");
            h.notice(title.length() > 0 ? cut(title, 120) : whose, cut(body, 500));
            return new Answer(true, "The notice is shown on this phone's screen.");
        }
        if ("clipboard_write".equals(action)) {
            String text = Json.str(args, "text", "");
            if (text.length() == 0) return new Answer(false, "Give the text to put on the clipboard.");
            return h.clipboardWrite(text) ? new Answer(true, "Put " + text.length() + " characters on the clipboard.") : new Answer(false, "This phone's clipboard can't be reached right now.");
        }
        if ("clipboard_read".equals(action)) {
            if (!h.ask("read what's on your clipboard")) return new Answer(false, "They said no.");
            String t = h.clipboardRead();
            if (t == null) return new Answer(false, "This phone's clipboard can't be read right now (Android lets only the app in front read it).");
            return new Answer(true, t.length() == 0 ? "The clipboard is empty." : t.length() > 20000 ? t.substring(0, 20000) + "\n…(the rest left out)" : t);
        }
        if ("open".equals(action)) {
            String url = Json.str(args, "url", "");
            String host = hostOf(url);
            if (host == null) return new Answer(false, "Only http and https links.");
            if (!h.ask("open " + host + " in your browser\n\n" + url)) return new Answer(false, "They said no.");
            return h.open(url) ? new Answer(true, "Opened " + url + " in their browser.") : new Answer(false, "This phone has nothing to open the link with.");
        }
        if ("pick_file".equals(action)) {
            List<Object> got = h.pickFiles(Json.str(args, "prompt", ""));
            if (got == null || got.isEmpty()) return new Answer(false, "They chose no files.");
            StringBuilder names = new StringBuilder();
            for (Object f : got) names.append(names.length() > 0 ? ", " : "").append(Json.str(f, "name", "a file"));
            Answer a = new Answer(true, "They gave you: " + names);
            a.files.addAll(got.subList(0, Math.min(10, got.size())));
            return a;
        }
        return new Answer(false, "desktop on this phone does notify, clipboard_write, clipboard_read, open and pick_file (not \"" + action + "\").");
    }

    static String cut(String s, int n) { return s.length() > n ? s.substring(0, n) : s; }
    /** The link's host when it's an http or https link, else null. */
    static String hostOf(String url) {
        try {
            java.net.URI u = new java.net.URI(url);
            String sch = u.getScheme() == null ? "" : u.getScheme().toLowerCase();
            return ("http".equals(sch) || "https".equals(sch)) && u.getHost() != null ? u.getHost() : null;
        } catch (Exception e) { return null; }
    }

    /**
     * Lend the tool until stop is set: offer it, then answer her calls one by one. offered runs once the host has taken
     * the offer (the first time). A host that forgets this window (a 409) is offered the tool again; a host that doesn't
     * answer is asked again after a pause that grows to thirty seconds.
     */
    public static void lend(HostApi api, Hands h, String whose, AtomicBoolean stop, Runnable offered) {
        boolean on = false; int wait = 1000; boolean told = false;
        while (!stop.get()) {
            try {
                if (!on) { api.offerTools(new ArrayList<Object>(Arrays.asList((Object) def()))); on = true; if (!told && offered != null) { told = true; offered.run(); } }
                Map<String, Object> call = api.nextCall(25000);
                wait = 1000;
                if (call == null || stop.get()) continue;
                Answer a;
                try { a = run(call, h, whose); } catch (RuntimeException e) { a = new Answer(false, String.valueOf(e.getMessage())); }
                api.answer(Json.str(call, "id", ""), a.ok, a.out, null, null, a.files);
            } catch (HostApi.HostException e) {
                if (e.status == 409) { on = false; continue; }
                if (e.status == 401) return;
                on = false;
                try { Thread.sleep(wait); } catch (InterruptedException x) { return; }
                wait = Math.min(wait * 2, 30000);
            }
        }
        try { api.byeTools(); } catch (HostApi.HostException e) { /* gone already */ }
    }
}
