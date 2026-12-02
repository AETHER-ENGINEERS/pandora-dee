// Her Android window's core from a command line, on a plain JVM: the same pairing and talking the app does, with the
// same options as the Linux and macOS window (tests/clients_e2e_test.mjs runs both against a real host).
//   java -cp <classes> ae.pandoradee.window.core.Check --profile <name> --host <address> [--resident <id>] --pair <PIN> [--device <name>]
//   java -cp <classes> ae.pandoradee.window.core.Check --profile <name> --say <text> --check [--chat <id>]
//   java -cp <classes> ae.pandoradee.window.core.Check --profile <name> --say <text> --file <path> --check [--chat <id>]
//   java -cp <classes> ae.pandoradee.window.core.Check --profile <name> --chat <id> --edit <at> --say <text> --check
//   java -cp <classes> ae.pandoradee.window.core.Check --profile <name> --chat <id> --branch <upto>
//   java -cp <classes> ae.pandoradee.window.core.Check --profile <name> --settings [--set <key>=<true|false|text>]
//   … --address <url> adds an address of her host by hand (kept once learned); the output says which one was used
//   java -cp <classes> ae.pandoradee.window.core.Check --profile <name> --lend [--yes] [--give <path>] --say <text> --check
//       (lends her the phone's desktop tool while the turn runs, with stand-in hands: --yes says yes when asked, --give
//       is the file the person "picks"; what the hands did is printed as "lent": [...])
//   java -cp <classes> ae.pandoradee.window.core.Check --profile <name> --unpair
//   java -cp <classes> ae.pandoradee.window.core.Check --find
// Profiles go in PANDORA_DEE_CONFIG (default ./profiles): profile.json, and the key in a file only this account reads.
package ae.pandoradee.window.core;

import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

public final class Check {
    static String[] args;
    static String opt(String n) { for (int i = 0; i + 1 < args.length; i++) if (args[i].equals("--" + n)) return args[i + 1]; return null; }
    static boolean flag(String n) { for (String a : args) if (a.equals("--" + n)) return true; return false; }

    public static void main(String[] a) {
        args = a;
        try { System.exit(run()); }
        catch (HostApi.HostException e) { System.err.println(e.getMessage()); System.exit(3); }
        catch (Exception e) { System.err.println(e.getMessage()); System.exit(1); }
    }

    static File dir(String profile) {
        String root = System.getenv("PANDORA_DEE_CONFIG");
        return new File(root == null || root.length() == 0 ? "profiles" : root, profile.replaceAll("[^a-zA-Z0-9_-]", "-"));
    }
    static String read(File f) throws IOException { FileInputStream in = new FileInputStream(f); try { return HostApi.readAll(in); } finally { in.close(); } }
    static void write(File f, String text, boolean secret) throws IOException {
        f.getParentFile().mkdirs();
        if (secret) { f.delete(); f.createNewFile(); f.setReadable(false, false); f.setWritable(false, false); f.setReadable(true, true); f.setWritable(true, true); }
        FileOutputStream out = new FileOutputStream(f); try { out.write(text.getBytes("UTF-8")); } finally { out.close(); }
    }

    static int run() throws Exception {
        if (flag("find")) {
            for (Discovery.Found f : Discovery.find(1500)) System.out.println(f.url + "\t" + f.name);
            return 0;
        }
        String profile = opt("profile") != null ? opt("profile") : "default";
        File d = dir(profile), pf = new File(d, "profile.json"), kf = new File(d, "key");
        Object p = pf.exists() ? Json.parse(read(pf)) : Json.o();
        if (opt("pair") != null) {
            String host = opt("host") != null ? opt("host") : Json.str(p, "host", null);
            String resident = opt("resident") != null ? opt("resident") : Json.str(p, "resident", "");
            if (host == null) { System.err.println("Say which host: --host http://the-host:8741"); return 2; }
            HostApi api = new HostApi(host, resident, null);
            Map<String, Object> hello = api.hello();
            String device = opt("device") != null ? opt("device") : "Android";
            String token = api.pair(opt("pair"), device);
            write(pf, Json.write(Json.o("host", api.base, "resident", api.resident, "residentName", hello.get("name"), "device", device)), false);
            write(kf, token, true);
            System.out.println(Json.write(Json.o("paired", true, "profile", profile, "host", api.base, "resident", api.resident, "name", hello.get("name"), "keyIn", "file")));
            return 0;
        }
        String token = kf.exists() ? read(kf).trim() : null;
        if (token == null || token.length() == 0) { System.err.println("This profile isn't paired: --pair <PIN> first."); return 2; }
        final HostApi api = new HostApi(Json.str(p, "host", ""), Json.str(p, "resident", ""), token);
        // her host's other addresses, kept with the profile (learned on hello), and any given with --address
        java.util.List<String> kept = new java.util.ArrayList<String>(); for (Object a : Json.list(p, "addresses")) if (a instanceof String) kept.add((String) a);
        if (opt("address") != null) kept.add(opt("address"));
        api.addAddresses(kept);
        final Object prof = p; final File pfile = pf;
        api.moves = new HostApi.Moves() {
            public void moved(String url) { System.err.println("now at " + url); }
            public void learned(java.util.List<String> all) {
                try { Map<String, Object> o = new java.util.LinkedHashMap<String, Object>((Map<String, Object>) prof); o.put("addresses", new java.util.ArrayList<Object>(all)); write(pfile, Json.write(o), false); } catch (Exception e) { /* kept for this run */ }
            }
        };
        if (opt("home-every") != null) api.homeEveryMs = Long.parseLong(opt("home-every"));
        if (flag("unpair")) {
            try { api.unpair(); } catch (HostApi.HostException e) { if (e.status != 401 && e.status != 0) throw e; }
            kf.delete();
            System.out.println(Json.write(Json.o("paired", false, "profile", profile)));
            return 0;
        }
        Map<String, Object> hello = api.hello();
        if (!Boolean.TRUE.equals(hello.get("paired"))) { System.err.println("Her host doesn't know this device any more: pair it again."); return 2; }
        if (opt("branch") != null) {
            String id = api.branch(opt("chat"), Integer.parseInt(opt("branch")));
            System.out.println(Json.write(Json.o("chat", id, "messages", Json.list(api.chat(id), "messages").size())));
            return id != null ? 0 : 4;
        }
        if (flag("settings")) {
            String set = opt("set");
            if (set != null) { int i = set.indexOf('='); String v = set.substring(i + 1); api.setHerSetting(set.substring(0, i), "true".equals(v) ? (Object) Boolean.TRUE : "false".equals(v) ? (Object) Boolean.FALSE : v); }
            System.out.println(Json.write(api.herSettings()));
            return 0;
        }
        String text = opt("say");
        if (text == null) { int n = api.chats().size(); System.out.println(Json.write(Json.o("resident", hello.get("id"), "name", hello.get("name"), "chats", n, "address", api.base, "addresses", new java.util.ArrayList<Object>(api.addresses)))); return 0; }
        java.util.List<Object> files = new java.util.ArrayList<Object>();
        if (opt("file") != null) {
            File f = new File(opt("file")); FileInputStream in = new FileInputStream(f);
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(); byte[] b = new byte[65536]; int n;
            try { while ((n = in.read(b)) > 0) out.write(b, 0, n); } finally { in.close(); }
            files.add(Json.o("name", f.getName(), "type", "text/plain", "data", java.util.Base64.getEncoder().encodeToString(out.toByteArray())));
        }
        // her phone's tools, lent while the turn runs, with stand-in hands
        final AtomicBoolean lendStop = new AtomicBoolean(false); final java.util.List<Object> lent = new java.util.ArrayList<Object>();
        Thread lender = null;
        if (flag("lend")) {
            final HostApi la = new HostApi(api.base, api.resident, api.token);
            final java.util.concurrent.CountDownLatch up = new java.util.concurrent.CountDownLatch(1);
            final boolean yes = flag("yes"); final String give = opt("give"); final String[] clip = { "" };
            final DeviceTools.Hands hands = new DeviceTools.Hands() {
                public boolean ask(String what) { synchronized (lent) { lent.add("asked: " + what.split("\n")[0] + (yes ? " (yes)" : " (no)")); } return yes; }
                public void notice(String title, String body) { synchronized (lent) { lent.add("notice: " + title + " / " + body); } }
                public boolean clipboardWrite(String t) { clip[0] = t; synchronized (lent) { lent.add("clipboard: " + t); } return true; }
                public String clipboardRead() { return clip[0]; }
                public boolean open(String url) { synchronized (lent) { lent.add("opened: " + url); } return true; }
                public java.util.List<Object> pickFiles(String prompt) {
                    java.util.List<Object> out = new java.util.ArrayList<Object>();
                    if (give == null) return out;
                    try { File f = new File(give); out.add(Json.o("name", f.getName(), "type", "text/plain", "data", java.util.Base64.getEncoder().encodeToString(java.nio.file.Files.readAllBytes(f.toPath())))); } catch (IOException e) { /* none */ }
                    return out;
                }
            };
            lender = new Thread(new Runnable() { public void run() { DeviceTools.lend(la, hands, "Her", lendStop, new Runnable() { public void run() { up.countDown(); } }); } });
            lender.setDaemon(true); lender.start();
            up.await(10, java.util.concurrent.TimeUnit.SECONDS);
        }
        HostApi.Turn t;
        try { t = api.follow(opt("edit") != null ? api.edit(opt("chat"), Integer.parseInt(opt("edit")), text) : api.say(text, opt("chat"), files)); }
        finally { lendStop.set(true); }
        if (lender != null) lender.join(30000);
        Map<String, Object> chat = api.chat(t.chat);
        List<Object> msgs = Json.list(chat, "messages");
        Map<String, Object> said = Json.o("resident", hello.get("id"), "chat", t.chat, "state", t.state, "reply", t.reply, "error", t.error, "steps", t.steps, "messages", msgs.size(), "address", api.base, "addresses", new java.util.ArrayList<Object>(api.addresses));
        if (flag("lend")) synchronized (lent) { said.put("lent", lent); }
        System.out.println(Json.write(said));
        return "done".equals(t.state) ? 0 : 4;
    }
}
