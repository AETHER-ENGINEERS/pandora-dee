// Her window on Android: a native client of her home host (host/API.md), drawn with Android's own views and fonts, no
// web view. Each install is made for one resident (build-apk.sh --resident): its own app, its own name, its own key,
// so installing one never replaces another. Pairing, her chats live, talking with her (her tool steps folded, Stop),
// retry, rename and delete, editing a message and branching a chat, files with a message, her vault (read, edit, new
// note, search), her switches, her models and her settings, and unpairing.
package ae.pandoradee.window;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.DialogInterface;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.util.Base64;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CompoundButton;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import ae.pandoradee.window.core.DeviceTools;
import ae.pandoradee.window.core.Discovery;
import ae.pandoradee.window.core.HostApi;
import ae.pandoradee.window.core.Json;

import java.io.InputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public class MainActivity extends Activity {
    static final int BG = 0xFF120E18, CARD = 0xFF1E1826, MINE = 0xFF3A2650, TEXT = 0xFFEDE6F5, MUTED = 0xFF9A90A8, VIOLET = 0xFFBD72F3;

    SharedPreferences prefs;
    /** Whom this install is for, baked in by build-apk.sh: { id, name, host }. */
    Object baked;
    HostApi api;
    AtomicBoolean watching;
    /** set to stop lending her this phone's tools (DeviceTools), null while not lending */
    AtomicBoolean lending;
    String screen = "", chatId, vaultPath = "/";
    HostApi.Turn running;
    TextView status, herName;
    LinearLayout page;
    ScrollView pageScroll;

    // ---------------------------------------------------------------- life
    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        prefs = getSharedPreferences("her-window", MODE_PRIVATE);
        baked = readBaked();
        LinearLayout root = column();
        root.setBackgroundColor(BG);
        root.setPadding(dp(12), dp(10), dp(12), dp(8));
        herName = text(name(), 20, TEXT); herName.setTypeface(Typeface.DEFAULT_BOLD);
        status = text("", 13, MUTED);
        root.addView(herName); root.addView(status);
        pageScroll = new ScrollView(this);
        page = column();
        pageScroll.addView(page);
        root.addView(pageScroll, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        setContentView(root);
        setTitle(name());
        String token = KeySeal.load(prefs);
        if (token == null || prefs.getString("host", "").length() == 0) showPairing(null);
        else { connect(token); showChats(); }
    }

    @Override protected void onDestroy() { if (watching != null) watching.set(true); stopLending(); super.onDestroy(); }

    @Override public void onBackPressed() {
        if ("chat".equals(screen) || "vault".equals(screen) || "settings".equals(screen)) {
            if ("vault".equals(screen) && !"/".equals(vaultPath)) { showVault(parentOf(vaultPath)); return; }
            showChats(); return;
        }
        super.onBackPressed();
    }

    Object readBaked() {
        try {
            InputStream in = getAssets().open("resident.json");
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(); byte[] b = new byte[4096]; int n;
            while ((n = in.read(b)) > 0) out.write(b, 0, n);
            in.close();
            return Json.parse(new String(out.toByteArray(), "UTF-8"));
        } catch (Exception e) { return Json.o(); }
    }
    String name() { String n = prefs != null ? prefs.getString("residentName", "") : ""; return n.length() > 0 ? n : Json.str(baked, "name", "Pandora Dee"); }

    void connect(String token) {
        try { api = new HostApi(prefs.getString("host", ""), prefs.getString("resident", ""), token); }
        catch (HostApi.HostException e) { showPairing(e.getMessage()); return; }
        // her host's other addresses (the tailnet's, away from home): kept, learned again on hello, and said when they change
        api.addAddresses(savedAddresses());
        api.moves = new HostApi.Moves() {
            public void moved(String url) { say("Talking with her " + where() + " now."); }
            public void learned(List<String> all) { saveAddresses(all); }
        };
        final HostApi a = api;
        bg(new Job() { void work() throws Exception { a.hello(); } });
        watch();
        startLending();
    }

    // ---------------------------------------------------------------- her host's addresses
    List<String> savedAddresses() {
        List<String> out = new ArrayList<String>();
        try { for (Object o : (List<Object>) Json.parse(prefs.getString("addresses", "[]"))) if (o instanceof String) out.add((String) o); } catch (RuntimeException e) { /* none kept */ }
        return out;
    }
    void saveAddresses(List<String> all) { prefs.edit().putString("addresses", Json.write(new ArrayList<Object>(all))).apply(); }
    /** Which of her host's addresses is in use, in words: at home, on the tailnet, … */
    String where() {
        if (api == null) return "";
        String k = api.kind();
        if ("home".equals(k)) return "at home"; if ("tailnet".equals(k)) return "on the tailnet"; if ("this machine".equals(k)) return "on this phone";
        String b = api.base; int i = b.indexOf("://"); return "at " + (i >= 0 ? b.substring(i + 3) : b);
    }

    // ---------------------------------------------------------------- small helpers
    int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    LinearLayout column() { LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.VERTICAL); return l; }
    LinearLayout row() { LinearLayout l = new LinearLayout(this); l.setOrientation(LinearLayout.HORIZONTAL); l.setGravity(Gravity.CENTER_VERTICAL); return l; }
    TextView text(String s, int sp, int color) { TextView t = new TextView(this); t.setText(s == null ? "" : s); t.setTextSize(sp); t.setTextColor(color); return t; }
    Button button(String label, View.OnClickListener l) { Button b = new Button(this); b.setText(label); b.setOnClickListener(l); return b; }
    EditText box(String hint, String value, int type) {
        EditText e = new EditText(this); e.setHint(hint); e.setText(value == null ? "" : value); e.setTextColor(TEXT); e.setHintTextColor(MUTED); e.setInputType(type); return e;
    }
    void say(final String s) { runOnUiThread(new Runnable() { public void run() { status.setText(s == null ? "" : s); } }); }
    void ui(Runnable r) { runOnUiThread(r); }
    TextView card(String s, int bg, boolean right) {
        TextView t = text(s, 16, TEXT); t.setTextIsSelectable(true); t.setBackgroundColor(bg); t.setPadding(dp(8), dp(6), dp(8), dp(6));
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.setMargins(right ? dp(40) : 0, dp(4), right ? 0 : dp(40), dp(4)); p.gravity = right ? Gravity.END : Gravity.START;
        t.setLayoutParams(p);
        return t;
    }
    static String parentOf(String p) { while (p.endsWith("/") && p.length() > 1) p = p.substring(0, p.length() - 1); int i = p.lastIndexOf('/'); return i <= 0 ? "/" : p.substring(0, i); }

    /** Work off the screen's thread; its trouble said in the status line, a 401 back to pairing. */
    abstract class Job implements Runnable {
        abstract void work() throws Exception;
        public void run() {
            try { work(); }
            catch (final HostApi.HostException e) {
                if (e.status == 401) { KeySeal.forget(prefs); ui(new Runnable() { public void run() { showPairing(e.getMessage()); } }); }
                else say(e.getMessage());
            }
            catch (Exception e) { say("Something went wrong here: " + e.getMessage()); }
        }
    }
    void bg(Job j) { new Thread(j).start(); }

    void nav() {
        LinearLayout r = row();
        r.addView(button("Chats", new View.OnClickListener() { public void onClick(View v) { showChats(); } }));
        r.addView(button("Vault", new View.OnClickListener() { public void onClick(View v) { showVault("/"); } }));
        r.addView(button("Settings", new View.OnClickListener() { public void onClick(View v) { showSettings(); } }));
        page.addView(r);
    }

    // ---------------------------------------------------------------- the live stream
    void watch() {
        if (watching != null) watching.set(true);
        final AtomicBoolean stop = new AtomicBoolean(false); watching = stop;
        final HostApi a = api;
        new Thread(new Runnable() { public void run() {
            try {
                a.watch(new HostApi.Watcher() {
                    public void live(final boolean on) { ui(new Runnable() { public void run() { herName.setTextColor(on ? VIOLET : TEXT); } }); }
                    public void change(final String kind, final String key, final String path) {
                        ui(new Runnable() { public void run() {
                            if ("show".equals(kind) && path != null) { showNote(path); return; }
                            if (!"db".equals(kind) || key == null) return;
                            if ("chats".equals(screen) && (key.equals("sessions") || key.startsWith("session:"))) showChats();
                            else if ("chat".equals(screen) && chatId != null && key.equals("session:" + chatId)) loadChat(chatId);
                        } });
                    }
                }, stop);
            } catch (final HostApi.HostException e) {
                if (e.status == 401 && !stop.get()) { KeySeal.forget(prefs); ui(new Runnable() { public void run() { showPairing(e.getMessage()); } }); }
            }
        } }).start();
    }

    // ---------------------------------------------------------------- pairing
    void showPairing(String why) {
        screen = "pair"; page.removeAllViews(); if (watching != null) watching.set(true);
        herName.setText(name()); status.setText(why == null ? "" : why);
        final EditText host = box("her host's address, like http://the-host:8741", prefs.getString("host", Json.str(baked, "host", "")), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        final EditText resident = box("her id on that host (empty for its first resident)", prefs.getString("resident", Json.str(baked, "id", "")), InputType.TYPE_CLASS_TEXT);
        final EditText pin = box("the six-digit PIN her host shows", "", InputType.TYPE_CLASS_NUMBER);
        final EditText device = box("this phone's name, as her host lists it", prefs.getString("device", "Android" + (Build.MODEL != null && Build.MODEL.length() > 0 ? " (" + Build.MODEL + ")" : "")), InputType.TYPE_CLASS_TEXT);
        final LinearLayout found = column();
        page.addView(text("Pair this phone with her home host", 18, TEXT));
        page.addView(text("Her host shows a six-digit PIN: in its own window, or at her jetty in the Harbor. A PIN works once, for ten minutes.", 14, MUTED));
        page.addView(button("Look for her host", new View.OnClickListener() { public void onClick(View v) {
            say("Asking the house's network…");
            bg(new Job() { void work() {
                final List<Discovery.Found> hosts = Discovery.find(1500);
                ui(new Runnable() { public void run() {
                    found.removeAllViews();
                    for (final Discovery.Found f : hosts) {
                        if (f.residents.isEmpty()) f.residents.add(new String[] { "", f.name });
                        for (final String[] r : f.residents)
                            found.addView(button((r[1].length() > 0 ? r[1] : r[0]) + "  ·  " + f.url, new View.OnClickListener() { public void onClick(View v) { host.setText(f.url); resident.setText(r[0]); } }));
                    }
                    status.setText(hosts.isEmpty() ? "No host answered. Type its address (her host's window or her jetty in the Harbor shows it)." : "Pick her, then type the PIN.");
                } });
            } });
        } }));
        page.addView(found);
        page.addView(host); page.addView(resident); page.addView(pin); page.addView(device);
        page.addView(button("Pair", new View.OnClickListener() { public void onClick(View v) {
            final String h = host.getText().toString(), r = resident.getText().toString(), p = pin.getText().toString(), d = device.getText().toString();
            say("Pairing…");
            bg(new Job() { void work() throws Exception {
                HostApi a = new HostApi(h, r, null);
                Map<String, Object> hello = a.hello();
                String token = a.pair(p, d);
                prefs.edit().putString("host", a.base).putString("resident", a.resident).putString("device", d).putString("residentName", (String) hello.get("name")).putString("lastChat", "").commit();
                KeySeal.save(prefs, token);
                ui(new Runnable() { public void run() { herName.setText(name()); connect(KeySeal.load(prefs)); say("Paired. Its key is kept " + KeySeal.where(prefs) + "."); showChats(); } });
            } });
        } }));
    }

    // ---------------------------------------------------------------- her chats
    void showChats() {
        screen = "chats"; chatId = null; page.removeAllViews(); nav();
        page.addView(button("New chat", new View.OnClickListener() { public void onClick(View v) { openChat(null); } }));
        final LinearLayout list = column(); page.addView(list);
        bg(new Job() { void work() throws Exception {
            final List<Object> chats = api.chats();
            ui(new Runnable() { public void run() {
                if (!"chats".equals(screen)) return;
                list.removeAllViews();
                if (chats.isEmpty()) list.addView(text("No chats yet. Her chats are kept on her host, so every device of hers sees them.", 14, MUTED));
                for (Object c : chats) {
                    final String id = Json.str(c, "id", null);
                    TextView t = card(Json.str(c, "title", "A chat"), CARD, false);
                    t.setTextIsSelectable(false);
                    t.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { openChat(id); } });
                    list.addView(t);
                }
            } });
        } });
    }

    LinearLayout messages; EditText input; Button sendBtn, stopBtn; TextView chatTitle;
    /** Files waiting to go with the next message: { name, type, data (base64) }. */
    final List<Object> pending = new ArrayList<Object>();
    LinearLayout pendingRow; TextView editingNote;
    /** The message being edited (its place in the chat), or -1. */
    int editingAt = -1;
    static final int PICK_FILES = 41;
    static final long FILE_MAX = 25L * 1024 * 1024;

    void openChat(String id) {
        screen = "chat"; chatId = id; page.removeAllViews(); nav();
        chatTitle = text(id == null ? "A new chat" : "…", 17, TEXT); chatTitle.setTypeface(Typeface.DEFAULT_BOLD);
        page.addView(chatTitle);
        if (id != null) {
            LinearLayout acts = row();
            acts.addView(button("Ask again", new View.OnClickListener() { public void onClick(View v) { if (chatId != null && running == null) begin("retry", null); } }));
            acts.addView(button("Rename", new View.OnClickListener() { public void onClick(View v) { renameRow(); } }));
            acts.addView(button("Delete", new View.OnClickListener() { public void onClick(final View v) {
                if (!"Sure?".equals(((Button) v).getText().toString())) { ((Button) v).setText("Sure?"); say("Tap again to delete this chat from every device of hers."); return; }
                final String c = chatId;
                bg(new Job() { void work() throws Exception { api.delete(c); say("Deleted."); ui(new Runnable() { public void run() { showChats(); } }); } });
            } }));
            page.addView(acts);
        }
        messages = column(); page.addView(messages);
        editingAt = -1; pending.clear();
        editingNote = text("", 13, VIOLET); editingNote.setVisibility(View.GONE);
        editingNote.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { stopEditing(); } });
        page.addView(editingNote);
        pendingRow = column(); page.addView(pendingRow);
        input = box("Say something to her", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTILINE | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        input.setMinLines(2);
        page.addView(input);
        LinearLayout r = row();
        sendBtn = button("Send", new View.OnClickListener() { public void onClick(View v) {
            String t = input.getText().toString().trim();
            if (running != null) return;
            if (editingAt >= 0) { if (t.length() > 0) begin("edit", t); }
            else if (t.length() > 0 || !pending.isEmpty()) begin("say", t);
        } });
        Button attach = button("📎", new View.OnClickListener() { public void onClick(View v) {
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
            if (Build.VERSION.SDK_INT >= 18) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            try { startActivityForResult(i, PICK_FILES); } catch (Exception e) { say("This phone has nothing to pick files with."); }
        } });
        stopBtn = button("Stop", new View.OnClickListener() { public void onClick(View v) {
            final HostApi.Turn t = running; if (t == null) return;
            bg(new Job() { void work() throws Exception { api.stop(t.id); } });
        } });
        stopBtn.setVisibility(View.GONE);
        r.addView(attach); r.addView(sendBtn); r.addView(stopBtn);
        page.addView(r);
        if (id != null) { prefs.edit().putString("lastChat", id).commit(); loadChat(id); }
    }

    void renameRow() {
        final EditText t = box("a new name for this chat", chatTitle.getText().toString(), InputType.TYPE_CLASS_TEXT);
        page.addView(t, 1);
        page.addView(button("Save the name", new View.OnClickListener() { public void onClick(View v) {
            final String name = t.getText().toString().trim(), c = chatId;
            if (name.length() == 0) return;
            bg(new Job() { void work() throws Exception { api.rename(c, name); ui(new Runnable() { public void run() { openChat(c); } }); } });
        } }), 2);
    }

    void loadChat(final String id) {
        bg(new Job() { void work() throws Exception {
            final Map<String, Object> c = api.chat(id);
            ui(new Runnable() { public void run() { if ("chat".equals(screen) && id.equals(chatId)) render(c); } });
        } });
    }

    void render(Map<String, Object> c) {
        if (c == null) { showChats(); return; }
        chatTitle.setText(Json.str(c, "title", "A chat"));
        messages.removeAllViews();
        List<Object> ms = Json.list(c, "messages");
        Set<String> calls = new HashSet<String>();
        for (Object m : ms) for (Object tc : Json.list(m, "tool_calls")) { String i = Json.str(tc, "_id", null); if (i != null) calls.add(i); }
        for (int i = 0; i < ms.size(); i++) {
            Object m = ms.get(i);
            String role = Json.str(m, "role", "");
            if ("user".equals(role)) {
                String said = Json.str(m, "display", Json.str(m, "content", ""));
                StringBuilder files = new StringBuilder();
                for (Object a : Json.list(m, "attachments")) files.append("\n📎 ").append(Json.str(a, "name", "a file"));
                TextView t = card(said + files, MINE, true); messageActions(t, i, said, true); messages.addView(t);
            } else if ("assistant".equals(role)) {
                String content = Json.str(m, "content", ""), err = Json.str(m, "_error", null);
                if (content.length() > 0) { TextView t = card(content, CARD, false); messageActions(t, i, content, false); messages.addView(t); }
                if (err != null) messages.addView(text(err, 14, MUTED));
                for (Object tc : Json.list(m, "tool_calls")) {
                    Object fn = Json.get(tc, "function");
                    Object args = Json.get(fn, "arguments");
                    String result = null; String id = Json.str(tc, "_id", "");
                    for (Object t : ms) if ("tool".equals(Json.str(t, "role", "")) && id.equals(Json.str(t, "_for", null))) result = Json.str(t, "content", "");
                    messages.addView(step("🔧 " + Json.str(fn, "name", "a tool"), "asked: " + (args instanceof String ? (String) args : Json.write(args)) + (result != null ? "\n\ngave back (it may quote untrusted pages):\n" + result : "")));
                }
            } else if ("tool".equals(role) && !calls.contains(Json.str(m, "_for", ""))) messages.addView(step("↳ " + Json.str(m, "tool_name", "a tool"), Json.str(m, "content", "")));
        }
        if (running != null) messages.addView(text("She's working…", 14, MUTED));
        pageScroll.post(new Runnable() { public void run() { pageScroll.fullScroll(130 /* View.FOCUS_DOWN */); } });
    }

    /** A tool step, folded: tap it to see what she asked and what came back. */
    View step(String head, String body) {
        LinearLayout l = column();
        final TextView h = text(head + "  ▸", 13, MUTED);
        final TextView b = text(body, 13, TEXT); b.setTypeface(Typeface.MONOSPACE); b.setTextIsSelectable(true); b.setVisibility(View.GONE);
        h.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { b.setVisibility(b.getVisibility() == View.GONE ? View.VISIBLE : View.GONE); } });
        l.addView(h); l.addView(b);
        return l;
    }

    /** Start a turn (a message, or asking again) and follow it to its end. */
    void begin(final String how, final String text) {
        final String chat = chatId;
        sendBtn.setEnabled(false); stopBtn.setVisibility(View.VISIBLE); say("");
        bg(new Job() { void work() throws Exception {
            try {
                final List<Object> files = new ArrayList<Object>(pending);
                final int at = editingAt;
                HostApi.Turn t = "retry".equals(how) ? api.retry(chat) : "edit".equals(how) ? api.edit(chat, at, text) : api.say(text, chat, files);
                ui(new Runnable() { public void run() { pending.clear(); showPending(); stopEditing(); } });
                running = t;
                final String id = t.chat;
                ui(new Runnable() { public void run() { if ("say".equals(how)) input.setText(""); if (chatId == null) { chatId = id; prefs.edit().putString("lastChat", id).commit(); } loadChat(id); } });
                t = api.follow(t);
                if ("failed".equals(t.state)) say(t.error != null ? t.error : "She couldn't answer right now.");
                else if ("stopped".equals(t.state)) say("Stopped.");
            } finally {
                running = null;
                ui(new Runnable() { public void run() { sendBtn.setEnabled(true); stopBtn.setVisibility(View.GONE); if (chatId != null && "chat".equals(screen)) loadChat(chatId); } });
            }
        } });
    }

    /** Long-press a message: edit yours and ask her again from there, branch the chat from it, or copy it. */
    void messageActions(TextView t, final int at, final String words, final boolean mine) {
        t.setOnLongClickListener(new View.OnLongClickListener() { public boolean onLongClick(View v) {
            final String[] items = mine ? new String[] { "Edit, and ask her again from here", "Branch from here", "Copy" } : new String[] { "Branch from here", "Copy" };
            new AlertDialog.Builder(this_()).setItems(items, new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int which) {
                String pick = items[which];
                if (pick.startsWith("Edit")) {
                    if (running != null) return;
                    editingAt = at; input.setText(words); pending.clear(); showPending();
                    editingNote.setText("Editing a message: Send asks her again from there, and what came after it goes from this chat (branch first to keep it). Tap here to stop editing.");
                    editingNote.setVisibility(View.VISIBLE);
                } else if (pick.startsWith("Branch")) {
                    final String c = chatId;
                    bg(new Job() { void work() throws Exception {
                        final String id = api.branch(c, at + 1);
                        if (id != null) ui(new Runnable() { public void run() { openChat(id); say("A new chat, from that message on: the first is as it was."); } });
                    } });
                } else {
                    ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("her chat", words));
                    say("Copied.");
                }
            } }).show();
            return true;
        } });
    }
    void stopEditing() { editingAt = -1; if (editingNote != null) editingNote.setVisibility(View.GONE); }

    /** The files waiting to go: each with ✕ to take it away. */
    void showPending() {
        if (pendingRow == null) return;
        pendingRow.removeAllViews();
        for (final Object f : new ArrayList<Object>(pending)) {
            TextView t = text("📎 " + Json.str(f, "name", "a file") + "   ✕", 14, MUTED);
            t.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { pending.remove(f); showPending(); } });
            pendingRow.addView(t);
        }
    }

    @Override protected void onActivityResult(int code, int result, final Intent data) {
        final List<Uri> uris = new ArrayList<Uri>();
        if (result == RESULT_OK && data != null) {
            ClipData many = data.getClipData();
            if (many != null) for (int i = 0; i < many.getItemCount(); i++) uris.add(many.getItemAt(i).getUri());
            else if (data.getData() != null) uris.add(data.getData());
        }
        if (code == PICK_FOR_HER) { // her pick_file: read off the screen's thread, then handed to the waiting call
            new Thread(new Runnable() { public void run() {
                List<Object> got = new ArrayList<Object>();
                try { readFiles(uris, got); } catch (Exception e) { got.clear(); }
                pickedForHer = got; CountDownLatch w = pickWait; if (w != null) w.countDown();
            } }).start();
            return;
        }
        if (code != PICK_FILES || uris.isEmpty()) return;
        say("Reading " + uris.size() + (uris.size() == 1 ? " file…" : " files…"));
        bg(new Job() { void work() throws Exception {
            final List<Object> got = new ArrayList<Object>(); final String left = readFiles(uris, got);
            ui(new Runnable() { public void run() {
                for (Object f : got) if (pending.size() < 10) pending.add(f);
                showPending();
                say(left.length() > 0 ? "Left out:" + left : got.size() > 0 ? "They'll go with your next message." : "");
            } });
        } });
    }

    /** Files the person picked, read into { name, type, data (base64) }: 25 MB each at most. → what was left out. */
    String readFiles(List<Uri> uris, List<Object> got) throws Exception {
            String skipped = "";
            for (Uri u : uris) {
                String name = u.getLastPathSegment() != null ? u.getLastPathSegment() : "a file"; long size = -1;
                Cursor c = getContentResolver().query(u, null, null, null, null);
                if (c != null) {
                    try {
                        if (c.moveToFirst()) {
                            int n = c.getColumnIndex(OpenableColumns.DISPLAY_NAME), z = c.getColumnIndex(OpenableColumns.SIZE);
                            if (n >= 0 && !c.isNull(n)) name = c.getString(n);
                            if (z >= 0 && !c.isNull(z)) size = c.getLong(z);
                        }
                    } finally { c.close(); }
                }
                if (size > FILE_MAX) { skipped += " " + name + " (over 25 MB)"; continue; }
                InputStream in = getContentResolver().openInputStream(u);
                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; long total = 0;
                try { while ((n = in.read(b)) > 0) { total += n; if (total > FILE_MAX) break; out.write(b, 0, n); } } finally { in.close(); }
                if (total > FILE_MAX) { skipped += " " + name + " (over 25 MB)"; continue; }
                String type = getContentResolver().getType(u);
                got.add(Json.o("name", name, "type", type == null ? "application/octet-stream" : type, "data", Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)));
            }
            return skipped;
    }

    // ---------------------------------------------------------------- this phone's tools, lent to her (DeviceTools)
    static final int PICK_FOR_HER = 42;
    volatile List<Object> pickedForHer; volatile CountDownLatch pickWait;
    void startLending() {
        if (api == null || lending != null || !prefs.getBoolean("lendDesktop", false)) return;
        final AtomicBoolean stop = new AtomicBoolean(false); lending = stop;
        final HostApi a = api; final DeviceTools.Hands h = new PhoneHands();
        new Thread(new Runnable() { public void run() { DeviceTools.lend(a, h, name(), stop, null); } }).start();
    }
    void stopLending() { if (lending != null) { lending.set(true); lending = null; } }

    /** What the phone does for her: on the screen's thread, waiting for the person where she asks. */
    final class PhoneHands implements DeviceTools.Hands {
        /** run on the screen's thread and wait for it (up to five minutes: the person may be asked) */
        <T> T onScreen(final java.util.concurrent.Callable<T> f) {
            final Object[] out = { null }; final CountDownLatch done = new CountDownLatch(1);
            ui(new Runnable() { public void run() { try { out[0] = f.call(); } catch (Exception e) { out[0] = null; } finally { done.countDown(); } } });
            try { done.await(5, TimeUnit.MINUTES); } catch (InterruptedException e) { return null; }
            @SuppressWarnings("unchecked") T t = (T) out[0]; return t;
        }
        public boolean ask(final String what) {
            final boolean[] yes = { false }; final CountDownLatch said = new CountDownLatch(1);
            ui(new Runnable() { public void run() {
                DialogInterface.OnClickListener l = new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int which) { yes[0] = which == DialogInterface.BUTTON_POSITIVE; said.countDown(); } };
                new AlertDialog.Builder(this_()).setTitle(name()).setMessage(name() + " asks to " + what + ".\n\nLet her?").setCancelable(false)
                    .setPositiveButton("Let her", l).setNegativeButton("No", l).show();
            } });
            try { if (!said.await(5, TimeUnit.MINUTES)) return false; } catch (InterruptedException e) { return false; }
            return yes[0];
        }
        public void notice(final String title, final String body) {
            ui(new Runnable() { public void run() { Toast.makeText(this_(), title + (body.length() > 0 ? ": " + body : ""), Toast.LENGTH_LONG).show(); } });
        }
        public boolean clipboardWrite(final String text) {
            Boolean ok = onScreen(new java.util.concurrent.Callable<Boolean>() { public Boolean call() {
                ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("from her", text)); return true;
            } });
            return Boolean.TRUE.equals(ok);
        }
        public String clipboardRead() {
            return onScreen(new java.util.concurrent.Callable<String>() { public String call() {
                ClipboardManager cm = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
                if (!cm.hasPrimaryClip()) return "";
                ClipData c = cm.getPrimaryClip(); if (c == null || c.getItemCount() == 0) return "";
                StringBuilder sb = new StringBuilder();
                for (int i = 0; i < c.getItemCount(); i++) { CharSequence t = c.getItemAt(i).coerceToText(this_()); if (t != null) sb.append(sb.length() > 0 ? "\n" : "").append(t); }
                return sb.toString();
            } });
        }
        public boolean open(final String url) {
            Boolean ok = onScreen(new java.util.concurrent.Callable<Boolean>() { public Boolean call() { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); return true; } });
            return Boolean.TRUE.equals(ok);
        }
        public List<Object> pickFiles(final String prompt) {
            final CountDownLatch w = new CountDownLatch(1); pickWait = w; pickedForHer = null;
            Boolean started = onScreen(new java.util.concurrent.Callable<Boolean>() { public Boolean call() {
                say(name() + " asks for files" + (prompt.length() > 0 ? ": " + prompt : "") + " (Back gives none)");
                Intent i = new Intent(Intent.ACTION_GET_CONTENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
                if (Build.VERSION.SDK_INT >= 18) i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                startActivityForResult(i, PICK_FOR_HER); return true;
            } });
            if (!Boolean.TRUE.equals(started)) return new ArrayList<Object>();
            try { if (!w.await(5, TimeUnit.MINUTES)) return new ArrayList<Object>(); } catch (InterruptedException e) { return new ArrayList<Object>(); }
            List<Object> got = pickedForHer; return got == null ? new ArrayList<Object>() : got;
        }
    }

    // ---------------------------------------------------------------- her vault
    void showVault(final String path) {
        screen = "vault"; vaultPath = path; page.removeAllViews(); nav();
        page.addView(text(path, 15, TEXT));
        final EditText q = box("search her notes: words, or a #tag", "", InputType.TYPE_CLASS_TEXT);
        LinearLayout r = row();
        r.addView(q, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        r.addView(button("Search", new View.OnClickListener() { public void onClick(View v) { search(q.getText().toString()); } }));
        page.addView(r);
        page.addView(button("New note here", new View.OnClickListener() { public void onClick(View v) { newNote(); } }));
        final LinearLayout list = column(); page.addView(list);
        bg(new Job() { void work() throws Exception {
            final List<Object> items = api.vaultList(path);
            ui(new Runnable() { public void run() {
                if (!"vault".equals(screen)) return;
                for (Object it : items) {
                    final boolean dir = Json.bool(it, "dir", false); final String p = Json.str(it, "path", "");
                    TextView t = card((dir ? "📁  " : "📝  ") + Json.str(it, "name", ""), CARD, false);
                    t.setTextIsSelectable(false);
                    t.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { if (dir) showVault(p); else showNote(p); } });
                    list.addView(t);
                }
            } });
        } });
    }

    void search(final String q) {
        bg(new Job() { void work() throws Exception {
            final List<Object> hits = api.vaultSearch(q);
            ui(new Runnable() { public void run() {
                screen = "vault"; page.removeAllViews(); nav();
                page.addView(text(hits.size() + " found for " + q, 15, TEXT));
                for (Object h : hits) {
                    final String p = Json.str(h, "path", "");
                    TextView t = card(Json.str(h, "link", p) + "\n" + Json.str(h, "snippet", ""), CARD, false);
                    t.setTextIsSelectable(false);
                    t.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { showNote(p); } });
                    page.addView(t);
                }
            } });
        } });
    }

    void newNote() {
        final EditText n = box("its name", "A new note.md", InputType.TYPE_CLASS_TEXT);
        page.addView(n, 3);
        page.addView(button("Make it", new View.OnClickListener() { public void onClick(View v) {
            String name = n.getText().toString().trim(); if (name.length() == 0) return;
            if (name.indexOf('.') < 0) name += ".md";
            final String p = ("/".equals(vaultPath) ? "" : vaultPath) + "/" + name;
            bg(new Job() { void work() throws Exception { api.vaultWrite(p, "", null); ui(new Runnable() { public void run() { showNote(p); } }); } });
        } }), 4);
    }

    void showNote(final String path) {
        screen = "vault"; vaultPath = parentOf(path);
        bg(new Job() { void work() throws Exception {
            final Map<String, Object> note = api.vaultRead(path);
            ui(new Runnable() { public void run() {
                page.removeAllViews(); nav();
                page.addView(text(path, 15, TEXT));
                final TextView view = text(Json.str(note, "text", ""), 15, TEXT); view.setTextIsSelectable(true);
                final EditText edit = box("", Json.str(note, "text", ""), InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTILINE);
                edit.setVisibility(View.GONE);
                final double[] mtime = { Json.num(note, "mtime", 0) };
                LinearLayout r = row();
                final Button save = button("Save", null);
                r.addView(button("Edit", new View.OnClickListener() { public void onClick(View v) { view.setVisibility(View.GONE); edit.setVisibility(View.VISIBLE); save.setVisibility(View.VISIBLE); } }));
                save.setVisibility(View.GONE);
                save.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
                    final String t = edit.getText().toString();
                    bg(new Job() { void work() throws Exception {
                        try { mtime[0] = api.vaultWrite(path, t, mtime[0]); say("Saved."); ui(new Runnable() { public void run() { view.setText(t); view.setVisibility(View.VISIBLE); edit.setVisibility(View.GONE); save.setVisibility(View.GONE); } }); }
                        catch (HostApi.HostException e) {
                            if (e.status == 409) say("Someone changed this note since it was opened, so nothing was written. Your text is still here: copy it, then open the note again.");
                            else throw e;
                        }
                    } });
                } });
                r.addView(save);
                page.addView(r); page.addView(view); page.addView(edit);
            } });
        } });
    }

    // ---------------------------------------------------------------- settings
    void showSettings() {
        screen = "settings"; page.removeAllViews(); nav();
        final LinearLayout hers = column(); page.addView(hers);
        page.addView(text("This phone", 17, TEXT));
        // her host's addresses: home first, then the tailnet; the one in use marked; one added by hand
        page.addView(text("Her host's addresses", 15, TEXT));
        page.addView(text("Home first, then the tailnet: when the one in use (●) stops answering, the next is used, and home again once it answers.", 13, MUTED));
        StringBuilder al = new StringBuilder();
        if (api != null) for (String a : api.addresses) al.append(al.length() > 0 ? "\n" : "").append(a.equals(api.base) ? "● " : "○ ").append(a);
        page.addView(text(al.toString(), 13, TEXT));
        final EditText addr = box("https://the-host.tailnet-name.ts.net", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        LinearLayout ar = row();
        ar.addView(addr, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        ar.addView(button("Add", new View.OnClickListener() { public void onClick(View v) {
            String url = HostApi.clean(addr.getText().toString());
            if (url == null) { say("An address is http:// or https:// and the host, with nothing after it."); return; }
            if (api == null) return;
            List<String> one = new ArrayList<String>(); one.add(url); api.addAddresses(one);
            saveAddresses(new ArrayList<String>(api.addresses)); say("Kept: tried when the others don't answer."); showSettings();
        } }));
        page.addView(ar);
        final Switch lend = new Switch(this_()); lend.setText("Lend her this phone's tools while this window is open (short notices and the clipboard; reading the clipboard, links and files only with your yes, each time)"); lend.setTextColor(TEXT);
        lend.setChecked(prefs.getBoolean("lendDesktop", false));
        lend.setOnCheckedChangeListener(new CompoundButton.OnCheckedChangeListener() { public void onCheckedChanged(CompoundButton b, boolean on) {
            prefs.edit().putBoolean("lendDesktop", on).apply();
            if (on) startLending(); else stopLending();
        } });
        page.addView(lend);
        page.addView(text("Paired as \"" + prefs.getString("device", "") + "\" with " + prefs.getString("host", "") + ". Its key is kept " + KeySeal.where(prefs) + ".", 14, MUTED));
        page.addView(button("Forget this phone (unpair)", new View.OnClickListener() { public void onClick(View v) {
            if (!"Sure?".equals(((Button) v).getText().toString())) { ((Button) v).setText("Sure?"); say("Tap again: its key stops working on her host, and it's forgotten here. Her chats stay on her host."); return; }
            bg(new Job() { void work() {
                try { api.unpair(); } catch (HostApi.HostException e) { /* gone already, or unreachable: forgotten here all the same */ }
                KeySeal.forget(prefs);
                ui(new Runnable() { public void run() { showPairing("Unpaired. Pair again with a new PIN from her host."); } });
            } });
        } }));
        bg(new Job() { void work() throws Exception {
            final Object st = api.status();
            ui(new Runnable() { public void run() {
                if (!"settings".equals(screen)) return;
                hers.addView(text("Her switches", 17, TEXT));
                final boolean may = Json.bool(Json.get(st, "you"), "mayChange", false);
                if (!may) hers.addView(text("From here her things are shown, but they can only be changed from the house's network or the tailnet.", 13, MUTED));
                Map<String, Object> sw = Json.obj(st, "switches");
                if (sw != null) for (Map.Entry<String, Object> e : sw.entrySet()) {
                    final String id = e.getKey();
                    Switch s = new Switch(this_()); s.setText(Json.str(e.getValue(), "name", id)); s.setTextColor(TEXT);
                    s.setChecked(Json.bool(e.getValue(), "wanted", false)); s.setEnabled(may);
                    s.setOnCheckedChangeListener(new CompoundButton.OnCheckedChangeListener() { public void onCheckedChanged(CompoundButton b, final boolean on) {
                        bg(new Job() { void work() throws Exception { api.setSwitch(id, on); } });
                    } });
                    hers.addView(s);
                    List<Object> why = Json.list(e.getValue(), "why");
                    hers.addView(text(Json.bool(e.getValue(), "on", false) ? "on" : why.isEmpty() ? "off" : String.valueOf(why.get(0)), 12, MUTED));
                }
                if (may) hers.addView(button("Turn back on what the host turned off", new View.OnClickListener() { public void onClick(View v) {
                    bg(new Job() { void work() throws Exception { api.resume(); ui(new Runnable() { public void run() { showSettings(); } }); } });
                } }));
                showModels(hers, st);
            } });
        } });
        final LinearLayout herOwn = column(); page.addView(herOwn, 1);
        bg(new Job() { void work() throws Exception {
            final Object hs = api.herSettings();
            ui(new Runnable() { public void run() { if ("settings".equals(screen)) showHerSettings(herOwn, hs); } });
        } });
    }

    /** Her models, job by job (they're changed in the Harbor, at the well of her voice), and trying her model again. */
    void showModels(LinearLayout into, Object st) {
        into.addView(text("Her models", 17, TEXT));
        Object model = Json.get(st, "model"), models = Json.get(st, "models");
        into.addView(text(Json.bool(model, "attached", false) ? "Her model answers." : "Her model isn't answering (" + Json.str(model, "kind", "gone") + ").", 13, MUTED));
        Map<String, Object> roles = Json.obj(models, "roles"), names = Json.obj(models, "roleNames"), provs = Json.obj(models, "providers");
        if (roles != null) for (Map.Entry<String, Object> e : roles.entrySet()) {
            String prov = Json.str(e.getValue(), "provider", ""), m = Json.str(e.getValue(), "model", "");
            String label = prov.length() == 0 ? "as her turns" : Json.str(provs != null ? provs.get(prov) : null, "label", prov) + " · " + (m.length() > 0 ? m : "its best model");
            Object nm = names != null ? names.get(e.getKey()) : null;
            into.addView(text((nm instanceof String ? (String) nm : e.getKey()) + ": " + label, 13, TEXT));
        }
        into.addView(text("They're changed in the Harbor, at the well of her voice.", 12, MUTED));
        into.addView(button("Try her model again", new View.OnClickListener() { public void onClick(View v) {
            say("Asking her model…");
            bg(new Job() { void work() throws Exception { say(api.checkModel() ? "Her model answered." : "Her model didn't answer."); } });
        } }));
    }

    static final String[][] HER_SWITCHES = {
        { "journalOn", "Her journal (a quiet chat is written into today's)" }, { "storyOn", "Her Storybook" },
        { "embedOn", "Search by meaning" }, { "compactAuto", "Making long chats fit" },
        { "knowledgeOn", "The knowledge graph" }, { "lispOn", "Jade Lisp" }, { "autonomyOn", "Her Queue and Plans" }, { "vaultLociOn", "Vault Loci" },
        { "routerOn", "Her model router (her decision model picks which of her models answers)" },
    };
    /** The settings of hers the host uses: each switch, and the tool router (off, auto, on). */
    void showHerSettings(LinearLayout into, Object hs) {
        into.addView(text("Her settings", 17, TEXT));
        final boolean may = Json.bool(hs, "mayChange", false);
        Object set = Json.get(hs, "settings");
        for (final String[] k : HER_SWITCHES) {
            Switch s = new Switch(this_()); s.setText(k[1]); s.setTextColor(TEXT);
            s.setChecked(Json.bool(set, k[0], false)); s.setEnabled(may);
            s.setOnCheckedChangeListener(new CompoundButton.OnCheckedChangeListener() { public void onCheckedChanged(CompoundButton b, final boolean on) {
                bg(new Job() { void work() throws Exception { api.setHerSetting(k[0], on); } });
            } });
            into.addView(s);
        }
        final String[] router = { Json.str(set, "toolRouter", "auto") };
        final Button rb = button("Her tool router: " + router[0], null); rb.setEnabled(may);
        rb.setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
            final String next = "off".equals(router[0]) ? "auto" : "auto".equals(router[0]) ? "on" : "off";
            bg(new Job() { void work() throws Exception { api.setHerSetting("toolRouter", next); router[0] = next; ui(new Runnable() { public void run() { rb.setText("Her tool router: " + next); } }); } });
        } });
        into.addView(rb);
    }
    MainActivity this_() { return this; }
}
