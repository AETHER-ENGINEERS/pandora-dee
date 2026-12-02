// The Windows client's side of host/API.md, against a stand-in host (an HttpMessageHandler: no network needed), on
// .NET Framework 4.8 and .NET 10 alike.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using PandoraDee.Client;
using Xunit;

public sealed class StandIn : HttpMessageHandler
{
    public readonly List<(string method, string path, string auth, string page, string body)> Seen = new List<(string, string, string, string, string)>();
    public Func<HttpRequestMessage, string, HttpResponseMessage> Answer;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        var body = req.Content == null ? null : await req.Content.ReadAsStringAsync();
        Seen.Add((req.Method.Method, req.RequestUri.PathAndQuery, req.Headers.Authorization?.ToString(), req.Headers.TryGetValues("X-Page", out var p) ? p.First() : null, body));
        return Answer(req, body);
    }
    public static HttpResponseMessage Json(int status, string json) => new HttpResponseMessage((HttpStatusCode)status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
}

public class JsonTests
{
    [Fact]
    public void Reads_and_writes_what_the_host_sends()
    {
        var o = Json.Parse("{\"a\":[1,2.5,-3e2,true,false,null],\"s\":\"line\\nquote\\\" \\u00e9 ✓\",\"o\":{\"k\":{}}}");
        Assert.Equal(new object[] { 1.0, 2.5, -300.0, true, false, null }, J.List(o, "a").ToArray());
        Assert.Equal("line\nquote\" é ✓", J.Str(o, "s"));
        Assert.NotNull(J.Obj(J.Obj(o, "o"), "k"));
        var back = Json.Parse(Json.Write(o));
        Assert.Equal(J.Str(o, "s"), J.Str(back, "s"));
        Assert.Equal("{\"t\":\"a\\u0001b\",\"n\":3}", Json.Write(J.O("t", "a\u0001b", "n", 3, "none", null)));
        Assert.Throws<FormatException>(() => Json.Parse("{\"a\":1} extra"));
    }
}

public class HostClientTests
{
    [Fact]
    public async Task Pairs_and_then_carries_its_key_and_its_page()
    {
        var h = new StandIn
        {
            Answer = (r, b) => r.RequestUri.AbsolutePath switch
            {
                "/host/pair" => StandIn.Json(200, "{\"token\":\"made-up-key\",\"id\":\"d1\",\"name\":\"Windows (test)\"}"),
                "/host/hello" => StandIn.Json(200, "{\"ok\":true,\"app\":\"pandora-dee-host\",\"resident\":{\"id\":\"fae\",\"name\":\"Fae (test)\"},\"paired\":true,\"brain\":\"host\"}"),
                _ => StandIn.Json(404, "{}"),
            },
        };
        using (var c = new HostClient("http://host.test:8741/", "", null, h))
        {
            Assert.Equal("made-up-key", await c.Pair(" 123456 ", "Windows (test)"));
            Assert.Contains("\"pin\":\"123456\"", h.Seen[0].body);
            var hello = await c.Hello();
            Assert.Equal(("fae", "Fae (test)", true, "host"), hello);
            Assert.Equal("Bearer made-up-key", h.Seen[1].auth);
            Assert.Equal(c.Page, h.Seen[1].page);
        }
    }

    [Fact]
    public async Task Another_resident_is_reached_at_her_own_address()
    {
        var h = new StandIn { Answer = (r, b) => StandIn.Json(200, "{\"value\":[{\"id\":\"c1\",\"title\":\"Tea\",\"updated\":5}],\"rev\":1}") };
        using (var c = new HostClient("http://host.test:8741", "noe", "k", h))
        {
            var chats = await c.Chats();
            Assert.Equal("/r/noe/host/state/db/sessions", h.Seen[0].path);
            Assert.Equal("Tea", chats.Single().Title);
        }
    }

    [Fact]
    public async Task A_chat_reads_in_her_Ateliers_own_shape()
    {
        var chat = "{\"value\":{\"id\":\"c1\",\"title\":\"Inbox\",\"messages\":[" +
                   "{\"role\":\"user\",\"content\":\"What's in my inbox?\",\"via\":\"Windows (test)\"}," +
                   "{\"role\":\"assistant\",\"content\":\"Let me look.\",\"tool_calls\":[{\"function\":{\"name\":\"read\",\"arguments\":{\"path\":\"/Inbox.md\"}},\"_id\":\"x1\"}]}," +
                   "{\"role\":\"tool\",\"tool_name\":\"read\",\"content\":\"- ferns\",\"_for\":\"x1\",\"_err\":true}," +
                   "{\"role\":\"assistant\",\"content\":\"\",\"_error\":\"Stopped.\"}]},\"rev\":4}";
        var h = new StandIn { Answer = (r, b) => StandIn.Json(200, chat) };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var x = await c.Chat("c1");
            Assert.Equal("/host/state/db/session:c1", h.Seen[0].path);
            Assert.Equal(4, x.Messages.Count);
            Assert.Equal("Windows (test)", x.Messages[0].Via);
            Assert.Equal("read", x.Messages[1].ToolCalls[0].Name);
            Assert.Equal("/Inbox.md", J.Str(x.Messages[1].ToolCalls[0].Arguments, "path"));
            Assert.True(x.Messages[2].ToolFailed);
            Assert.Equal("x1", x.Messages[2].For);
            Assert.Equal("Stopped.", x.Messages[3].Error);
        }
    }

    [Fact]
    public async Task A_turn_is_said_followed_and_stopped()
    {
        var h = new StandIn
        {
            Answer = (r, b) => r.Method == HttpMethod.Post && r.RequestUri.AbsolutePath == "/host/chat"
                ? StandIn.Json(202, "{\"turn\":\"t1\",\"chat\":\"c9\",\"state\":\"running\",\"steps\":0}")
                : r.RequestUri.AbsolutePath.EndsWith("/stop") ? StandIn.Json(200, "{\"turn\":\"t1\",\"chat\":\"c9\",\"state\":\"running\",\"steps\":2}")
                : StandIn.Json(200, "{\"turn\":\"t1\",\"chat\":\"c9\",\"state\":\"done\",\"steps\":3,\"reply\":\"Hello.\"}"),
        };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var t = await c.Say("hi");
            Assert.True(t.Running); Assert.Equal("c9", t.Chat);
            Assert.DoesNotContain("chat", h.Seen[0].body.Replace("\"text\"", "")); // a new chat: none named
            var done = await c.TurnNow("t1", 25000, 2);
            Assert.Equal("/host/chat/turn/t1?wait=25000&steps=2", h.Seen[1].path);
            Assert.Equal("Hello.", done.Reply); Assert.False(done.Running);
            await c.Stop("t1");
            Assert.Equal(("POST", "/host/chat/turn/t1/stop"), (h.Seen[2].method, h.Seen[2].path));
        }
    }

    [Fact]
    public async Task The_hosts_plain_words_come_through_and_strangers_are_known()
    {
        var h = new StandIn { Answer = (r, b) => r.RequestUri.AbsolutePath == "/host/hello" ? StandIn.Json(200, "{\"hello\":\"I am a toaster\"}") : StandIn.Json(409, "{\"error\":\"Her loop runs in her Atelier right now.\"}") };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var e = await Assert.ThrowsAsync<HostException>(() => c.Say("hi"));
            Assert.Equal(409, e.Status); Assert.Equal("Her loop runs in her Atelier right now.", e.Message);
            var s = await Assert.ThrowsAsync<HostException>(() => c.Hello());
            Assert.Contains("isn't a Pandora Dee home host", s.Message);
        }
        Assert.Throws<ArgumentException>(() => new HostClient("file:///C:/x", ""));
    }

    [Fact]
    public async Task The_live_stream_is_read_and_opened_again_when_it_drops()
    {
        var opened = 0;
        var h = new StandIn
        {
            Answer = (r, b) =>
            {
                opened++;
                var lines = opened == 1 ? "{\"hello\":true}\n{}\n{\"kind\":\"db\",\"key\":\"session:c1\",\"rev\":7}\n" : "{\"hello\":true}\n{\"kind\":\"ls\",\"key\":\"settings\",\"rev\":2}\n";
                return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new MemoryStream(Encoding.UTF8.GetBytes(lines))) };
            },
        };
        var got = new List<string>(); var states = new List<bool>();
        using (var cts = new CancellationTokenSource())
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var w = c.Watch(ch => { lock (got) { got.Add($"{ch.Kind}:{ch.Key}"); if (got.Count >= 3) cts.Cancel(); } }, on => { lock (states) states.Add(on); }, cts.Token);
            await Task.WhenAny(w, Task.Delay(10000));
            Assert.True(w.IsCompleted);
        }
        Assert.Equal(new[] { "db:session:c1", "db:sessions", "ls:settings" }, got.Take(3).ToArray()); // after a drop, a nudge to fetch again
        Assert.Equal(new[] { true, false, true }, states.Take(3).ToArray());
        Assert.Equal("/host/state/stream", h.Seen[0].path);
    }

    [Fact]
    public async Task Her_vault_is_listed_read_saved_and_searched()
    {
        var h = new StandIn
        {
            Answer = (r, b) => r.RequestUri.AbsolutePath switch
            {
                "/host/vault/list" => StandIn.Json(200, "{\"path\":\"/Garden\",\"items\":[{\"name\":\"Seeds\",\"path\":\"/Garden/Seeds\",\"dir\":true,\"size\":0,\"mtime\":1},{\"name\":\"Ferns.md\",\"path\":\"/Garden/Ferns.md\",\"dir\":false,\"size\":30,\"mtime\":1700000000000}]}"),
                "/host/vault/file" when r.Method == HttpMethod.Get => StandIn.Json(200, "{\"path\":\"/Garden/Ferns.md\",\"text\":\"# Ferns\\nshade\\n\",\"mtime\":1700000000000,\"size\":14}"),
                "/host/vault/file" when b.Contains("\"mtime\":1700000000000") => StandIn.Json(200, "{\"path\":\"/Garden/Ferns.md\",\"mtime\":1700000000999,\"size\":9}"),
                "/host/vault/file" => StandIn.Json(409, "{\"error\":\"Someone changed this note since you opened it.\",\"mtime\":1700000000999}"),
                "/host/vault/search" => StandIn.Json(200, "{\"results\":[{\"path\":\"/Garden/Ferns.md\",\"link\":\"Ferns\",\"snippet\":\"Ferns like shade.\"}]}"),
                _ => StandIn.Json(404, "{}"),
            },
        };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var items = await c.VaultList("/Garden");
            Assert.Equal("/host/vault/list?path=%2FGarden", h.Seen[0].path);
            Assert.True(items[0].Dir); Assert.Equal("Ferns.md", items[1].Name); Assert.Equal(30, items[1].Size);
            var f = await c.VaultRead("/Garden/Ferns.md");
            Assert.Equal("# Ferns\nshade\n", f.Text); Assert.Equal(1700000000000, f.Mtime);
            Assert.Equal(1700000000999, await c.VaultWrite(f.Path, "# Ferns\n", f.Mtime));
            Assert.Equal("PUT", h.Seen[2].method); Assert.Contains("\"text\":\"# Ferns\\n\"", h.Seen[2].body);
            var e = await Assert.ThrowsAsync<HostException>(() => c.VaultWrite(f.Path, "x", 5));
            Assert.Equal(409, e.Status); Assert.Equal("Someone changed this note since you opened it.", e.Message);
            await Assert.ThrowsAsync<HostException>(() => c.VaultWrite("/Garden/New.md", "new", null));
            Assert.DoesNotContain("mtime", h.Seen[4].body); // a new note: no time
            var hits = await c.VaultSearch("ferns shade", 5);
            Assert.Equal("/host/vault/search?q=ferns%20shade&limit=5", h.Seen[5].path);
            Assert.Equal("Ferns", hits.Single().Name); Assert.Equal("Ferns like shade.", hits[0].Snippet);
        }
    }

    [Fact]
    public async Task Her_templates_live_scripts_and_imports_go_through_the_host()
    {
        var h = new StandIn
        {
            Answer = (r, b) => r.RequestUri.AbsolutePath switch
            {
                "/host/vault/templates" => StandIn.Json(200, "{\"on\":true,\"dir\":\"/Templates\",\"templates\":[{\"path\":\"/Templates/Daily note.md\",\"name\":\"Daily note\"}]}"),
                "/host/vault/template" when b.Contains("\"example\":true") => StandIn.Json(200, "{\"path\":\"/Templates/Daily note.md\",\"made\":true}"),
                "/host/vault/template" when b.Contains("\"template\"") => StandIn.Json(200, "{\"text\":\"# Seedtime\\n- \",\"cursor\":13}"),
                "/host/vault/template" when b.Contains("nope(") => StandIn.Json(422, "{\"error\":\"Template error: a made-up mistake\"}"),
                "/host/vault/template" => StandIn.Json(200, "{\"text\":\"Note Ferns\",\"cursor\":-1}"),
                "/host/vault/shown" => StandIn.Json(200, "{\"path\":\"/Garden/Overview.md\",\"markdown\":\"| Plant |\\n| --- |\\n| [[Ferns]] |\",\"scripts\":2,\"mtime\":1700000000000}"),
                "/host/vault/import" => StandIn.Json(200, "{\"leaves\":2,\"trashed\":1,\"skipped\":[\"Scan.pdf: PDFs are read in her Atelier for now\"],\"into\":[\"/Imported\",\"/Imported/Google Keep\"],\"apps\":[\"Google Keep\"],\"report\":\"/Imported/Import report 1.md\"}"),
                _ => StandIn.Json(404, "{}"),
            },
        };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var list = await c.VaultTemplates();
            Assert.True(list.On); Assert.Equal("/Templates", list.Dir); Assert.Equal("Daily note", list.Templates.Single().Name);
            var r = await c.RenderTemplate("/Journal/Seedtime.md", "/Templates/Daily note.md");
            Assert.Equal("POST", h.Seen[1].method); Assert.Contains("\"template\":\"/Templates/Daily note.md\"", h.Seen[1].body); Assert.Contains("\"path\":\"/Journal/Seedtime.md\"", h.Seen[1].body);
            Assert.Equal("# Seedtime\n- ", r.Text); Assert.Equal(13, r.Cursor);
            var t = await c.RunTemplateTags("/Garden/Ferns.md", "Note <% tp.file.title %>");
            Assert.Equal("Note Ferns", t.Text); Assert.Equal(-1, t.Cursor); Assert.Contains("\"text\":\"Note <% tp.file.title %>\"", h.Seen[2].body);
            var e = await Assert.ThrowsAsync<HostException>(() => c.RunTemplateTags("/Garden/Ferns.md", "<% nope( %>"));
            Assert.Equal(422, e.Status); Assert.StartsWith("Template error", e.Message);
            Assert.Equal("/Templates/Daily note.md", await c.ExampleTemplate());
            var s = await c.VaultShown("/Garden/Overview.md");
            Assert.Equal("/host/vault/shown?path=%2FGarden%2FOverview.md", h.Seen[5].path);
            Assert.Equal(2, s.Scripts); Assert.False(s.Off); Assert.Contains("[[Ferns]]", s.Markdown);
            var imp = await c.ImportNotes(new List<Outgoing> { new Outgoing { Name = "Garden plan.md", Data = System.Text.Encoding.UTF8.GetBytes("# plan") } });
            Assert.Equal("/host/vault/import", h.Seen[6].path);
            Assert.Contains("\"name\":\"Garden plan.md\"", h.Seen[6].body); Assert.Contains("\"data\":\"IyBwbGFu\"", h.Seen[6].body);
            Assert.Equal(2, imp.Leaves); Assert.Equal(1, imp.Trashed); Assert.Equal("Google Keep", imp.Apps.Single());
            Assert.Equal(2, imp.Into.Count); Assert.StartsWith("Scan.pdf", imp.Skipped.Single()); Assert.Equal("/Imported/Import report 1.md", imp.Report);
        }
    }

    [Fact]
    public void A_note_says_whether_it_has_scripts_or_tags_and_templates_go_in_where_the_cursor_is()
    {
        Assert.True(NoteScripts.HasScripts("# A\n\n```dataviewjs\ndv.list([1])\n```\n"));
        Assert.True(NoteScripts.HasScripts("# A\r\n~~~ jade-js\r\nx\r\n~~~\r\n"));
        Assert.True(NoteScripts.HasScripts("Plants: `$= dv.pages().length`"));
        Assert.False(NoteScripts.HasScripts("```js\nconsole.log(1)\n```\nand `code`"));
        Assert.False(NoteScripts.HasScripts(null));
        Assert.True(NoteScripts.HasTags("Today <% tp.date.now() %>"));
        Assert.False(NoteScripts.HasTags("Today, no tags"));
        // over the selection, the caret where tp.file.cursor() was
        var (t1, c1) = NoteScripts.Insert("ab[sel]cd", 2, 5, new Rendered { Text = "XY|Z", Cursor = 2 }, false);
        Assert.Equal("abXY|Zcd", t1); Assert.Equal(4, c1);
        // no cursor: after what went in
        var (t2, c2) = NoteScripts.Insert("abcd", 2, 0, new Rendered { Text = "--", Cursor = -1 }, false);
        Assert.Equal("ab--cd", t2); Assert.Equal(4, c2);
        // over everything (running the note's own tags, or an empty note)
        var (t3, c3) = NoteScripts.Insert("<% tp.file.title %>", 3, 0, new Rendered { Text = "Ferns", Cursor = -1 }, true);
        Assert.Equal("Ferns", t3); Assert.Equal(5, c3);
        // a selection past the end is kept inside the text
        var (t4, _) = NoteScripts.Insert("ab", 9, 9, new Rendered { Text = "!" }, false);
        Assert.Equal("ab!", t4);
    }

    [Fact]
    public async Task A_chat_is_edited_retried_branched_renamed_and_deleted()
    {
        var h = new StandIn
        {
            Answer = (r, b) => r.RequestUri.AbsolutePath switch
            {
                "/host/chat/c1/edit" or "/host/chat/c1/retry" => StandIn.Json(202, "{\"turn\":\"t2\",\"chat\":\"c1\",\"state\":\"running\",\"steps\":0}"),
                "/host/chat/c1/branch" => StandIn.Json(200, "{\"chat\":\"c7\",\"title\":\"Tea · branch\",\"messages\":3}"),
                "/host/chat/c1" when r.Method == HttpMethod.Delete => StandIn.Json(409, "{\"error\":\"She's answering in this chat: stop that turn before deleting it.\"}"),
                "/host/chat/c1" => StandIn.Json(200, "{\"chat\":\"c1\",\"title\":\"Tea, then\"}"),
                _ => StandIn.Json(404, "{}"),
            },
        };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var t = await c.Edit("c1", 2, "changed words");
            Assert.True(t.Running); Assert.Equal("c1", t.Chat);
            Assert.Equal(("POST", "/host/chat/c1/edit"), (h.Seen[0].method, h.Seen[0].path));
            Assert.Contains("\"at\":2", h.Seen[0].body); Assert.Contains("\"text\":\"changed words\"", h.Seen[0].body);
            Assert.Equal("t2", (await c.Retry("c1")).Id);
            Assert.Equal("c7", await c.Branch("c1", 3));
            Assert.Contains("\"upto\":3", h.Seen[2].body);
            await c.Rename("c1", "Tea, then");
            Assert.Equal(("PUT", "/host/chat/c1"), (h.Seen[3].method, h.Seen[3].path));
            var e = await Assert.ThrowsAsync<HostException>(() => c.Delete("c1"));
            Assert.Equal(409, e.Status); Assert.StartsWith("She's answering", e.Message);
        }
    }

    [Fact]
    public async Task Files_go_with_a_message_and_come_back_as_attachments()
    {
        var h = new StandIn
        {
            Answer = (r, b) => r.Method == HttpMethod.Post
                ? StandIn.Json(202, "{\"turn\":\"t3\",\"chat\":\"c2\",\"state\":\"running\",\"steps\":0}")
                : StandIn.Json(200, "{\"value\":{\"id\":\"c2\",\"title\":\"A leaf\",\"messages\":[{\"role\":\"user\",\"content\":\"what is this?\\n\\n[Attached: 1 file, saved in the vault]\",\"display\":\"what is this?\",\"attachments\":[{\"name\":\"leaf.png\",\"type\":\"image/png\",\"size\":70,\"path\":\"/attachments/2026-11-30/leaf.png\",\"kind\":\"image\"}]}]},\"rev\":1}"),
        };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var t = await c.Say("what is this?", null, new List<Outgoing> { new Outgoing { Name = "leaf.png", Type = "image/png", Data = new byte[] { 1, 2, 3 } } });
            Assert.True(t.Running);
            Assert.Contains("\"files\":[{\"name\":\"leaf.png\",\"type\":\"image/png\",\"data\":\"AQID\"}]", h.Seen[0].body);
            var x = await c.Chat("c2");
            var m = x.Messages[0];
            Assert.Equal("what is this?", m.Display);
            Assert.Equal(("leaf.png", "/attachments/2026-11-30/leaf.png", "image"), (m.Attachments[0].Name, m.Attachments[0].Path, m.Attachments[0].Kind));
            await c.Say("no files", null, new List<Outgoing>());
            Assert.DoesNotContain("\"files\":", h.Seen[2].body); // none attached: an ordinary message
        }
    }

    [Fact]
    public async Task Her_switches_model_and_settings_are_read_and_changed()
    {
        var status = "{\"napping\":false,\"model\":{\"attached\":false,\"kind\":\"auth\"},\"brain\":\"host\",\"you\":{\"place\":\"lan\",\"mayChange\":true}," +
                     "\"switches\":{\"loop\":{\"name\":\"Agent loop\",\"wanted\":true,\"on\":false,\"why\":[\"no model\"]},\"heartbeat\":{\"name\":\"Heartbeat\",\"wanted\":false,\"on\":false,\"why\":[\"off since the model outage\",\"no model\"]}}," +
                     "\"models\":{\"roles\":{\"chat\":{\"provider\":\"p1\",\"model\":\"m1\"},\"vision\":{\"provider\":\"p1\",\"model\":\"\"}},\"providers\":{\"p1\":{\"label\":\"Stand-in\"}},\"roleNames\":{\"chat\":\"Her turns\",\"vision\":\"Vision\"}}}";
        var h = new StandIn
        {
            Answer = (r, b) => r.RequestUri.AbsolutePath switch
            {
                "/host/status" => StandIn.Json(200, status),
                "/host/her/settings" when r.Method.Method == "PATCH" => StandIn.Json(200, "{\"settings\":{\"storyOn\":true,\"compactPct\":90},\"mayChange\":true}"),
                "/host/her/settings" => StandIn.Json(200, "{\"settings\":{\"storyOn\":false,\"compactPct\":85,\"toolRouter\":\"off\"},\"mayChange\":false}"),
                "/host/model/check" => StandIn.Json(200, "{\"ok\":true}"),
                _ => StandIn.Json(200, "{}"),
            },
        };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var st = await c.Status();
            Assert.False(st.ModelAttached); Assert.Equal("auth", st.ModelTrouble); Assert.True(st.MayChange);
            Assert.Equal(("Agent loop", true, false, "no model"), (st.Switches[0].Name, st.Switches[0].Wanted, st.Switches[0].On, st.Switches[0].Why));
            Assert.True(st.AnyOffByHost);
            Assert.Equal(("Her turns", "m1 · Stand-in"), (st.Jobs[0].Name, st.Jobs[0].Model));
            Assert.Equal("(the chat model)", st.Jobs[1].Model);
            await c.SetSwitch("heartbeat", true);
            Assert.Equal(("PATCH", "/host/settings"), (h.Seen[1].method, h.Seen[1].path)); Assert.Contains("\"switches\":{\"heartbeat\":true}", h.Seen[1].body);
            await c.Resume(); Assert.Equal("/host/switches/resume", h.Seen[2].path);
            Assert.True(await c.CheckModel());
            var (her, may) = await c.HerSettings();
            Assert.False(may); Assert.Equal(85.0, her["compactPct"]);
            var back = await c.SetHerSettings(new Dictionary<string, object> { ["storyOn"] = true, ["compactPct"] = 90 });
            Assert.Contains("\"compactPct\":90", h.Seen[5].body); Assert.Equal(true, back["storyOn"]);
        }
    }

    [Fact]
    public async Task This_devices_tools_are_offered_called_and_answered()
    {
        var calls = 0;
        var h = new StandIn
        {
            Answer = (r, b) => r.RequestUri.AbsolutePath switch
            {
                "/host/devices/offer" => StandIn.Json(200, "{\"tools\":[\"desktop\"]}"),
                "/host/devices/next" => ++calls == 1 ? StandIn.Json(200, "{\"id\":\"k1\",\"tool\":\"desktop\",\"args\":{\"action\":\"screenshot\"}}") : calls == 2 ? StandIn.Json(200, "{}") : StandIn.Json(200, "{\"offer\":true}"),
                _ => StandIn.Json(200, "{\"ok\":true}"),
            },
        };
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var took = await c.OfferTools(new List<object> { J.O("type", "function", "function", J.O("name", "desktop")) });
            Assert.Equal("desktop", took.Single());
            Assert.Equal("PUT", h.Seen[0].method); Assert.Equal(c.Page, h.Seen[0].page);
            var call = await c.NextCall(2000);
            Assert.Equal(("k1", "desktop", "screenshot"), (call.Id, call.Tool, (string)call.Args["action"]));
            Assert.Equal("/host/devices/next?wait=2000", h.Seen[1].path);
            Assert.Null(await c.NextCall(2000)); // none came
            var again = await Assert.ThrowsAsync<HostException>(() => c.NextCall(2000)); // the host forgot it: offer again
            Assert.Equal(409, again.Status);
            var a = new DeviceAnswer { Ok = true, Out = "The screen." };
            a.Images.Add(("AQID", "image/jpeg"));
            a.Files.Add(new Outgoing { Name = "list.txt", Type = "text/plain", Data = new byte[] { 112 } });
            await c.Answer("k1", a);
            var body = h.Seen[4].body;
            Assert.Contains("\"id\":\"k1\"", body); Assert.Contains("\"images\":[\"AQID\"]", body); Assert.Contains("\"imageTypes\":[\"image/jpeg\"]", body);
            Assert.Contains("\"files\":[{\"name\":\"list.txt\",\"type\":\"text/plain\",\"data\":\"cA==\"}]", body);
            await c.ByeTools(); Assert.Equal("/host/devices/bye", h.Seen[5].path);
        }
    }

    [Fact]
    public async Task A_note_she_shows_comes_on_the_stream()
    {
        var h = new StandIn { Answer = (r, b) => new HttpResponseMessage(HttpStatusCode.OK) { Content = new StreamContent(new MemoryStream(Encoding.UTF8.GetBytes("{\"hello\":true}\n{\"kind\":\"show\",\"path\":\"/Garden/Lilacs.md\",\"mode\":\"edit\"}\n"))) } };
        Change got = null;
        using (var cts = new CancellationTokenSource())
        using (var c = new HostClient("http://host.test", "", "k", h))
        {
            var w = c.Watch(ch => { if (ch.Kind == "show") { got = ch; cts.Cancel(); } }, null, cts.Token);
            await Task.WhenAny(w, Task.Delay(10000));
        }
        Assert.NotNull(got);
        Assert.Equal(("/Garden/Lilacs.md", "edit"), (got.Path, got.Mode));
    }

    [Fact]
    public void The_device_key_is_sealed_for_this_Windows_account()
    {
        var s = Dpapi.Protect("made-up-key");
        Assert.NotEqual("made-up-key", s);
        Assert.DoesNotContain("made-up-key", Encoding.UTF8.GetString(Convert.FromBase64String(s)));
        Assert.Equal("made-up-key", Dpapi.Unprotect(s));
        Assert.Null(Dpapi.Unprotect("not sealed"));
    }
}

public class AwayFromHomeTests
{
    // a stand-in host at two addresses: home (http://home.test:8741) and the tailnet (http://100.64.0.1:8741); either can
    // stop answering, as a laptop leaving the house does
    sealed class TwoPlaces : HttpMessageHandler
    {
        public bool HomeUp = true, TailnetUp = true;
        public readonly List<string> Seen = new List<string>();
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            var host = req.RequestUri.Host; var path = req.RequestUri.AbsolutePath;
            lock (Seen) Seen.Add(host + " " + path + (req.Headers.Authorization != null ? " (key)" : ""));
            if ((host == "home.test" && !HomeUp) || (host == "100.64.0.1" && !TailnetUp) || (host != "home.test" && host != "100.64.0.1")) throw new HttpRequestException("no route to host");
            var paired = req.Headers.Authorization != null;
            if (path == "/host/hello")
                return Task.FromResult(StandIn.Json(200, "{\"ok\":true,\"app\":\"pandora-dee-host\",\"resident\":{\"id\":\"fae\",\"name\":\"Fae (test)\"},\"paired\":" + (paired ? "true" : "false") +
                    (paired ? ",\"addresses\":[{\"url\":\"http://home.test:8741\",\"kind\":\"home\"},{\"url\":\"http://100.64.0.1:8741\",\"kind\":\"tailnet\"}]" : "") + "}"));
            if (path == "/host/state/db/sessions") return Task.FromResult(StandIn.Json(200, "{\"value\":[{\"id\":\"c1\",\"title\":\"From " + host + "\"}]}"));
            return Task.FromResult(StandIn.Json(404, "{}"));
        }
    }

    [Fact]
    public async Task Learns_her_hosts_addresses_and_falls_over_and_comes_home()
    {
        var h = new TwoPlaces();
        using (var c = new HostClient("http://home.test:8741", "", "made-up-key", h) { HomeEvery = TimeSpan.FromMilliseconds(50) })
        {
            List<string> learned = null; var moved = new List<string>();
            c.AddressesLearned += l => learned = l; c.AddressChanged += a => moved.Add(a);
            await c.Hello();
            Assert.Equal(new[] { "http://home.test:8741", "http://100.64.0.1:8741" }, c.Addresses.ToArray());
            Assert.Equal(c.Addresses, learned);
            Assert.Equal("home", c.Kind);

            // away: home stops answering, and the same request is answered on the tailnet
            h.HomeUp = false;
            var chats = await c.Chats();
            Assert.Equal("From 100.64.0.1", chats[0].Title);
            Assert.Equal("http://100.64.0.1:8741", c.BaseUrl); Assert.Equal("tailnet", c.Kind);
            Assert.Equal(new[] { "http://100.64.0.1:8741" }, moved.ToArray());
            // checking whether an address answers never carries the device's key
            Assert.All(h.Seen.Where(x => x.EndsWith("/host/hello (key)")), x => Assert.StartsWith("home.test", x));

            // back home: home answers again, and is used again
            h.HomeUp = true;
            await Task.Delay(80);
            chats = await c.Chats();
            Assert.Equal("http://home.test:8741", c.BaseUrl);
            Assert.Equal("From home.test", chats[0].Title);

            // nowhere answers: it says so, in plain words
            h.HomeUp = false; h.TailnetUp = false;
            var e = await Assert.ThrowsAsync<HostException>(() => c.Chats());
            Assert.Equal(0, e.Status);
            Assert.Contains("any of its addresses", e.Message);
        }
    }

    [Fact]
    public void Addresses_added_by_hand_are_plain_http_or_https_with_nothing_after_them()
    {
        Assert.Equal("https://the-host.tailnet-name.ts.net", HostClient.Clean(" https://the-host.tailnet-name.ts.net/ "));
        Assert.Equal("http://100.64.0.1:8741", HostClient.Clean("http://100.64.0.1:8741"));
        Assert.Null(HostClient.Clean("ftp://the-host"));
        Assert.Null(HostClient.Clean("http://the-host:8741/r/fae"));
        Assert.Null(HostClient.Clean("http://user:pass@the-host"));
        Assert.Null(HostClient.Clean("http://the-host/?x=1"));
        using (var c = new HostClient("http://home.test:8741", "", null, new TwoPlaces()))
        {
            c.AddAddresses(new[] { "https://the-host.tailnet-name.ts.net", "nonsense", "http://home.test:8741/" });
            Assert.Equal(new[] { "http://home.test:8741", "https://the-host.tailnet-name.ts.net" }, c.Addresses.ToArray());
        }
    }
}
