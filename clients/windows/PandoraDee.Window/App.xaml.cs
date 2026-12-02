using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows;
using PandoraDee.Client;

namespace PandoraDee.Window
{
    /// <summary>
    /// Where this window's things are kept: %APPDATA%\Pandora Dee\&lt;profile&gt;\client.json. One profile per resident (an
    /// install named after her uses her own), so two windows for two residents never share a key or a chat list. The
    /// device's key is sealed with Windows' own DPAPI, for this Windows account only.
    /// </summary>
    public sealed class Settings
    {
        public string Profile = "default", Host = "", Resident = "", ResidentName = "", Device = "", SealedToken = "", LastChat = "";
        /// <summary>How the window looks and behaves (chosen in setup, kept here): accent, fontSize, fontFamily, enterSends,
        /// toolSteps (folded | open | hidden), showThinking, startMinimized, flashOnReply, rememberLastChat.</summary>
        public Dictionary<string, object> Options = new Dictionary<string, object>();
        /// <summary>Every address this window knows for her host (home, the tailnet, named, added by hand), in order.</summary>
        public List<string> Addresses = new List<string>();
        public string Opt(string k, string d) => Options.TryGetValue(k, out var v) && v is string s ? s : d;
        public bool Opt(string k, bool d) => Options.TryGetValue(k, out var v) && v is bool b ? b : d;
        public double Opt(string k, double d) => Options.TryGetValue(k, out var v) && v is double n ? n : d;
        // PANDORADEE_APPDATA (tests: Setup's sandbox) keeps the window's profiles somewhere other than %APPDATA%
        string Dir => Path.Combine(Environment.GetEnvironmentVariable("PANDORADEE_APPDATA") is string d && d.Length > 0 ? d : Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Pandora Dee", Profile);
        string File => Path.Combine(Dir, "client.json");

        public string Token { get => Dpapi.Unprotect(SealedToken); set => SealedToken = string.IsNullOrEmpty(value) ? "" : Dpapi.Protect(value); }

        public static Settings Load(string profile)
        {
            var s = new Settings { Profile = string.IsNullOrWhiteSpace(profile) ? "default" : string.Join("_", profile.Split(Path.GetInvalidFileNameChars())) };
            try
            {
                var o = Json.Parse(System.IO.File.ReadAllText(s.File));
                s.Host = J.Str(o, "host", ""); s.Resident = J.Str(o, "resident", ""); s.ResidentName = J.Str(o, "residentName", "");
                s.Device = J.Str(o, "device", ""); s.SealedToken = J.Str(o, "token", ""); s.LastChat = J.Str(o, "lastChat", "");
                s.Options = J.Obj(o, "options") ?? new Dictionary<string, object>();
                s.Addresses = J.List(o, "addresses").OfType<string>().ToList();
            }
            catch { /* a first start */ }
            if (string.IsNullOrEmpty(s.Device)) s.Device = Environment.MachineName.Length > 0 ? $"{Environment.MachineName} (Windows)" : "Windows";
            return s;
        }

        public void Save()
        {
            Directory.CreateDirectory(Dir);
            var tmp = File + ".tmp";
            System.IO.File.WriteAllText(tmp, Json.Write(J.O("host", Host, "resident", Resident, "residentName", ResidentName, "device", Device, "token", SealedToken, "lastChat", Opt("rememberLastChat", true) ? LastChat : "", "options", Options, "addresses", Addresses.Cast<object>().ToList())));
            if (System.IO.File.Exists(File)) System.IO.File.Delete(File);
            System.IO.File.Move(tmp, File);
        }
    }

    public partial class App : Application
    {
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        static extern int SetCurrentProcessExplicitAppUserModelID(string appId);

        protected override void OnStartup(StartupEventArgs e)
        {
            base.OnStartup(e);
            string Arg(string n) { var i = Array.IndexOf(e.Args, n); return i >= 0 && i + 1 < e.Args.Length ? e.Args[i + 1] : null; }
            // --profile <name>: whose window this is (an install for one resident passes her id)
            // --snapshot <file.png>: draw the window once it has loaded, save it, and close (for checks with no one at the screen)
            // --say <text>: with --snapshot, say this first and wait for her answer
            // --vault <path>: open one of her notes in the vault view first (as when she shows it)
            // --attach <file>: with --say, attach this file to what is said
            // --view <chats|vault|settings>: which view it opens on
            var s = Settings.Load(Arg("--profile"));
            // her own taskbar button: windows for two residents never group together
            try { SetCurrentProcessExplicitAppUserModelID("AetherEngineers.PandoraDee." + s.Profile); } catch { /* old Windows */ }
            // her window's colour, chosen in setup
            try { if (s.Options.TryGetValue("accent", out var a) && a is string hex) Resources["Accent"] = new System.Windows.Media.SolidColorBrush((System.Windows.Media.Color)System.Windows.Media.ColorConverter.ConvertFromString(hex)); } catch { /* the default */ }
            if (Arg("--host") != null) s.Host = Arg("--host");
            if (Arg("--resident") != null) s.Resident = Arg("--resident");
            var w = new MainWindow(s, Arg("--snapshot"), Arg("--say"), Arg("--vault"), Arg("--attach"), Arg("--view"));
            MainWindow = w;
            w.Show();
        }
    }
}
