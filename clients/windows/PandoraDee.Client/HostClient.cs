// The home host, as a client sees it (host/API.md): pairing, her chats, a turn and its steps, her vault, and the live
// stream of what changes (with asking instead, when a stream can't be held open). One HostClient talks to one resident.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace PandoraDee.Client
{
    /// <summary>What the host said no with: its status and its plain words.</summary>
    public sealed class HostException : Exception
    {
        public int Status { get; }
        public HostException(int status, string message) : base(message) { Status = status; }
    }

    public sealed class ChatInfo
    {
        public string Id { get; set; }
        public string Title { get; set; }
        public double Updated { get; set; }
        public override string ToString() => Title;
    }

    public sealed class ToolCall { public string Name, Id; public object Arguments; }

    /// <summary>A file that came with a message: its name, where it was saved in her vault, and its kind (image, text, pdf, file).</summary>
    public sealed class Attachment
    {
        public string Name { get; set; }
        public string Path { get; set; }
        public string Kind { get; set; }
        public double Size { get; set; }
        public string Icon => Kind == "image" ? "\U0001F5BC" : Kind == "text" ? "\U0001F4DD" : Kind == "pdf" ? "\U0001F4D1" : "\U0001F4CE";
    }
    /// <summary>A file to send with a message.</summary>
    public sealed class Outgoing { public string Name, Type; public byte[] Data; }

    /// <summary>One message in a chat, in her Atelier's own shape.</summary>
    public sealed class ChatMessage
    {
        public string Role, Content, ToolName, For, Error, Via, Thinking, Model;
        /// <summary>What the person said, as they said it (Content also carries what was attached, for her).</summary>
        public string Display;
        public List<ToolCall> ToolCalls = new List<ToolCall>();
        public List<Attachment> Attachments = new List<Attachment>();
        public double T;
        /// <summary>A tool's result that was an error (_err).</summary>
        public bool ToolFailed;
        public static ChatMessage From(object m) => new ChatMessage
        {
            Role = J.Str(m, "role", ""), Content = J.Str(m, "content", ""), ToolName = J.Str(m, "tool_name"), For = J.Str(m, "_for"),
            Error = J.Str(m, "_error"), Via = J.Str(m, "via"), Thinking = J.Str(m, "thinking"), Model = J.Str(m, "model"), T = J.Num(m, "t"), ToolFailed = J.Bool(m, "_err"),
            Display = J.Str(m, "display"),
            Attachments = J.List(m, "attachments").Select(a => new Attachment { Name = J.Str(a, "name", "a file"), Path = J.Str(a, "path", ""), Kind = J.Str(a, "kind", "file"), Size = J.Num(a, "size") }).ToList(),
            ToolCalls = J.List(m, "tool_calls").Select(c => new ToolCall { Name = J.Str(J.Get(c, "function"), "name", "a tool"), Arguments = J.Get(J.Get(c, "function"), "arguments"), Id = J.Str(c, "_id") }).ToList(),
        };
    }

    public sealed class Chat { public string Id, Title; public List<ChatMessage> Messages = new List<ChatMessage>(); public double Rev; }

    /// <summary>A turn: running, done (Reply), stopped, or failed (Error, in plain words).</summary>
    public sealed class Turn
    {
        public string Id, Chat, State, Reply, Error; public int Steps;
        public bool Running => State == "running";
        public static Turn From(object o) => new Turn { Id = J.Str(o, "turn"), Chat = J.Str(o, "chat"), State = J.Str(o, "state", "failed"), Steps = (int)J.Num(o, "steps"), Reply = J.Str(o, "reply"), Error = J.Str(o, "error") };
    }

    /// <summary>Something of hers changed: kind (db, ls, xdc) and key (sessions, session:&lt;id&gt;, …); or a note she
    /// shows (kind show: Path, and Mode read, edit or split).</summary>
    public sealed class Change { public string Kind, Key, Path, Mode; public double Rev; public bool Deleted; }

    /// <summary>A folder or a file in her vault.</summary>
    public sealed class VaultItem
    {
        public string Name { get; set; }
        public string Path { get; set; }
        public bool Dir { get; set; }
        public double Size { get; set; }
        public double Mtime { get; set; }
        public string Icon => Dir ? "\U0001F4C1" : Name.EndsWith(".md", StringComparison.OrdinalIgnoreCase) ? "\U0001F4DD" : "\U0001F4C4";
        public override string ToString() => Name;
    }
    /// <summary>A note's text, and its time when read (to say whether someone changed it since).</summary>
    public sealed class VaultFile { public string Path, Text; public double Mtime, Size; }
    /// <summary>A note her search found, with the words around what matched.</summary>
    public sealed class VaultHit
    {
        public string Path { get; set; }
        public string Link { get; set; }
        public string Snippet { get; set; }
        public string Name => Link ?? Path;
    }

    /// <summary>One of her templates (a note in her templates folder, /Templates unless she set another).</summary>
    public sealed class VaultTemplate
    {
        public string Path { get; set; }
        public string Name { get; set; }
        public override string ToString() => Name;
    }
    /// <summary>Her templates: whether her live scripts are on (tplOn), her templates folder, and what's in it.</summary>
    public sealed class VaultTemplates { public bool On; public string Dir = "/Templates"; public List<VaultTemplate> Templates = new List<VaultTemplate>(); }
    /// <summary>A template rendered for a note: its text, and where the cursor goes (-1: nowhere in particular).</summary>
    public sealed class Rendered { public string Text = ""; public int Cursor = -1; }
    /// <summary>A note as Read view shows it: its scripts (```dataviewjs, ```jade-js, inline `$= expr`) replaced by what
    /// they gave, as Markdown. Off: her live scripts are switched off, so it's the note as it is.</summary>
    public sealed class VaultShown { public string Path, Markdown = ""; public int Scripts; public bool Off; public double Mtime; }
    /// <summary>What an import brought into her vault: how many leaves, where, from which apps, what stayed out and why,
    /// and the report note beside them.</summary>
    public sealed class ImportReport
    {
        public int Leaves, Trashed;
        public List<string> Skipped = new List<string>(), Into = new List<string>(), Apps = new List<string>();
        public string Report;
    }

    /// <summary>What a window does with her notes' scripts and templates, kept here so it's the same everywhere.</summary>
    public static class NoteScripts
    {
        static readonly System.Text.RegularExpressions.Regex Block = new System.Text.RegularExpressions.Regex(@"^\s*(`{3,}|~{3,})\s*(dataviewjs|jade-js|jadejs)\s*$", System.Text.RegularExpressions.RegexOptions.Multiline | System.Text.RegularExpressions.RegexOptions.IgnoreCase);
        static readonly System.Text.RegularExpressions.Regex Inline = new System.Text.RegularExpressions.Regex(@"`\$=\s*[^`]+`");
        static readonly System.Text.RegularExpressions.Regex Tags = new System.Text.RegularExpressions.Regex(@"<%[\s\S]*?%>");
        /// <summary>Whether a note has live scripts for the host to run when it's shown (```dataviewjs, ```jade-js, `$= …`).</summary>
        public static bool HasScripts(string text) => !string.IsNullOrEmpty(text) && (Block.IsMatch(text) || Inline.IsMatch(text));
        /// <summary>Whether a note's text has Templater tags (&lt;% … %&gt;) to run.</summary>
        public static bool HasTags(string text) => !string.IsNullOrEmpty(text) && Tags.IsMatch(text);
        /// <summary>A rendered template put into the editor's text, as her Atelier puts it: over everything (all), or over
        /// the selection; the caret goes where the template said (tp.file.cursor()), else after what went in.</summary>
        public static (string text, int caret) Insert(string editor, int selStart, int selLength, Rendered r, bool all)
        {
            editor = editor ?? ""; var t = r?.Text ?? "";
            int s0 = all ? 0 : Math.Max(0, Math.Min(selStart, editor.Length)), e0 = all ? editor.Length : Math.Max(s0, Math.Min(s0 + Math.Max(0, selLength), editor.Length));
            var text = editor.Substring(0, s0) + t + editor.Substring(e0);
            var caret = r != null && r.Cursor >= 0 && r.Cursor <= t.Length ? s0 + r.Cursor : s0 + t.Length;
            return (text, caret);
        }
    }

    /// <summary>One of her switches on the host: whether it's wanted on, whether it's on now, and why not.</summary>
    public sealed class Switch
    {
        public string Id { get; set; }
        public string Name { get; set; }
        public bool Wanted { get; set; }
        public bool On { get; set; }
        /// <summary>Why it isn't on, in the host's words ("off since the nap", "napping", "no model"), or "".</summary>
        public string Why { get; set; }
    }
    /// <summary>What a job of hers runs on: its name and its model, at which provider.</summary>
    public sealed class Job { public string Name { get; set; } public string Model { get; set; } }
    /// <summary>How she is on the host: her switches, her model, her jobs' models, and whether this device may change things.</summary>
    public sealed class HostStatus
    {
        public List<Switch> Switches = new List<Switch>();
        public List<Job> Jobs = new List<Job>();
        public bool Napping, ModelAttached, MayChange;
        public string ModelTrouble, Brain, Place;
        public bool AnyOffByHost => Switches.Any(x => !x.Wanted && x.Why.StartsWith("off since"));
    }

    /// <summary>A call of hers to one of this device's tools: its id, the tool, and what she asked.</summary>
    public sealed class DeviceCall { public string Id, Tool; public Dictionary<string, object> Args = new Dictionary<string, object>(); }
    /// <summary>What this device answers a call with: words, and pictures or files it brings.</summary>
    public sealed class DeviceAnswer
    {
        public bool Ok; public string Out = "";
        public List<(string data, string type)> Images = new List<(string, string)>();
        public List<Outgoing> Files = new List<Outgoing>();
    }

    public sealed class HostClient : IDisposable
    {
        readonly HttpClient http, longHttp;
        /// <summary>The address in use now: the first of Addresses that answers (it changes when one stops answering).</summary>
        public string BaseUrl { get; private set; }
        /// <summary>Every address this window knows for her host, in the order to try them: home first, then the tailnet,
        /// then named ones (learned from /host/hello once paired), and any the person added by hand. Talking with her
        /// works the same at home and away: when the one in use stops answering, the next that answers is used, and the
        /// first is tried again now and then, so home is used again once back home.</summary>
        public List<string> Addresses { get; } = new List<string>();
        /// <summary>The address in use changed (to save the list, and show which one): (address, kind: home, tailnet, …).</summary>
        public event Action<string> AddressChanged;
        /// <summary>The host's list changed (learned on hello): to keep it with the window's settings.</summary>
        public event Action<List<string>> AddressesLearned;
        readonly Dictionary<string, string> kinds = new Dictionary<string, string>();
        /// <summary>What kind of address the one in use is (home, tailnet, named, this machine), when the host said.</summary>
        public string Kind => kinds.TryGetValue(BaseUrl, out var k) ? k : null;
        DateTime nextHomeTry = DateTime.MinValue;
        /// <summary>How often a later address checks whether an earlier one (home) answers again (tests shorten it).</summary>
        public TimeSpan HomeEvery { get; set; } = TimeSpan.FromSeconds(60);
        readonly SemaphoreSlim moving = new SemaphoreSlim(1, 1);
        public string Resident { get; }
        public string Token { get; set; }
        /// <summary>This window's own id: its own changes don't come back to it on the stream.</summary>
        public string Page { get; } = Guid.NewGuid().ToString("N");

        static HostClient()
        {
#if NET48
            // old Windows: allow TLS 1.2 for a host behind Tailscale's own HTTPS
            try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; } catch { }
#endif
        }

        /// <param name="baseUrl">the host's address, like http://the-host:8741</param>
        /// <param name="resident">her id on the host (her address is /r/&lt;id&gt;/…); empty for the host's first resident</param>
        public HostClient(string baseUrl, string resident, string token = null, HttpMessageHandler handler = null)
        {
            BaseUrl = Clean(baseUrl) ?? throw new ArgumentException("The host's address is an http or https one, like http://the-host:8741.");
            Addresses.Add(BaseUrl);
            Resident = (resident ?? "").Trim();
            Token = token;
            http = handler != null ? new HttpClient(handler, false) : new HttpClient();
            http.Timeout = TimeSpan.FromSeconds(60);
            longHttp = handler != null ? new HttpClient(handler, false) : new HttpClient();
            longHttp.Timeout = Timeout.InfiniteTimeSpan;
        }

        /// <summary>An http or https address with nothing after it (no path, query or credentials), or null.</summary>
        public static string Clean(string url)
        {
            var b = (url ?? "").Trim().TrimEnd('/');
            if (!Uri.TryCreate(b, UriKind.Absolute, out var u) || (u.Scheme != "http" && u.Scheme != "https") || u.UserInfo.Length > 0 || u.Query.Length > 0 || u.Fragment.Length > 0) return null;
            return u.AbsolutePath.Length > 1 ? null : u.GetLeftPart(UriPartial.Authority);
        }
        /// <summary>More addresses for her host (kept from before, or added by hand): after those already known.</summary>
        public void AddAddresses(IEnumerable<string> urls)
        {
            lock (Addresses) foreach (var a in urls ?? Enumerable.Empty<string>()) { var c = Clean(a); if (c != null && !Addresses.Contains(c)) Addresses.Add(c); }
        }
        /// <summary>The host's own list (home, tailnet, named, in its order) first, then the rest this window knew.</summary>
        void Learn(object hello)
        {
            var listed = J.List(hello, "addresses").Select(x => (url: Clean(J.Str(x, "url")), kind: J.Str(x, "kind"))).Where(x => x.url != null).ToList();
            if (listed.Count == 0) return;
            List<string> now;
            lock (Addresses)
            {
                foreach (var x in listed) kinds[x.url] = x.kind;
                var merged = listed.Select(x => x.url).Concat(Addresses).Distinct().ToList();
                if (merged.SequenceEqual(Addresses)) return;
                Addresses.Clear(); Addresses.AddRange(merged); now = Addresses.ToList();
            }
            AddressesLearned?.Invoke(now);
        }
        /// <summary>Whether her host answers at an address (its hello, without this device's key: just whether it's her host).</summary>
        async Task<bool> Answers(string url, int ms, CancellationToken ct)
        {
            try
            {
                using (var cts = CancellationTokenSource.CreateLinkedTokenSource(ct))
                {
                    cts.CancelAfter(ms);
                    using (var r = new HttpRequestMessage(HttpMethod.Get, url + (Resident.Length > 0 ? "/r/" + Uri.EscapeDataString(Resident) : "") + "/host/hello"))
                    using (var res = await http.SendAsync(r, cts.Token).ConfigureAwait(false))
                        return res.IsSuccessStatusCode && J.Str(Json.Parse(await res.Content.ReadAsStringAsync().ConfigureAwait(false)), "app") == "pandora-dee-host";
                }
            }
            catch { return false; }
        }
        void Use(string url) { if (url == BaseUrl) return; BaseUrl = url; AddressChanged?.Invoke(url); }
        /// <summary>The address in use stopped answering: the first other one that answers, in order. → whether one did.</summary>
        public async Task<bool> MoveOn(CancellationToken ct = default)
        {
            var was = BaseUrl;
            await moving.WaitAsync(ct).ConfigureAwait(false);
            try
            {
                if (BaseUrl != was) return true; // another call moved on already
                List<string> all; lock (Addresses) all = Addresses.ToList();
                foreach (var a in all.Where(a => a != was))
                    if (await Answers(a, 4000, ct).ConfigureAwait(false)) { Use(a); nextHomeTry = DateTime.UtcNow + HomeEvery; return true; }
                return false;
            }
            finally { moving.Release(); }
        }
        /// <summary>Using a later address: now and then, whether an earlier one (home) answers again, to go back to it.</summary>
        async Task TryHome(CancellationToken ct)
        {
            List<string> all; lock (Addresses) all = Addresses.ToList();
            var i = all.IndexOf(BaseUrl);
            if (i <= 0 || DateTime.UtcNow < nextHomeTry) return;
            nextHomeTry = DateTime.UtcNow + HomeEvery;
            if (!await moving.WaitAsync(0).ConfigureAwait(false)) return;
            try { foreach (var a in all.Take(i)) if (await Answers(a, 1500, ct).ConfigureAwait(false)) { Use(a); return; } }
            finally { moving.Release(); }
        }

        string At(string path) => BaseUrl + (Resident.Length > 0 ? "/r/" + Uri.EscapeDataString(Resident) : "") + path;

        HttpRequestMessage Req(HttpMethod m, string path, object body = null)
        {
            var r = new HttpRequestMessage(m, At(path));
            if (!string.IsNullOrEmpty(Token)) r.Headers.TryAddWithoutValidation("Authorization", "Bearer " + Token);
            r.Headers.TryAddWithoutValidation("X-Page", Page);
            if (body != null) r.Content = new StringContent(Json.Write(body), Encoding.UTF8, "application/json");
            return r;
        }

        async Task<object> Send(HttpMethod m, string path, object body = null, HttpClient via = null, CancellationToken ct = default)
        {
            await TryHome(ct).ConfigureAwait(false);
            HttpResponseMessage res;
            try { res = await (via ?? http).SendAsync(Req(m, path, body), ct).ConfigureAwait(false); }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
            catch (Exception)
            {
                // the address in use stopped answering: the next of her host's addresses that does, and the same request there
                if (!await MoveOn(ct).ConfigureAwait(false)) throw new HostException(0, Addresses.Count > 1 ? "Her host didn't answer at any of its addresses." : "The host didn't answer at that address.");
                try { res = await (via ?? http).SendAsync(Req(m, path, body), ct).ConfigureAwait(false); }
                catch (OperationCanceledException) when (ct.IsCancellationRequested) { throw; }
                catch (Exception) { throw new HostException(0, "Her host didn't answer at any of its addresses."); }
            }
            using (res)
            {
                var text = await res.Content.ReadAsStringAsync().ConfigureAwait(false);
                object o = null; try { o = Json.Parse(text); } catch { o = null; }
                if (!res.IsSuccessStatusCode)
                {
                    var why = J.Str(o, "error");
                    throw new HostException((int)res.StatusCode, why ?? (res.StatusCode == HttpStatusCode.Unauthorized ? "This device isn't paired with her (or was released): pair it again." : $"The host said no ({(int)res.StatusCode})."));
                }
                return o;
            }
        }

        // ---- pairing ----
        /// <summary>Who she is, and whether this device is paired.</summary>
        public async Task<(string id, string name, bool paired, string brain)> Hello(CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/hello", ct: ct).ConfigureAwait(false);
            if (J.Str(o, "app") != "pandora-dee-host") throw new HostException(0, "That address answers, but it isn't a Pandora Dee home host.");
            if (J.Bool(o, "paired")) Learn(o);
            var r = J.Get(o, "resident");
            return (J.Str(r, "id"), J.Str(r, "name"), J.Bool(o, "paired"), J.Str(o, "brain"));
        }
        /// <summary>Pair this device with the six-digit PIN the host shows. Keeps the key it gets (Token) and returns it.</summary>
        public async Task<string> Pair(string pin, string deviceName, CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Post, "/host/pair", J.O("pin", (pin ?? "").Trim(), "name", deviceName), ct: ct).ConfigureAwait(false);
            Token = J.Str(o, "token") ?? throw new HostException(0, "The host paired nothing.");
            return Token;
        }
        /// <summary>This device unpairs itself: its key stops working, and Token is forgotten.</summary>
        public async Task Unpair(CancellationToken ct = default) { await Send(HttpMethod.Delete, "/host/pair", ct: ct).ConfigureAwait(false); Token = null; }
        public async Task<List<(string id, string name, bool you)>> Residents(CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/residents", ct: ct).ConfigureAwait(false);
            return (o as List<object> ?? new List<object>()).Select(x => (J.Str(x, "id"), J.Str(x, "name"), J.Bool(x, "you"))).ToList();
        }

        // ---- her chats ----
        public async Task<List<ChatInfo>> Chats(CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/state/db/sessions", ct: ct).ConfigureAwait(false);
            return J.List(o, "value").Select(x => new ChatInfo { Id = J.Str(x, "id"), Title = J.Str(x, "title", "A chat"), Updated = J.Num(x, "updated") }).Where(x => x.Id != null).ToList();
        }
        public async Task<Chat> Chat(string id, CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/state/db/session:" + Uri.EscapeDataString(id), ct: ct).ConfigureAwait(false);
            var v = J.Get(o, "value");
            if (v == null) return null;
            return new Chat { Id = J.Str(v, "id", id), Title = J.Str(v, "title", "A chat"), Messages = J.List(v, "messages").Select(ChatMessage.From).ToList(), Rev = J.Num(o, "rev") };
        }

        // ---- a turn ----
        /// <summary>Say something to her, in a chat (or a new one when chat is null).</summary>
        public async Task<Turn> Say(string text, string chat = null, CancellationToken ct = default)
            => Turn.From(await Send(HttpMethod.Post, "/host/chat", J.O("text", text, "chat", chat), ct: ct).ConfigureAwait(false));
        /// <summary>Say something to her with files attached (10 at most, 25 MB each): they're saved in her vault, text files
        /// are put in the message, and pictures are shown to her model.</summary>
        public async Task<Turn> Say(string text, string chat, IList<Outgoing> files, CancellationToken ct = default)
        {
            if (files == null || files.Count == 0) return await Say(text, chat, ct).ConfigureAwait(false);
            var list = files.Select(f => (object)J.O("name", f.Name, "type", f.Type ?? "", "data", Convert.ToBase64String(f.Data ?? new byte[0]))).ToList();
            return Turn.From(await Send(HttpMethod.Post, "/host/chat", J.O("text", text ?? "", "chat", chat, "files", list), via: longHttp, ct: ct).ConfigureAwait(false));
        }
        /// <summary>The turn as it stands; with waitMs, once it has more than seenSteps steps, or ends (up to 30 s).</summary>
        public async Task<Turn> TurnNow(string turn, int waitMs = 0, int seenSteps = 0, CancellationToken ct = default)
            => Turn.From(await Send(HttpMethod.Get, $"/host/chat/turn/{Uri.EscapeDataString(turn)}?wait={waitMs}&steps={seenSteps}", via: longHttp, ct: ct).ConfigureAwait(false));
        public async Task<Turn> Stop(string turn, CancellationToken ct = default)
            => Turn.From(await Send(HttpMethod.Post, $"/host/chat/turn/{Uri.EscapeDataString(turn)}/stop", J.O(), ct: ct).ConfigureAwait(false));

        // ---- a chat itself ----
        static string C(string chat) => "/host/chat/" + Uri.EscapeDataString(chat ?? "");
        /// <summary>Change one of the person's messages (at: its place in the chat) and go on from there: what came after it
        /// is gone from this chat, and she answers again.</summary>
        public async Task<Turn> Edit(string chat, int at, string text, CancellationToken ct = default)
            => Turn.From(await Send(HttpMethod.Post, C(chat) + "/edit", J.O("at", at, "text", text), ct: ct).ConfigureAwait(false));
        /// <summary>Ask her again: her answer to the last message is said anew.</summary>
        public async Task<Turn> Retry(string chat, CancellationToken ct = default)
            => Turn.From(await Send(HttpMethod.Post, C(chat) + "/retry", J.O(), ct: ct).ConfigureAwait(false));
        /// <summary>A new chat with this one's first messages (upto of them), to go on another way. Returns its id.</summary>
        public async Task<string> Branch(string chat, int upto, CancellationToken ct = default)
            => J.Str(await Send(HttpMethod.Post, C(chat) + "/branch", J.O("upto", upto), ct: ct).ConfigureAwait(false), "chat");
        public async Task Rename(string chat, string title, CancellationToken ct = default)
            => await Send(HttpMethod.Put, C(chat), J.O("title", title), ct: ct).ConfigureAwait(false);
        /// <summary>The chat, gone from every device.</summary>
        public async Task Delete(string chat, CancellationToken ct = default)
            => await Send(HttpMethod.Delete, C(chat), ct: ct).ConfigureAwait(false);

        // ---- her settings (host/API.md, "Her settings"): read from anywhere, changed from home or the tailnet ----
        public async Task<HostStatus> Status(CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/status", ct: ct).ConfigureAwait(false);
            var st = new HostStatus { Napping = J.Bool(o, "napping"), ModelAttached = J.Bool(J.Get(o, "model"), "attached", true), ModelTrouble = J.Str(J.Get(o, "model"), "kind"), Brain = J.Str(o, "brain"), MayChange = J.Bool(J.Get(o, "you"), "mayChange"), Place = J.Str(J.Get(o, "you"), "place") };
            if (J.Get(o, "switches") is IDictionary<string, object> sw)
                foreach (var kv in sw)
                    st.Switches.Add(new Switch { Id = kv.Key, Name = J.Str(kv.Value, "name", kv.Key), Wanted = J.Bool(kv.Value, "wanted"), On = J.Bool(kv.Value, "on"), Why = string.Join(", ", J.List(kv.Value, "why").OfType<string>()) });
            var models = J.Get(o, "models"); var names = J.Get(models, "roleNames") as IDictionary<string, object>;
            if (J.Get(models, "roles") is IDictionary<string, object> roles)
                foreach (var kv in roles)
                {
                    var prov = J.Str(kv.Value, "provider"); var label = J.Str(J.Get(J.Get(models, "providers"), prov ?? ""), "label", prov);
                    var model = J.Str(kv.Value, "model");
                    st.Jobs.Add(new Job { Name = names != null && names.TryGetValue(kv.Key, out var n) && n is string ns ? ns : kv.Key, Model = string.IsNullOrEmpty(model) ? "(the chat model)" : $"{model} · {label}" });
                }
            return st;
        }
        /// <summary>Turn one of her switches on or off (from home or the tailnet).</summary>
        public async Task SetSwitch(string id, bool on, CancellationToken ct = default)
            => await Send(new HttpMethod("PATCH"), "/host/settings", J.O("switches", J.O(id, on)), ct: ct).ConfigureAwait(false);
        /// <summary>Turn back on every switch the host turned off (after a nap, or a model outage).</summary>
        public async Task Resume(CancellationToken ct = default) => await Send(HttpMethod.Post, "/host/switches/resume", J.O(), ct: ct).ConfigureAwait(false);
        /// <summary>Try her model again: true when it answered.</summary>
        public async Task<bool> CheckModel(CancellationToken ct = default) => J.Bool(await Send(HttpMethod.Post, "/host/model/check", J.O(), via: longHttp, ct: ct).ConfigureAwait(false), "ok");
        /// <summary>Her Atelier's settings that the host uses (journalOn, storyOn, toolRouter, embedOn, embedModel, embedHost,
        /// compactAuto, compactPct, engine), and whether this device may change them.</summary>
        public async Task<(Dictionary<string, object> settings, bool mayChange)> HerSettings(CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/her/settings", ct: ct).ConfigureAwait(false);
            return (J.Obj(o, "settings") ?? new Dictionary<string, object>(), J.Bool(o, "mayChange"));
        }
        /// <summary>Change some of them; each is checked by the host, the rest are left as they are.</summary>
        public async Task<Dictionary<string, object>> SetHerSettings(Dictionary<string, object> patch, CancellationToken ct = default)
            => J.Obj(await Send(new HttpMethod("PATCH"), "/host/her/settings", patch, ct: ct).ConfigureAwait(false), "settings") ?? new Dictionary<string, object>();

        // ---- this device's own tools, for her loop (host/API.md, "A device's own tools") ----
        /// <summary>Say which tools this device has (their definitions). Returns the names the host took.</summary>
        public async Task<List<string>> OfferTools(IList<object> tools, CancellationToken ct = default)
            => J.List(await Send(HttpMethod.Put, "/host/devices/offer", J.O("tools", tools), ct: ct).ConfigureAwait(false), "tools").OfType<string>().ToList();
        /// <summary>Her next call to this device, waiting up to waitMs for one; null when none came. Throws when the host
        /// wants the tools offered again first (it forgot this window).</summary>
        public async Task<DeviceCall> NextCall(int waitMs = 25000, CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, $"/host/devices/next?wait={waitMs}", via: longHttp, ct: ct).ConfigureAwait(false);
            if (J.Bool(o, "offer")) throw new HostException(409, "offer again");
            var id = J.Str(o, "id"); if (id == null) return null;
            return new DeviceCall { Id = id, Tool = J.Str(o, "tool", ""), Args = J.Obj(o, "args") ?? new Dictionary<string, object>() };
        }
        /// <summary>Answer one of her calls.</summary>
        public async Task Answer(string id, DeviceAnswer a, CancellationToken ct = default)
        {
            var body = J.O("id", id, "ok", a.Ok, "out", a.Out ?? "");
            if (a.Images.Count > 0) { body["images"] = a.Images.Select(x => (object)x.data).ToList(); body["imageTypes"] = a.Images.Select(x => (object)x.type).ToList(); }
            if (a.Files.Count > 0) body["files"] = a.Files.Select(f => (object)J.O("name", f.Name, "type", f.Type ?? "", "data", Convert.ToBase64String(f.Data ?? new byte[0]))).ToList();
            await Send(HttpMethod.Post, "/host/devices/result", body, via: longHttp, ct: ct).ConfigureAwait(false);
        }
        /// <summary>This window's tools go away (it closes, or the person stops lending them).</summary>
        public async Task ByeTools(CancellationToken ct = default) => await Send(HttpMethod.Post, "/host/devices/bye", J.O(), ct: ct).ConfigureAwait(false);

        // ---- her vault ----
        static string Q(string path) => Uri.EscapeDataString(path ?? "/");
        /// <summary>A folder of her vault: its folders first, then its files (her keys are never listed).</summary>
        public async Task<List<VaultItem>> VaultList(string path = "/", CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/vault/list?path=" + Q(path), ct: ct).ConfigureAwait(false);
            return J.List(o, "items").Select(x => new VaultItem { Name = J.Str(x, "name", ""), Path = J.Str(x, "path", ""), Dir = J.Bool(x, "dir"), Size = J.Num(x, "size"), Mtime = J.Num(x, "mtime") }).ToList();
        }
        /// <summary>A note (a text file up to 2 MB).</summary>
        public async Task<VaultFile> VaultRead(string path, CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/vault/file?path=" + Q(path), ct: ct).ConfigureAwait(false);
            return new VaultFile { Path = J.Str(o, "path", path), Text = J.Str(o, "text", ""), Mtime = J.Num(o, "mtime"), Size = J.Num(o, "size") };
        }
        /// <summary>Save a note. mtime: its time when it was read (null for a new one). If someone changed it since, the host
        /// says so (HostException 409) and nothing is written. Returns its new time.</summary>
        public async Task<double> VaultWrite(string path, string text, double? mtime, CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Put, "/host/vault/file", mtime.HasValue ? J.O("path", path, "text", text ?? "", "mtime", mtime.Value) : J.O("path", path, "text", text ?? ""), ct: ct).ConfigureAwait(false);
            return J.Num(o, "mtime");
        }
        /// <summary>Her notes, searched the way her notes_search ranks them (words, or a #tag).</summary>
        public async Task<List<VaultHit>> VaultSearch(string words, int limit = 20, CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, $"/host/vault/search?q={Uri.EscapeDataString(words ?? "")}&limit={limit}", ct: ct).ConfigureAwait(false);
            return J.List(o, "results").Select(x => new VaultHit { Path = J.Str(x, "path", ""), Link = J.Str(x, "link"), Snippet = J.Str(x, "snippet", "") }).ToList();
        }

        // ---- her templates and live note scripts (host/templates.cjs), and notes from other apps (host/notes_import.cjs) ----
        /// <summary>Her templates folder and its templates.</summary>
        public async Task<VaultTemplates> VaultTemplates(CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/vault/templates", ct: ct).ConfigureAwait(false);
            return new VaultTemplates { On = J.Bool(o, "on", true), Dir = J.Str(o, "dir", "/Templates"), Templates = J.List(o, "templates").Select(x => new VaultTemplate { Path = J.Str(x, "path", ""), Name = J.Str(x, "name", "") }).ToList() };
        }
        /// <summary>A template of hers rendered for the note at path (nothing is written: the editor takes the text).</summary>
        public async Task<Rendered> RenderTemplate(string path, string template, CancellationToken ct = default)
            => ToRendered(await Send(HttpMethod.Post, "/host/vault/template", J.O("path", path, "template", template), via: longHttp, ct: ct).ConfigureAwait(false));
        /// <summary>The &lt;% %&gt; tags already in a note's text, run for the note at path.</summary>
        public async Task<Rendered> RunTemplateTags(string path, string text, CancellationToken ct = default)
            => ToRendered(await Send(HttpMethod.Post, "/host/vault/template", J.O("path", path, "text", text ?? ""), via: longHttp, ct: ct).ConfigureAwait(false));
        static Rendered ToRendered(object o) => new Rendered { Text = J.Str(o, "text", ""), Cursor = (int)J.Num(o, "cursor", -1) };
        /// <summary>Put her Atelier's example template in her templates folder (when it isn't there): its path.</summary>
        public async Task<string> ExampleTemplate(CancellationToken ct = default)
            => J.Str(await Send(HttpMethod.Post, "/host/vault/template", J.O("example", true), ct: ct).ConfigureAwait(false), "path", "");
        /// <summary>A note as Read view shows it, its live scripts run on the host.</summary>
        public async Task<VaultShown> VaultShown(string path, CancellationToken ct = default)
        {
            var o = await Send(HttpMethod.Get, "/host/vault/shown?path=" + Q(path), via: longHttp, ct: ct).ConfigureAwait(false);
            return new VaultShown { Path = J.Str(o, "path", path), Markdown = J.Str(o, "markdown", ""), Scripts = (int)J.Num(o, "scripts"), Off = J.Bool(o, "off"), Mtime = J.Num(o, "mtime") };
        }
        /// <summary>Notes from other apps (Google Keep's Takeout, Samsung Notes' Word or text files, Apple Notes' iCloud copy,
        /// .md, .txt, .html, .docx, or a .zip of them) into her vault, under /Imported, beside a short report. 32 MB in all.</summary>
        public async Task<ImportReport> ImportNotes(IList<Outgoing> files, CancellationToken ct = default)
        {
            var list = (files ?? new List<Outgoing>()).Select(f => (object)J.O("name", f.Name, "data", Convert.ToBase64String(f.Data ?? new byte[0]))).ToList();
            var o = await Send(HttpMethod.Post, "/host/vault/import", J.O("files", list), via: longHttp, ct: ct).ConfigureAwait(false);
            List<string> Strs(string k) => J.List(o, k).OfType<string>().ToList();
            return new ImportReport { Leaves = (int)J.Num(o, "leaves"), Trashed = (int)J.Num(o, "trashed"), Skipped = Strs("skipped"), Into = Strs("into"), Apps = Strs("apps"), Report = J.Str(o, "report") };
        }

        // ---- bringing her things in (a backup): a look first, then the person's yes ----
        /// <summary>What a backup would bring in, without changing anything: { id, kind, files, chats, … }. A backup with a
        /// passphrase needs it (HostException 422 says so).</summary>
        public async Task<Dictionary<string, object>> PreviewImport(byte[] backup, string name, string pass = null, CancellationToken ct = default)
        {
            var r = new HttpRequestMessage(HttpMethod.Post, At("/host/import"));
            if (!string.IsNullOrEmpty(Token)) r.Headers.TryAddWithoutValidation("Authorization", "Bearer " + Token);
            r.Headers.TryAddWithoutValidation("X-Page", Page);
            r.Headers.TryAddWithoutValidation("X-Backup-Name", Uri.EscapeDataString(name ?? "backup"));
            if (!string.IsNullOrEmpty(pass)) r.Headers.TryAddWithoutValidation("X-Backup-Pass", pass);
            r.Content = new ByteArrayContent(backup ?? new byte[0]);
            HttpResponseMessage res;
            try { res = await longHttp.SendAsync(r, ct).ConfigureAwait(false); }
            catch (Exception) { throw new HostException(0, "The host didn't answer at that address."); }
            using (res)
            {
                object o = null; try { o = Json.Parse(await res.Content.ReadAsStringAsync().ConfigureAwait(false)); } catch { }
                if (!res.IsSuccessStatusCode) throw new HostException((int)res.StatusCode, J.Str(o, "error") ?? $"The host said no ({(int)res.StatusCode}).");
                return o as Dictionary<string, object> ?? new Dictionary<string, object>();
            }
        }
        /// <summary>Bring a previewed backup in (the person said yes). It can be undone from the Harbor's sea chest.</summary>
        public async Task<Dictionary<string, object>> ApplyImport(string id, CancellationToken ct = default)
            => await Send(HttpMethod.Post, $"/host/import/{Uri.EscapeDataString(id)}/apply", J.O("confirm", true), via: longHttp, ct: ct).ConfigureAwait(false) as Dictionary<string, object> ?? new Dictionary<string, object>();

        // ---- the live stream ----
        /// <summary>
        /// Watch what changes, until cancelled: the stream of JSON lines, opened again whenever it drops. onState says
        /// whether it's live (true) or reconnecting (false); after a drop, onChange gets a ("db", "sessions") nudge so the
        /// caller fetches again what it shows, in case something was missed.
        /// </summary>
        public async Task Watch(Action<Change> onChange, Action<bool> onState = null, CancellationToken ct = default)
        {
            var wait = 1000;
            while (!ct.IsCancellationRequested)
            {
                // on a later address (the tailnet, say), now and then whether home answers again: then this stream ends, and
                // the next one opens there
                using (var conn = CancellationTokenSource.CreateLinkedTokenSource(ct))
                try
                {
                    _ = BackHome(conn);
                    using (var res = await longHttp.SendAsync(Req(HttpMethod.Get, "/host/state/stream"), HttpCompletionOption.ResponseHeadersRead, conn.Token).ConfigureAwait(false))
                    using (conn.Token.Register(() => { try { res.Dispose(); } catch { } }))
                    {
                        if (res.StatusCode == HttpStatusCode.Unauthorized) throw new HostException(401, "This device isn't paired with her (or was released): pair it again.");
                        if (!res.IsSuccessStatusCode) throw new IOException("no stream");
                        using (var s = await res.Content.ReadAsStreamAsync().ConfigureAwait(false))
                        using (var rd = new StreamReader(s, Encoding.UTF8))
                        {
                            onState?.Invoke(true); wait = 1000;
                            string line;
                            while ((line = await rd.ReadLineAsync().ConfigureAwait(false)) != null)
                            {
                                if (ct.IsCancellationRequested) return;
                                if (line.Length < 3) continue; // {} heartbeats
                                object o; try { o = Json.Parse(line); } catch { continue; }
                                var kind = J.Str(o, "kind"); if (kind == null) continue;
                                onChange(new Change { Kind = kind, Key = J.Str(o, "key"), Path = J.Str(o, "path"), Mode = J.Str(o, "mode"), Rev = J.Num(o, "rev"), Deleted = J.Bool(o, "deleted") });
                            }
                        }
                    }
                }
                catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
                catch (HostException e) when (e.Status == 401) { onState?.Invoke(false); throw; }
                catch (Exception)
                {
                    // dropped: open it again below, at the next of her host's addresses if this one has stopped answering
                    if (!ct.IsCancellationRequested && !await Answers(BaseUrl, 3000, ct).ConfigureAwait(false) && await MoveOn(ct).ConfigureAwait(false)) wait = 250;
                }
                if (ct.IsCancellationRequested) return;
                onState?.Invoke(false);
                try { await Task.Delay(wait, ct).ConfigureAwait(false); } catch (OperationCanceledException) { return; }
                wait = Math.Min(wait * 2, 30000);
                onChange(new Change { Kind = "db", Key = "sessions" });
            }
        }

        /// <summary>While a stream is open on a later address: every minute, whether an earlier one (home) answers again;
        /// when one does, it's used, and the stream ends (to open again there).</summary>
        async Task BackHome(CancellationTokenSource conn)
        {
            try
            {
                while (!conn.IsCancellationRequested)
                {
                    await Task.Delay(HomeEvery, conn.Token).ConfigureAwait(false);
                    List<string> all; lock (Addresses) all = Addresses.ToList();
                    var i = all.IndexOf(BaseUrl); if (i <= 0) continue;
                    foreach (var a in all.Take(i))
                        if (await Answers(a, 1500, conn.Token).ConfigureAwait(false)) { Use(a); conn.Cancel(); return; }
                }
            }
            catch { /* the stream ended first */ }
        }

        public void Dispose() { http.Dispose(); longHttp.Dispose(); }
    }
}
