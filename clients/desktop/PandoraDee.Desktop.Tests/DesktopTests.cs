// Her window on Linux and macOS, without a screen: profiles (one per resident), the device's key, pairing and a turn
// followed to its end, against a stand-in host (an HttpMessageHandler: no network). The same flow against a real host
// is tests/clients_e2e_test.mjs. Made-up key values only.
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
using PandoraDee.Desktop;
using Xunit;

public sealed class StandIn : HttpMessageHandler
{
    public readonly List<(string method, string path, string auth, string body)> Seen = new List<(string, string, string, string)>();
    public Func<HttpRequestMessage, string, HttpResponseMessage> Answer;
    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
    {
        var body = req.Content == null ? null : await req.Content.ReadAsStringAsync();
        lock (Seen) Seen.Add((req.Method.Method, req.RequestUri.PathAndQuery, req.Headers.Authorization?.ToString(), body));
        return Answer(req, body);
    }
    public static HttpResponseMessage Json(int status, string json) => new HttpResponseMessage((HttpStatusCode)status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };
}

// one class, so its tests run one after another: they share the process's PANDORA_DEE_CONFIG
public class DesktopTests : IDisposable
{
    readonly string dir = Path.Combine(Path.GetTempPath(), "pd-desktop-" + Guid.NewGuid().ToString("N"));
    public DesktopTests()
    {
        Environment.SetEnvironmentVariable("PANDORA_DEE_CONFIG", dir);
        Environment.SetEnvironmentVariable("PANDORA_DEE_KEYSTORE", "file");
    }
    public void Dispose()
    {
        Talk.NewClient = (h, r, t) => new HostClient(h, r, t);
        try { Directory.Delete(dir, true); } catch { }
    }

    [Fact]
    public void Each_resident_has_her_own_profile()
    {
        Assert.Equal("fae", Profile.Clean(" Fae "));
        Assert.Equal("noe-2", Profile.Clean("noe/2"));
        Assert.Equal("default", Profile.Clean("///"));
        var a = Profile.Load("fae"); a.Host = "http://host.test:8741"; a.ResidentName = "Fae (test)"; a.TextSize = 17; a.EnterSends = false; a.LendDesktop = true; a.Save();
        var b = Profile.Load("noe"); b.Host = "http://host.test:8742"; b.Resident = "noe"; b.Save();
        var a2 = Profile.Load("fae");
        Assert.Equal(("http://host.test:8741", "Fae (test)", 17.0, false), (a2.Host, a2.ResidentName, a2.TextSize, a2.EnterSends));
        Assert.Equal("noe", Profile.Load("noe").Resident);
        Assert.True(a2.LendDesktop); Assert.False(Profile.Load("noe").LendDesktop); // lending her this computer's tools: off until turned on, per profile
        Assert.Equal(new[] { "fae", "noe" }, Profile.All().ToArray());
        Assert.StartsWith(dir, a2.Dir);
    }

    [Fact]
    public void The_key_is_kept_apart_from_the_profile_and_can_be_forgotten()
    {
        var p = Profile.Load("fae"); p.Host = "http://host.test:8741";
        Assert.Equal("file", KeyStore.Save(p, "made-up-key"));
        p.Save();
        Assert.Equal("made-up-key", KeyStore.Load(Profile.Load("fae")));
        Assert.DoesNotContain("made-up-key", File.ReadAllText(Path.Combine(p.Dir, "profile.json")));
        if (!OperatingSystem.IsWindows())
            Assert.Equal(UnixFileMode.UserRead | UnixFileMode.UserWrite, File.GetUnixFileMode(Path.Combine(p.Dir, "key")));
        KeyStore.Forget(p); p.Save();
        Assert.Null(KeyStore.Load(Profile.Load("fae")));
        Assert.False(File.Exists(Path.Combine(p.Dir, "key")));
        Assert.Null(Talk.Connect(p));
    }

    [Fact]
    public async Task Pairs_talks_and_unpairs()
    {
        var turns = 0;
        var h = new StandIn
        {
            Answer = (r, b) => (r.Method.Method, r.RequestUri.AbsolutePath) switch
            {
                ("GET", "/r/noe/host/hello") => StandIn.Json(200, "{\"ok\":true,\"app\":\"pandora-dee-host\",\"resident\":{\"id\":\"noe\",\"name\":\"Noe (test)\"},\"paired\":false}"),
                ("POST", "/r/noe/host/pair") => b.Contains("\"pin\":\"123456\"") ? StandIn.Json(200, "{\"token\":\"made-up-key\",\"id\":\"d1\",\"name\":\"Linux (test)\"}") : StandIn.Json(403, "{\"error\":\"That PIN isn't right.\"}"),
                ("POST", "/r/noe/host/chat") => StandIn.Json(202, "{\"turn\":\"t1\",\"chat\":\"c1\",\"state\":\"running\",\"steps\":0}"),
                ("GET", "/r/noe/host/chat/turn/t1") => ++turns < 3
                    ? StandIn.Json(200, $"{{\"turn\":\"t1\",\"chat\":\"c1\",\"state\":\"running\",\"steps\":{turns}}}")
                    : StandIn.Json(200, "{\"turn\":\"t1\",\"chat\":\"c1\",\"state\":\"done\",\"steps\":3,\"reply\":\"Hello from the stand-in.\"}"),
                ("DELETE", "/r/noe/host/pair") => StandIn.Json(200, "{\"ok\":true}"),
                _ => StandIn.Json(404, "{\"error\":\"not here\"}"),
            },
        };
        Talk.NewClient = (host, resident, token) => new HostClient(host, resident, token, h);
        var p = Profile.Load("noe");

        var wrong = await Assert.ThrowsAsync<HostException>(() => Talk.Pair(p, "http://host.test:8741", "noe", "000000", "Linux (test)"));
        Assert.Equal("That PIN isn't right.", wrong.Message);
        Assert.Equal("", p.KeyIn);

        Assert.Equal("file", await Talk.Pair(p, "http://host.test:8741/", "noe", " 123456 ", "Linux (test)"));
        var saved = Profile.Load("noe");
        Assert.Equal(("http://host.test:8741", "noe", "Noe (test)", "Linux (test)", "file"), (saved.Host, saved.Resident, saved.ResidentName, saved.Device, saved.KeyIn));

        using (var c = Talk.Connect(saved))
        {
            var steps = new List<int>();
            var t = await Talk.Follow(c, await c.Say("hello", null), s => steps.Add(s.Steps));
            Assert.Equal(("done", "Hello from the stand-in.", "c1"), (t.State, t.Reply, t.Chat));
            Assert.Equal(new[] { 1, 2, 3 }, steps.ToArray());
            Assert.All(h.Seen.Where(x => x.path.Contains("/chat")), x => Assert.Equal("Bearer made-up-key", x.auth));
            Assert.Contains(h.Seen, x => x.path.StartsWith("/r/noe/host/chat/turn/t1?wait=25000&steps=2"));
        }

        await Talk.Unpair(saved);
        Assert.Contains(h.Seen, x => x.method == "DELETE" && x.path == "/r/noe/host/pair" && x.auth == "Bearer made-up-key");
        Assert.Null(KeyStore.Load(Profile.Load("noe")));
    }
}
