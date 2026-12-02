// What Setup does once the person says Install, and what its copies do later: uninstall, and start the host it set up.
// Per user, no admin: the person's own Programs folder, Start Menu, desktop and registry. The host and each window
// have their own Apps & Features entry and their own uninstaller, so each comes and goes on its own.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using PandoraDee.Client;

namespace PandoraDee.Setup
{
    public static class Installer
    {
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall";
        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        const string HostEntry = "PandoraDee-host";
        const string HostRun = "Pandora Dee host";

        // ---------- what this computer has ----------
        /// <summary>Node.js 22 or later, for a host here: on the PATH, or where its installer puts it. → its path, or null</summary>
        public static string FindNode(out string version)
        {
            version = null;
            var places = (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';').Where(p => p.Length > 0).Select(p => Path.Combine(p.Trim('"'), "node.exe"))
                .Concat(new[] { Environment.GetEnvironmentVariable("ProgramFiles"), Environment.GetEnvironmentVariable("ProgramFiles(x86)") }.Where(p => p != null).Select(p => Path.Combine(p, "nodejs", "node.exe")));
            foreach (var p in places.Distinct(StringComparer.OrdinalIgnoreCase))
            {
                if (!File.Exists(p)) continue;
                try
                {
                    var pr = Process.Start(new ProcessStartInfo(p, "--version") { UseShellExecute = false, RedirectStandardOutput = true, CreateNoWindow = true });
                    var v = pr.StandardOutput.ReadToEnd().Trim(); pr.WaitForExit(5000);
                    var m = Regex.Match(v, @"^v(\d+)\.");
                    if (m.Success && int.Parse(m.Groups[1].Value) >= 22) { version = v; return p; }
                }
                catch { /* not that one */ }
            }
            return null;
        }

        /// <summary>Whether the .NET 10 desktop runtime is installed (for the .NET 10 build of her window).</summary>
        public static bool HasNet10Desktop()
        {
            foreach (var root in new[] { Environment.GetEnvironmentVariable("ProgramFiles"), Environment.GetEnvironmentVariable("ProgramW6432") }.Where(p => p != null).Distinct())
            {
                var d = Path.Combine(root, "dotnet", "shared", "Microsoft.WindowsDesktop.App");
                if (Directory.Exists(d) && Directory.GetDirectories(d).Any(x => Path.GetFileName(x).StartsWith("10."))) return true;
            }
            return false;
        }

        /// <summary>Where a host Setup installed here lives (its Apps &amp; Features entry says), or null.</summary>
        public static string InstalledHostDir() { using (var k = Places.Open(UninstallKey + "\\" + HostEntry, false)) return k?.GetValue("InstallLocation") as string; }

        // ---------- the install: the host, then her window ----------
        public static async Task Install(Choices c, Action<double, string> step, CancellationToken ct)
        {
            var log = new List<string>();
            void Say(double at, string what) { log.Add(what); step(at, what); }
            string pin = null;
            if (c.WantsHost) pin = await InstallHost(c, Say, ct);
            if (c.WantsClient)
            {
                // with a new host here, this window is paired by Setup itself, from the PIN in the host's own log
                if (c.WantsHost)
                    using (var hc = new HostClient(c.HostUrl, c.ResidentId)) { await hc.Pair(pin, c.Device, ct); c.Token = hc.Token; }
                await Import(c, Say, ct);
                InstallClient(c, Say, ct);
            }
            else if (c.ImportNow && c.ImportConfirmed)
            {
                // the host alone: Setup pairs for a moment to bring her things in, then unpairs, leaving no device of its own
                using (var hc = new HostClient(c.HostUrl, c.ResidentId)) { await hc.Pair(pin, "Pandora Dee Setup (bringing her things in)", ct); c.Token = hc.Token; }
                await Import(c, Say, ct);
                using (var hc = new HostClient(c.HostUrl, c.ResidentId, c.Token)) { try { await hc.Unpair(ct); } catch { /* the keeper can release it at her jetty */ } }
                c.Token = null;
            }
            // away from home: her windows reach her host over the tailnet (the Harbor's lighthouse shows how); nothing installed here
            if (c.WantsHost)
                Say(0.99, File.Exists(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Tailscale", "tailscale.exe"))
                    ? "Away from home: Tailscale is on this computer. The Harbor's lighthouse shows how her windows reach her through it."
                    : "Away from home: with Tailscale (free for a household, tailscale.com/download) her windows reach her from anywhere. The Harbor's lighthouse shows how.");
            Say(1.0, "Done.");
            var logDir = c.WantsClient ? c.InstallDir : c.HostDirOrDefault;
            try { File.WriteAllLines(Path.Combine(logDir, "install.log"), log); } catch { }
        }

        // ---------- her home host, on this computer ----------
        static async Task<string> InstallHost(Choices c, Action<double, string> Say, CancellationToken ct)
        {
            var dir = c.HostDirOrDefault;
            // a host Setup set up here before stops first: its port and its program are this one's now
            var before = InstalledHostDir();
            if (before != null)
            {
                Say(0.03, "Stopping her home host from before"); StopHost(before);
                // its program elsewhere goes, with its shortcuts and its start (only the program: never her home or its records)
                if (!string.Equals(Path.GetFullPath(before).TrimEnd('\\'), Path.GetFullPath(dir).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase) && File.Exists(Path.Combine(before, "host-install.json")))
                {
                    var old = Json.Parse(File.ReadAllText(Path.Combine(before, "host-install.json")));
                    foreach (var lnk in J.List(old, "shortcuts").OfType<string>()) { try { File.Delete(lnk); } catch { } }
                    using (var r = Places.Open(RunKey, true)) foreach (var name in J.List(old, "run").OfType<string>()) r.DeleteValue(name, false);
                    RemoveLater(before);
                }
            }
            StopHost(dir);
            Say(0.05, $"Putting her home host in {dir}");
            Directory.CreateDirectory(dir);
            using (var zip = Payload())
                foreach (var e in zip.Entries.Where(e => e.FullName.StartsWith("host-files/") && e.Name.Length > 0))
                {
                    ct.ThrowIfCancellationRequested();
                    var to = Path.Combine(dir, e.FullName.Substring("host-files/".Length).Replace('/', '\\'));
                    Directory.CreateDirectory(Path.GetDirectoryName(to)); e.ExtractToFile(to, true);
                }
            var me = Path.Combine(dir, "Uninstall.exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, me, true);
            Directory.CreateDirectory(c.NewHome);
            var id = string.IsNullOrEmpty(c.ResidentId) ? "home" : c.ResidentId;
            c.ResidentId = id;
            var args = new List<object> { Path.Combine(dir, "host", "main.cjs"), "--root", c.NewHome, "--state", c.StateDirOrDefault, "--port", c.NewPort.ToString(), "--id", id, "--name", string.IsNullOrWhiteSpace(c.ResidentName) ? "Her" : c.ResidentName, "--brain", c.Brain, "--nap-grace", c.NapGraceSec.ToString() };
            if (c.Listen == ListenOn.House) args.Add("--lan");
            else if (c.Listen == ListenOn.Address && c.ListenAddress.Trim().Length > 0) { args.Add("--listen"); args.Add(c.ListenAddress.Trim()); }
            if (c.Trust.Trim().Length > 0) { args.Add("--trust"); args.Add(c.Trust.Trim()); }
            if (!c.Find) args.Add("--no-find");
            File.WriteAllText(Path.Combine(dir, "start.json"), Json.Write(J.O("node", c.NodePath, "args", args, "port", c.NewPort)));
            c.HostUrl = $"http://127.0.0.1:{c.NewPort}";
            var record = new Dictionary<string, object> { ["hostUrl"] = c.HostUrl, ["home"] = c.NewHome, ["state"] = c.StateDirOrDefault, ["shortcuts"] = new List<object>(), ["run"] = new List<object>() };

            Say(0.15, "Making the Harbor's shortcuts");
            var harbor = c.HostUrl + "/host/harbor";
            if (c.HarborMenu)
            {
                var folder = Path.Combine(Places.Programs, Choices.FileName(c.MenuFolder)); Directory.CreateDirectory(folder);
                var url = Path.Combine(folder, "The Harbor (her home host).url"); UrlShortcut(url, harbor); ((List<object>)record["shortcuts"]).Add(url);
                var un = Path.Combine(folder, "Uninstall her home host.lnk"); Shortcut(un, me, "--uninstall-host", dir, "Uninstall her home host"); ((List<object>)record["shortcuts"]).Add(un);
            }
            if (c.HarborDesktop) { Directory.CreateDirectory(Places.Desktop); var url = Path.Combine(Places.Desktop, "The Harbor.url"); UrlShortcut(url, harbor); ((List<object>)record["shortcuts"]).Add(url); }
            if (c.NewAtSignIn) { SetRun(HostRun, $"\"{me}\" --start-host \"{dir}\""); ((List<object>)record["run"]).Add(HostRun); }
            using (var k = Places.Open(UninstallKey + "\\" + HostEntry, true))
            {
                k.SetValue("DisplayName", "Pandora Dee home host"); k.SetValue("Publisher", "AETHER-ENGINEERS"); k.SetValue("DisplayVersion", "0.1.0");
                k.SetValue("InstallLocation", dir); k.SetValue("UninstallString", $"\"{me}\" --uninstall-host"); k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1);
            }
            File.WriteAllText(Path.Combine(dir, "host-install.json"), Json.Write(record));

            Say(0.25, "Starting her home host");
            StartHost(dir);
            var pin = await WaitForPin(Path.Combine(dir, "host.log"), ct);
            if (pin == null) throw new InvalidOperationException("Her new host didn't start (its log is in " + Path.Combine(dir, "host.log") + ").");
            Say(0.35, $"Her home host runs at {c.HostUrl}");
            return pin;
        }

        // ---------- her things ----------
        static async Task Import(Choices c, Action<double, string> Say, CancellationToken ct)
        {
            if (!(c.ImportNow && c.ImportConfirmed && File.Exists(c.BackupFile) && !string.IsNullOrEmpty(c.Token))) return;
            Say(0.45, "Bringing her things in (a backup)");
            using (var hc = new HostClient(c.HostUrl, c.ResidentId, c.Token))
            {
                var id = c.PreviewId ?? J.Str(await hc.PreviewImport(File.ReadAllBytes(c.BackupFile), Path.GetFileName(c.BackupFile), c.BackupPass, ct), "id");
                var r = await hc.ApplyImport(id, ct);
                Say(0.55, $"Brought in: {J.Num(r, "added")} new, {J.Num(r, "replaced")} replaced (it can be undone at the Harbor's sea chest)");
            }
        }

        // ---------- her window ----------
        static void InstallClient(Choices c, Action<double, string> Say, CancellationToken ct)
        {
            c.FillNames();
            var useNet10 = c.Build == Build.Net10 || (c.Build == Build.Auto && HasNet10Desktop());
            var record = new Dictionary<string, object> { ["profile"] = c.Profile, ["appName"] = c.AppName, ["exe"] = c.ExeName + ".exe", ["build"] = useNet10 ? "net10" : "net48", ["keepSettings"] = c.KeepSettingsOnUninstall, ["shortcuts"] = new List<object>(), ["run"] = new List<object>() };
            Say(0.6, $"Putting her window in {c.InstallDir}");
            Directory.CreateDirectory(c.InstallDir);
            using (var zip = Payload())
            {
                var from = useNet10 ? "window-net10/" : "window-net48/";
                foreach (var e in zip.Entries.Where(e => e.FullName.StartsWith(from) && e.Name.Length > 0))
                {
                    ct.ThrowIfCancellationRequested();
                    var rel = e.FullName.Substring(from.Length);
                    if (rel.Equals("PandoraDee.exe", StringComparison.OrdinalIgnoreCase)) rel = c.ExeName + ".exe";
                    else if (rel.Equals("PandoraDee.exe.config", StringComparison.OrdinalIgnoreCase)) rel = c.ExeName + ".exe.config";
                    var to = Path.Combine(c.InstallDir, rel.Replace('/', '\\'));
                    Directory.CreateDirectory(Path.GetDirectoryName(to));
                    e.ExtractToFile(to, true);
                }
            }
            var exe = Path.Combine(c.InstallDir, c.ExeName + ".exe");
            var me = Path.Combine(c.InstallDir, "Uninstall.exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, me, true);

            Say(0.75, "Keeping this window's place and options");
            var dir = Path.Combine(Places.AppData, "Pandora Dee", c.Profile);
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir, "client.json"), Json.Write(J.O("host", c.HostUrl, "resident", c.ResidentId ?? "", "residentName", c.ResidentName ?? "", "device", c.Device,
                "token", string.IsNullOrEmpty(c.Token) ? "" : Dpapi.Protect(c.Token), "lastChat", "", "options", c.WindowOptions())));
            record["profileDir"] = dir;

            Say(0.85, "Making her shortcuts");
            var argsLine = $"--profile \"{c.Profile}\"";
            if (c.MenuShortcut)
            {
                var folder = Path.Combine(Places.Programs, Choices.FileName(c.MenuFolder));
                Directory.CreateDirectory(folder);
                var lnk = Path.Combine(folder, Choices.FileName(c.AppName) + ".lnk");
                Shortcut(lnk, exe, argsLine, c.InstallDir, c.AppName); ((List<object>)record["shortcuts"]).Add(lnk);
                var un = Path.Combine(folder, $"Uninstall {Choices.FileName(c.AppName)}.lnk");
                Shortcut(un, me, $"--uninstall \"{c.Profile}\"", c.InstallDir, "Uninstall " + c.AppName); ((List<object>)record["shortcuts"]).Add(un);
            }
            if (c.DesktopShortcut)
            {
                Directory.CreateDirectory(Places.Desktop); var lnk = Path.Combine(Places.Desktop, Choices.FileName(c.AppName) + ".lnk");
                Shortcut(lnk, exe, argsLine, c.InstallDir, c.AppName); ((List<object>)record["shortcuts"]).Add(lnk);
            }
            if (c.StartWithWindows) { SetRun(c.AppName, $"\"{exe}\" {argsLine}"); ((List<object>)record["run"]).Add(c.AppName); }

            Say(0.95, "Listing it in Apps & Features");
            using (var k = Places.Open(UninstallKey + "\\PandoraDee-" + c.Profile, true))
            {
                k.SetValue("DisplayName", c.AppName); k.SetValue("DisplayIcon", exe); k.SetValue("Publisher", "AETHER-ENGINEERS");
                k.SetValue("DisplayVersion", "0.1.0"); k.SetValue("InstallLocation", c.InstallDir);
                k.SetValue("UninstallString", $"\"{me}\" --uninstall \"{c.Profile}\""); k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1);
                k.SetValue("EstimatedSize", (int)(Directory.GetFiles(c.InstallDir, "*", SearchOption.AllDirectories).Sum(f => new FileInfo(f).Length) / 1024));
            }
            File.WriteAllText(Path.Combine(c.InstallDir, "install.json"), Json.Write(record));
        }

        public static ZipArchive Payload()
        {
            var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip") ?? throw new InvalidOperationException("This Setup was built without what it installs inside it.");
            return new ZipArchive(s, ZipArchiveMode.Read);
        }

        static void SetRun(string name, string command) { using (var k = Places.Open(RunKey, true)) k.SetValue(name, command); }

        /// <summary>A shortcut, through Windows' own shell (no package): WScript.Shell, as installers always have.</summary>
        static void Shortcut(string lnk, string target, string args, string workDir, string description)
        {
            var t = Type.GetTypeFromProgID("WScript.Shell");
            var shell = Activator.CreateInstance(t);
            try
            {
                var sc = t.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
                var st = sc.GetType();
                st.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { target });
                st.InvokeMember("Arguments", BindingFlags.SetProperty, null, sc, new object[] { args });
                st.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
                st.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { description });
                st.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { target + ",0" });
                st.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
            }
            finally { System.Runtime.InteropServices.Marshal.ReleaseComObject(shell); }
        }
        /// <summary>A shortcut to a page (the Harbor): an Internet shortcut, which opens in the person's own browser.</summary>
        static void UrlShortcut(string file, string url) => File.WriteAllText(file, "[InternetShortcut]\r\nURL=" + url + "\r\n");

        // ---------- the host set up here: started hidden, its words in a log ----------
        public static void StartHost(string hostDir)
        {
            var o = Json.Parse(File.ReadAllText(Path.Combine(hostDir, "start.json")));
            var node = J.Str(o, "node");
            var args = string.Join(" ", J.List(o, "args").Select(a => "\"" + Convert.ToString(a).Replace("\"", "\\\"") + "\""));
            var logFile = Path.Combine(hostDir, "host.log");
            // (through the shell, hidden: it inherits nothing of Setup's own, so it lives on its own)
            var psi = new ProcessStartInfo(Environment.GetEnvironmentVariable("ComSpec") ?? "cmd.exe", $"/d /c \"\"{node}\" {args} >> \"{logFile}\" 2>&1 < nul\"")
            { UseShellExecute = true, WindowStyle = ProcessWindowStyle.Hidden, WorkingDirectory = hostDir };
            Process.Start(psi);
        }

        static async Task<string> WaitForPin(string logFile, CancellationToken ct)
        {
            var started = File.Exists(logFile) ? new FileInfo(logFile).Length : 0;
            for (var i = 0; i < 120; i++)
            {
                ct.ThrowIfCancellationRequested();
                await Task.Delay(500, ct);
                try
                {
                    using (var f = new FileStream(logFile, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
                    {
                        f.Seek(Math.Min(started, f.Length), SeekOrigin.Begin);
                        var m = Regex.Match(new StreamReader(f).ReadToEnd(), @"PIN for pairing a device: (\d{6})");
                        if (m.Success) return m.Groups[1].Value;
                    }
                }
                catch (IOException) { /* not written yet */ }
            }
            return null;
        }

        // ---------- the uninstalls ----------
        /// <summary>Take her window away: its files, shortcuts, starting with Windows, its Apps &amp; Features entry, and (unless
        /// kept) its profile. Her host, her home and her things are never touched.</summary>
        public static string Uninstall(string profile)
        {
            var key = UninstallKey + "\\PandoraDee-" + profile;
            string dir;
            using (var k = Places.Open(key, false)) dir = k?.GetValue("InstallLocation") as string;
            if (dir == null || !File.Exists(Path.Combine(dir, "install.json"))) return "There's no window for that resident installed here.";
            var rec = Json.Parse(File.ReadAllText(Path.Combine(dir, "install.json")));
            foreach (var lnk in J.List(rec, "shortcuts").OfType<string>()) { try { File.Delete(lnk); } catch { } }
            using (var r = Places.Open(RunKey, true)) foreach (var name in J.List(rec, "run").OfType<string>()) r.DeleteValue(name, false);
            if (!J.Bool(rec, "keepSettings")) { var pd = J.Str(rec, "profileDir"); if (pd != null && Directory.Exists(pd)) { try { Directory.Delete(pd, true); } catch { } } }
            Places.DeleteKey(key);
            RemoveLater(dir);
            return $"{J.Str(rec, "appName", "Her window")} is uninstalled. Her host, her home and her things stay where they are.";
        }

        /// <summary>Take the home host Setup set up here away: it stops, it no longer starts with Windows, and its program goes.
        /// Her home and the host's records (her chats, settings, devices, keys) stay where they are.</summary>
        public static string UninstallHost()
        {
            var dir = InstalledHostDir();
            if (dir == null || !File.Exists(Path.Combine(dir, "host-install.json"))) return "There's no home host installed here by Setup.";
            var rec = Json.Parse(File.ReadAllText(Path.Combine(dir, "host-install.json")));
            StopHost(dir);
            foreach (var lnk in J.List(rec, "shortcuts").OfType<string>()) { try { File.Delete(lnk); } catch { } }
            using (var r = Places.Open(RunKey, true)) foreach (var name in J.List(rec, "run").OfType<string>()) r.DeleteValue(name, false);
            Places.DeleteKey(UninstallKey + "\\" + HostEntry);
            RemoveLater(dir);
            return $"Her home host is stopped and uninstalled. Her home ({J.Str(rec, "home")}) and the host's records ({J.Str(rec, "state")}) stay where they are.";
        }

        /// <summary>A folder goes once this program has closed (it may run from inside it).</summary>
        static void RemoveLater(string dir) =>
            Process.Start(new ProcessStartInfo(Environment.GetEnvironmentVariable("ComSpec") ?? "cmd.exe", $"/d /c ping 127.0.0.1 -n 3 > nul & rmdir /s /q \"{dir}\"") { CreateNoWindow = true, UseShellExecute = false });

        static void StopHost(string dir)
        {
            // the host set up here: its node process, found by its command line (and the shell that started it)
            var main = Path.Combine(dir, "host", "main.cjs");
            try
            {
                using (var s = new System.Management.ManagementObjectSearcher("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name = 'node.exe' OR Name = 'cmd.exe'"))
                    foreach (var o in s.Get())
                        if ((o["CommandLine"] as string)?.IndexOf(main, StringComparison.OrdinalIgnoreCase) >= 0) { try { Process.GetProcessById(Convert.ToInt32(o["ProcessId"])).Kill(); } catch { } }
            }
            catch { }
        }
    }
}
