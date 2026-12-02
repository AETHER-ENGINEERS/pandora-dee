// Her window on Linux and macOS. With no options it opens the window for the profile it was installed for.
// Command-line uses (no window): pairing for Setup, and checks against a host.
using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Avalonia;
using PandoraDee.Client;

namespace PandoraDee.Desktop
{
    public static class Program
    {
        public static string[] Args = new string[0];
        public static string Opt(string name) { var i = Array.IndexOf(Args, "--" + name); return i >= 0 && i + 1 < Args.Length ? Args[i + 1] : null; }
        public static bool Flag(string name) => Args.Contains("--" + name);

        const string Usage = @"pandora-dee: her window on Linux and macOS, a client of her home host.

  pandora-dee [--profile <name>] [--host <address>] [--resident <id>]     open her window
  pandora-dee --profile <name> --host <address> [--resident <id>] --pair <PIN> [--device <name>]
                                       pair this profile with her host (the six-digit PIN it shows), then close
  pandora-dee --profile <name> --host <address> [--resident <id>] --remember
                                       remember her host, to pair in the window later
  pandora-dee --profile <name> --unpair         this device unpairs itself and forgets its key
  pandora-dee --profile <name> --say <text> --check [--chat <id>]
                                       say something to her with no window, and print her answer as JSON
  pandora-dee --profile <name> --import <backup> [--import-pass <passphrase>] [--yes]
                                       what a backup of her Atelier would bring onto her host (its question, as JSON);
                                       with --yes, bring it in (it can be undone at the Harbor's sea chest)
  pandora-dee --find                   the home hosts on this computer and the house's network
  pandora-dee --profiles               the profiles kept on this computer (one per resident)
  pandora-dee --snapshot <file.png> [--say <text>]   draw the window once it has loaded, save it, and close
";

        [STAThread]
        public static int Main(string[] args)
        {
            Args = args ?? new string[0];
            if (Flag("help") || Flag("h")) { Console.Write(Usage); return 0; }
            if (Flag("version")) { Console.WriteLine(typeof(Program).Assembly.GetName().Version?.ToString(3)); return 0; }
            if (Flag("find") || Flag("profiles") || Opt("pair") != null || Flag("unpair") || Flag("check") || Flag("remember") || Opt("import") != null)
            {
                try { return Task.Run(Headless).GetAwaiter().GetResult(); }
                catch (HostException e) { Console.Error.WriteLine(e.Message); return 3; }
                catch (Exception e) { Console.Error.WriteLine(e.Message); return 1; }
            }
            return BuildAvaloniaApp().StartWithClassicDesktopLifetime(args);
        }

        public static AppBuilder BuildAvaloniaApp() => AppBuilder.Configure<App>().UsePlatformDetect().LogToTrace();

        static async Task<int> Headless()
        {
            if (Flag("find"))
            {
                foreach (var h in await Discovery.Find()) Console.WriteLine($"{h.Url}\t{h.Name}\t{string.Join(", ", h.Residents.Select(r => r.id + (string.IsNullOrEmpty(r.name) ? "" : " (" + r.name + ")")))}");
                return 0;
            }
            if (Flag("profiles")) { foreach (var n in Profile.All()) Console.WriteLine(n); return 0; }

            var p = Profile.Load(Opt("profile") ?? Opt("resident") ?? "default");
            if (Opt("pair") != null)
            {
                var host = Opt("host") ?? p.Host; var resident = Opt("resident") ?? p.Resident;
                if (string.IsNullOrEmpty(host)) { Console.Error.WriteLine("Say which host: --host http://the-host:8741"); return 2; }
                var where = await Talk.Pair(p, host, resident, Opt("pair"), Opt("device"));
                Console.WriteLine(Json.Write(J.O("paired", true, "profile", p.Name, "host", p.Host, "resident", p.Resident, "name", p.ResidentName, "keyIn", where)));
                return 0;
            }
            if (Flag("remember"))
            {
                // Setup, without a PIN: the window opens at pairing with her host filled in
                if (Opt("host") != null && Opt("host") != p.Host) { KeyStore.Forget(p); p.Host = Opt("host"); }
                if (Opt("resident") != null) p.Resident = Opt("resident");
                p.Save();
                return 0;
            }
            if (Flag("unpair")) { await Talk.Unpair(p); Console.WriteLine(Json.Write(J.O("paired", false, "profile", p.Name))); return 0; }

            // --check: say something with no window, follow her turn, print the result (a test host's check, or a script's)
            using (var c = Talk.Connect(p))
            {
                if (c == null) { Console.Error.WriteLine("This profile isn't paired: --pair <PIN> first."); return 2; }
                if (Opt("address") != null) { c.AddAddresses(new[] { Opt("address") }); p.Addresses = c.Addresses.ToList(); p.Save(); } // one added by hand
                var hello = await c.Hello();
                if (!hello.paired) { Console.Error.WriteLine("Her host doesn't know this device any more: pair it again."); return 2; }
                if (Opt("import") != null)
                {
                    var file = Opt("import");
                    if (!File.Exists(file)) { Console.Error.WriteLine("No backup at " + file + "."); return 2; }
                    var prev = await c.PreviewImport(File.ReadAllBytes(file), Path.GetFileName(file), Opt("import-pass"));
                    if (!Flag("yes")) { Console.WriteLine(Json.Write(prev)); return 0; }
                    var done = await c.ApplyImport(J.Str(prev, "id"));
                    Console.WriteLine(Json.Write(done));
                    return 0;
                }
                var text = Opt("say");
                if (string.IsNullOrEmpty(text))
                {
                    var chats = await c.Chats();
                    Console.WriteLine(Json.Write(J.O("resident", hello.id, "name", hello.name, "chats", chats.Count, "address", c.BaseUrl, "addresses", c.Addresses.Cast<object>().ToList())));
                    return 0;
                }
                var t = await c.Say(text, Opt("chat"));
                var steps = 0;
                t = await Talk.Follow(c, t, s => steps = s.Steps);
                var chat = await c.Chat(t.Chat);
                Console.WriteLine(Json.Write(J.O("resident", hello.id, "chat", t.Chat, "state", t.State, "reply", t.Reply, "error", t.Error, "steps", t.Steps, "messages", chat?.Messages.Count ?? 0, "address", c.BaseUrl, "addresses", c.Addresses.Cast<object>().ToList())));
                return t.State == "done" ? 0 : 4;
            }
        }
    }
}
