using System;
using System.IO;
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
        string Dir => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Pandora Dee", Profile);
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
            }
            catch { /* a first start */ }
            if (string.IsNullOrEmpty(s.Device)) s.Device = Environment.MachineName.Length > 0 ? $"{Environment.MachineName} (Windows)" : "Windows";
            return s;
        }

        public void Save()
        {
            Directory.CreateDirectory(Dir);
            var tmp = File + ".tmp";
            System.IO.File.WriteAllText(tmp, Json.Write(J.O("host", Host, "resident", Resident, "residentName", ResidentName, "device", Device, "token", SealedToken, "lastChat", LastChat)));
            if (System.IO.File.Exists(File)) System.IO.File.Delete(File);
            System.IO.File.Move(tmp, File);
        }
    }

    public partial class App : Application
    {
        protected override void OnStartup(StartupEventArgs e)
        {
            base.OnStartup(e);
            string Arg(string n) { var i = Array.IndexOf(e.Args, n); return i >= 0 && i + 1 < e.Args.Length ? e.Args[i + 1] : null; }
            // --profile <name>: whose window this is (an install for one resident passes her id)
            // --snapshot <file.png>: draw the window once it has loaded, save it, and close (for checks with no one at the screen)
            // --say <text>: with --snapshot, say this first and wait for her answer
            var s = Settings.Load(Arg("--profile"));
            if (Arg("--host") != null) s.Host = Arg("--host");
            if (Arg("--resident") != null) s.Resident = Arg("--resident");
            var w = new MainWindow(s, Arg("--snapshot"), Arg("--say"));
            MainWindow = w;
            w.Show();
        }
    }
}
