// One profile per resident: which host, which resident, this device's name, her last chat, and this window's own
// options. Kept in the system's usual place for an app's settings, one folder per profile, so two installs for two
// residents never share anything:
//   Linux   $XDG_CONFIG_HOME/pandora-dee/<profile>/   (~/.config/pandora-dee/<profile>/)
//   macOS   ~/Library/Application Support/Pandora Dee/<profile>/
//   Windows %APPDATA%\Pandora Dee (desktop)\<profile>\   (beside, never inside, the Windows window's own)
// PANDORA_DEE_CONFIG puts them somewhere else (tests, a portable copy).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using PandoraDee.Client;

namespace PandoraDee.Desktop
{
    public sealed class Profile
    {
        public string Name { get; private set; }
        public string Host = "", Resident = "", ResidentName = "", Device = "", LastChat = "";
        /// <summary>Where the device's key is kept: keychain, secret-service, dpapi or file (see KeyStore).</summary>
        public string KeyIn = "";
        /// <summary>Every address this window knows for her host (home, the tailnet, named, added by hand), in order.</summary>
        public List<string> Addresses = new List<string>();
        // this window's own options, used at once and kept on this computer
        public bool EnterSends = true, ShowSteps = true, ShowThinking = false, ReopenLastChat = true;
        /// <summary>Lend her this computer's tools (her desktop tool) while this window is open: off until the person turns it on.</summary>
        public bool LendDesktop = false;
        public double TextSize = 14;

        public static string Root()
        {
            var o = Environment.GetEnvironmentVariable("PANDORA_DEE_CONFIG");
            if (!string.IsNullOrEmpty(o)) return o;
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (RuntimeInformation.IsOSPlatform(OSPlatform.OSX)) return Path.Combine(home, "Library", "Application Support", "Pandora Dee");
            if (RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "Pandora Dee (desktop)");
            var xdg = Environment.GetEnvironmentVariable("XDG_CONFIG_HOME");
            return Path.Combine(string.IsNullOrEmpty(xdg) ? Path.Combine(home, ".config") : xdg, "pandora-dee");
        }

        /// <summary>A profile's name is a resident's id or something like it: letters, digits, - and _ only.</summary>
        public static string Clean(string name)
        {
            var s = new string((name ?? "").Trim().ToLowerInvariant().Select(c => char.IsLetterOrDigit(c) && c < 128 || c == '-' || c == '_' ? c : '-').ToArray()).Trim('-');
            return s.Length == 0 ? "default" : s.Length > 40 ? s.Substring(0, 40) : s;
        }

        public string Dir => Path.Combine(Root(), Name);
        string FilePath => Path.Combine(Dir, "profile.json");

        public static Profile Load(string name)
        {
            var p = new Profile { Name = Clean(name) };
            try
            {
                var o = Json.Parse(File.ReadAllText(p.FilePath, Encoding.UTF8));
                p.Host = J.Str(o, "host", ""); p.Resident = J.Str(o, "resident", ""); p.ResidentName = J.Str(o, "residentName", "");
                p.Device = J.Str(o, "device", ""); p.LastChat = J.Str(o, "lastChat", ""); p.KeyIn = J.Str(o, "keyIn", "");
                p.Addresses = J.List(o, "addresses").OfType<string>().ToList();
                var w = J.Get(o, "window");
                p.EnterSends = J.Bool(w, "enterSends", true); p.ShowSteps = J.Bool(w, "showSteps", true); p.ShowThinking = J.Bool(w, "showThinking", false);
                p.ReopenLastChat = J.Bool(w, "reopenLastChat", true); p.LendDesktop = J.Bool(w, "lendDesktop", false); p.TextSize = Math.Max(9, Math.Min(32, J.Num(w, "textSize", 14)));
            }
            catch (FileNotFoundException) { }
            catch (DirectoryNotFoundException) { }
            catch (FormatException) { }
            return p;
        }

        public void Save()
        {
            Directory.CreateDirectory(Dir);
            var o = J.O("host", Host, "resident", Resident, "residentName", ResidentName, "device", Device, "lastChat", LastChat, "keyIn", KeyIn, "addresses", Addresses.Cast<object>().ToList(),
                "window", J.O("enterSends", EnterSends, "showSteps", ShowSteps, "showThinking", ShowThinking, "reopenLastChat", ReopenLastChat, "lendDesktop", LendDesktop, "textSize", TextSize));
            var tmp = FilePath + ".tmp";
            File.WriteAllText(tmp, Json.Write(o), new UTF8Encoding(false));
            File.Copy(tmp, FilePath, true); File.Delete(tmp);
        }

        /// <summary>The profiles kept on this computer (one per resident's install).</summary>
        public static List<string> All()
        {
            try { return Directory.GetDirectories(Root()).Where(d => File.Exists(Path.Combine(d, "profile.json"))).Select(Path.GetFileName).OrderBy(x => x).ToList(); }
            catch { return new List<string>(); }
        }

        /// <summary>A name for this device, as her host lists it: the computer's name and its system.</summary>
        public static string DefaultDevice()
        {
            var sys = RuntimeInformation.IsOSPlatform(OSPlatform.OSX) ? "macOS" : RuntimeInformation.IsOSPlatform(OSPlatform.Linux) ? "Linux" : RuntimeInformation.IsOSPlatform(OSPlatform.Windows) ? "Windows" : "a computer";
            string machine; try { machine = Environment.MachineName; } catch { machine = null; }
            return string.IsNullOrEmpty(machine) ? sys : $"{machine} ({sys})";
        }
    }
}
