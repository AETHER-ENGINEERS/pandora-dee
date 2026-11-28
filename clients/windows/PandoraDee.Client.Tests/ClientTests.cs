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
    public void The_device_key_is_sealed_for_this_Windows_account()
    {
        var s = Dpapi.Protect("made-up-key");
        Assert.NotEqual("made-up-key", s);
        Assert.DoesNotContain("made-up-key", Encoding.UTF8.GetString(Convert.FromBase64String(s)));
        Assert.Equal("made-up-key", Dpapi.Unprotect(s));
        Assert.Null(Dpapi.Unprotect("not sealed"));
    }
}
