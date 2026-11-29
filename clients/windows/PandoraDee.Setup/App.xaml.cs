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

            // the copy beside her window, started at sign-in: start the home host Setup set up here, then go
            if (Has("--start-host"))
            {
                try { Installer.StartHost(Installer.HostDir); } catch { /* its log says why, next time */ }
                Shutdown(); return;
            }
            // the copy beside her window, from Apps & Features or the Start Menu: take this window away
            if (Arg("--uninstall") is string profile)
            {
                if (Has("--quiet")) { Console.WriteLine(Installer.Uninstall(profile, Has("--also-host"))); Shutdown(); return; }
                var hostHere = File.Exists(Path.Combine(Installer.HostDir, "start.json"));
                if (MessageBox.Show("Uninstall this window? Her home and her things on the host stay where they are.", "Pandora Dee", MessageBoxButton.YesNo, MessageBoxImage.Question) != MessageBoxResult.Yes) { Shutdown(); return; }
                var alsoHost = hostHere && MessageBox.Show("Setup also set up her home host on this computer. Stop it, and stop it starting with Windows? (Her home folder and everything in it stay.)", "Pandora Dee", MessageBoxButton.YesNo, MessageBoxImage.Question) == MessageBoxResult.Yes;
                MessageBox.Show(Installer.Uninstall(profile, alsoHost), "Pandora Dee");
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
                var c = new Choices
                {
                    Way = J.Str(o, "way", "typed") == "new" ? HostWay.New : HostWay.Typed,
                    HostUrl = J.Str(o, "host", ""), ResidentId = J.Str(o, "resident", ""), ResidentName = J.Str(o, "name", ""),
                    Device = J.Str(o, "device", "Windows"), NodePath = J.Str(o, "node") ?? Installer.FindNode(out _),
                    NewHome = J.Str(o, "home", ""), NewPort = (int)J.Num(o, "port", 8741), NewLan = J.Bool(o, "lan"), NewAtSignIn = J.Bool(o, "atSignIn"),
                    ImportNow = J.Str(o, "import") != null, BackupFile = J.Str(o, "import", ""), BackupPass = J.Str(o, "importPass", ""), ImportConfirmed = J.Str(o, "import") != null,
                    AppName = J.Str(o, "appName", ""), ExeName = J.Str(o, "exeName", ""), MenuFolder = J.Str(o, "menuFolder", "Pandora Dee"), InstallDir = J.Str(o, "installDir", ""),
                    Build = J.Str(o, "build", "auto") == "net10" ? Build.Net10 : J.Str(o, "build", "auto") == "net48" ? Build.Net48 : Build.Auto,
                    MenuShortcut = J.Bool(o, "menu", true), DesktopShortcut = J.Bool(o, "desktop", true), StartWithWindows = J.Bool(o, "startup"), StartMinimized = J.Bool(o, "minimized"),
                    KeepSettingsOnUninstall = J.Bool(o, "keep"), Accent = J.Str(o, "accent", "#BD72F3"), FontSize = J.Num(o, "fontSize", 14), FontFamily = J.Str(o, "fontFamily", "Segoe UI"),
                    EnterSends = J.Bool(o, "enterSends", true), ToolSteps = J.Str(o, "toolSteps", "folded"), ShowThinking = J.Bool(o, "showThinking", true),
                    FlashOnReply = J.Bool(o, "flashOnReply", true), RememberLastChat = J.Bool(o, "rememberLastChat", true),
                };
                if (c.Way != HostWay.New && J.Str(o, "pin") is string pin)
                    using (var hc = new HostClient(c.HostUrl, c.ResidentId)) { await hc.Pair(pin, c.Device); c.Token = hc.Token; c.HostUrl = hc.BaseUrl; }
                await Installer.Install(c, (at, what) => Console.WriteLine(what), System.Threading.CancellationToken.None);
                outcome = Json.Write(J.O("ok", true, "installDir", c.InstallDir, "exe", Path.Combine(c.InstallDir, c.ExeName + ".exe"), "profile", c.Profile, "hostUrl", c.HostUrl));
            }
            catch (Exception ex) { outcome = Json.Write(J.O("ok", false, "error", ex.Message)); }
            if (result != null) File.WriteAllText(result, outcome); else Console.WriteLine(outcome);
            Shutdown();
        }
    }
}
