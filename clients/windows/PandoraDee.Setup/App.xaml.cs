using System;
using System.IO;
using System.Linq;
using System.Windows;
using PandoraDee.Client;

namespace PandoraDee.Setup
{
    public partial class App : Application
    {
        protected override void OnStartup(StartupEventArgs e)
        {
            base.OnStartup(e);
            string Arg(string n) { var i = Array.IndexOf(e.Args, n); return i >= 0 && i + 1 < e.Args.Length ? e.Args[i + 1] : null; }
            bool Has(string n) => Array.IndexOf(e.Args, n) >= 0;
            // --sandbox <folder> (tests): every file, shortcut and registry entry goes there, never to the real places
            if (Arg("--sandbox") is string sb) { Places.Sandbox = Path.GetFullPath(sb); Directory.CreateDirectory(Places.Sandbox); }

            // the copy beside her home host, started at sign-in: start the host Setup set up here, then go
            if (Has("--start-host"))
            {
                var dir = Arg("--start-host") is string d && !d.StartsWith("--") ? d : Installer.InstalledHostDir();
                try { if (dir != null) Installer.StartHost(dir); } catch { /* its log says why, next time */ }
                Shutdown(); return;
            }
            // the copy beside her home host, from Apps & Features or the Start Menu: take the host away (never her home)
            if (Has("--uninstall-host"))
            {
                if (Has("--quiet")) { Console.WriteLine(Installer.UninstallHost()); Shutdown(); return; }
                if (MessageBox.Show("Uninstall her home host from this computer? It stops, and no longer starts with Windows. Her home folder and the host's records (her chats, settings, devices and keys) stay where they are, for a host set up again later.", "Pandora Dee", MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes) { Shutdown(); return; }
                MessageBox.Show(Installer.UninstallHost(), "Pandora Dee");
                Shutdown(); return;
            }
            // the copy beside her window, from Apps & Features or the Start Menu: take this window away
            if (Arg("--uninstall") is string profile)
            {
                if (Has("--quiet")) { Console.WriteLine(Installer.Uninstall(profile)); Shutdown(); return; }
                if (MessageBox.Show("Uninstall this window? Her home host, her home and her things stay where they are.", "Pandora Dee", MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes) { Shutdown(); return; }
                MessageBox.Show(Installer.Uninstall(profile), "Pandora Dee");
                Shutdown(); return;
            }
            // --unattended <choices.json> [--result <file>]: the whole install from a file of choices, with no one clicking
            if (Arg("--unattended") is string file) { Unattended(file, Arg("--result")); return; }

            // --tour <folder>: draw every page to a picture and close (checks with no one at the screen)
            var w = new SetupWindow(Arg("--tour"));
            MainWindow = w;
            w.Show();
        }

        async void Unattended(string file, string result)
        {
            string outcome;
            try
            {
                var o = Json.Parse(File.ReadAllText(file));
                var mode = J.Str(o, "mode", "client");
                var listen = J.Str(o, "listen", "here");
                var c = new Choices
                {
                    Mode = mode == "host" ? Mode.Host : mode == "both" ? Mode.Both : Mode.Client,
                    Way = HostWay.Typed,
                    HostUrl = J.Str(o, "host", ""), ResidentId = J.Str(o, "resident", ""), ResidentName = J.Str(o, "name", ""),
                    Device = J.Str(o, "device", "Windows"),
                    // her new host
                    NodePath = J.Str(o, "node") ?? Installer.FindNode(out _),
                    NewHome = J.Str(o, "home", ""), StateDir = J.Str(o, "state", ""), HostInstallDir = J.Str(o, "hostDir", ""),
                    NewPort = (int)J.Num(o, "port", 8741),
                    Listen = listen == "house" ? ListenOn.House : listen == "address" ? ListenOn.Address : ListenOn.ThisComputer,
                    ListenAddress = J.Str(o, "listenAddress", ""), Trust = J.Str(o, "trust", ""), Brain = J.Str(o, "brain", "host") == "client" ? "client" : "host",
                    NapGraceSec = (int)J.Num(o, "napGrace", 60), Find = J.Bool(o, "find", true), NewAtSignIn = J.Bool(o, "atSignIn"),
                    HarborMenu = J.Bool(o, "harborMenu", true), HarborDesktop = J.Bool(o, "harborDesktop"),
                    // her things
                    ImportNow = J.Str(o, "import") != null, BackupFile = J.Str(o, "import", ""), BackupPass = J.Str(o, "importPass", ""), ImportConfirmed = J.Str(o, "import") != null,
                    // her window
                    AppName = J.Str(o, "appName", ""), ExeName = J.Str(o, "exeName", ""), MenuFolder = J.Str(o, "menuFolder", "Pandora Dee"), InstallDir = J.Str(o, "installDir", ""),
                    Build = J.Str(o, "build", "auto") == "net10" ? Build.Net10 : J.Str(o, "build", "auto") == "net48" ? Build.Net48 : Build.Auto,
                    MenuShortcut = J.Bool(o, "menu", true), DesktopShortcut = J.Bool(o, "desktop", true), StartWithWindows = J.Bool(o, "startup"), StartMinimized = J.Bool(o, "minimized"),
                    KeepSettingsOnUninstall = J.Bool(o, "keep"), Accent = J.Str(o, "accent", "#BD72F3"), FontSize = J.Num(o, "fontSize", 14), FontFamily = J.Str(o, "fontFamily", "Segoe UI"),
                    EnterSends = J.Bool(o, "enterSends", true), ToolSteps = J.Str(o, "toolSteps", "folded"), ShowThinking = J.Bool(o, "showThinking", true),
                    FlashOnReply = J.Bool(o, "flashOnReply", true), RememberLastChat = J.Bool(o, "rememberLastChat", true),
                };
                if (c.WantsHost)
                {
                    if (c.NodePath == null) throw new InvalidOperationException("Her host needs Node.js 22 or later on this computer.");
                    if (string.IsNullOrWhiteSpace(c.NewHome)) throw new InvalidOperationException("Say where her home folder is (home).");
                    if (string.IsNullOrEmpty(c.ResidentId)) c.ResidentId = "home";
                }
                else if (J.Str(o, "pin") is string pin)
                    using (var hc = new HostClient(c.HostUrl, c.ResidentId)) { await hc.Pair(pin, c.Device); c.Token = hc.Token; c.HostUrl = hc.BaseUrl; }
                await Installer.Install(c, (at, what) => Console.WriteLine(what), System.Threading.CancellationToken.None);
                outcome = Json.Write(J.O("ok", true, "mode", mode, "installDir", c.WantsClient ? c.InstallDir : null, "exe", c.WantsClient ? Path.Combine(c.InstallDir, c.ExeName + ".exe") : null,
                    "profile", c.WantsClient ? c.Profile : null, "hostUrl", c.HostUrl, "hostDir", c.WantsHost ? c.HostDirOrDefault : null, "state", c.WantsHost ? c.StateDirOrDefault : null));
            }
            catch (Exception ex) { outcome = Json.Write(J.O("ok", false, "error", ex.Message)); }
            if (result != null) File.WriteAllText(result, outcome); else Console.WriteLine(outcome);
            Shutdown();
        }
    }
}
