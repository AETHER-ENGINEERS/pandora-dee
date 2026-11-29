// What setup does once the person says Install, and what its copy beside the window does later: uninstall, and start
// a host it set up. Per user, no admin: the window goes in the person's own Programs folder, its Start Menu and
// desktop shortcuts are theirs, and Apps & Features lists it under their account.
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
using Microsoft.Win32;
using PandoraDee.Client;

namespace PandoraDee.Setup
{
    public static class Installer
    {
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall";
        const string RunKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        public static string HostDir => Path.Combine(Places.LocalAppData, "Pandora Dee", "host");

        // ---------- what this computer has ----------
        /// <summary>Node.js 22 or later, for a new host here: on the PATH, or where its installer puts it. → its path, or null</summary>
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

        /// <summary>Whether the .NET 10 desktop runtime is installed (for the .NET 10 build).</summary>
        public static bool HasNet10Desktop()
        {
            foreach (var root in new[] { Environment.GetEnvironmentVariable("ProgramFiles"), Environment.GetEnvironmentVariable("ProgramW6432") }.Where(p => p != null).Distinct())
            {
                var d = Path.Combine(root, "dotnet", "shared", "Microsoft.WindowsDesktop.App");
                if (Directory.Exists(d) && Directory.GetDirectories(d).Any(x => Path.GetFileName(x).StartsWith("10."))) return true;
            }
            return false;
        }

        // ---------- the install ----------
        public static async Task Install(Choices c, Action<double, string> step, CancellationToken ct)
        {
            c.FillNames();
            var log = new List<string>();
            void Say(double at, string what) { log.Add(what); step(at, what); }
            // Automatic: the .NET 10 build where its runtime is installed; else the .NET Framework 4.8 one, which Windows 10 and 11 have
            var useNet10 = c.Build == Build.Net10 || (c.Build == Build.Auto && HasNet10Desktop());
            var record = new Dictionary<string, object> { ["profile"] = c.Profile, ["appName"] = c.AppName, ["exe"] = c.ExeName + ".exe", ["build"] = useNet10 ? "net10" : "net48", ["keepSettings"] = c.KeepSettingsOnUninstall, ["shortcuts"] = new List<object>(), ["run"] = new List<object>() };

            // 1. her window, under the name chosen for it
            Say(0.05, $"Putting her window in {c.InstallDir}");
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
            // its own copy of setup: the uninstaller (and the starter of a host set up here)
            var me = Path.Combine(c.InstallDir, "Uninstall.exe");
            File.Copy(Assembly.GetExecutingAssembly().Location, me, true);

            // 2. a new host on this computer, when chosen
            if (c.Way == HostWay.New)
            {
                Say(0.25, $"Setting up her home host in {HostDir}");
                Directory.CreateDirectory(HostDir);
                using (var zip = Payload())
                    foreach (var e in zip.Entries.Where(e => e.FullName.StartsWith("host-files/") && e.Name.Length > 0))
                    {
                        var to = Path.Combine(HostDir, e.FullName.Substring("host-files/".Length).Replace('/', '\\'));
                        Directory.CreateDirectory(Path.GetDirectoryName(to)); e.ExtractToFile(to, true);
                    }
                Directory.CreateDirectory(c.NewHome);
                var id = string.IsNullOrEmpty(c.ResidentId) ? "home" : c.ResidentId;
                c.ResidentId = id;
                var args = new List<string> { Path.Combine(HostDir, "host", "main.cjs"), "--root", c.NewHome, "--port", c.NewPort.ToString(), "--id", id, "--name", string.IsNullOrWhiteSpace(c.ResidentName) ? "Her" : c.ResidentName, "--brain", "host" };
                if (c.NewLan) args.Add("--lan");
                File.WriteAllText(Path.Combine(HostDir, "start.json"), Json.Write(J.O("node", c.NodePath, "args", args.Cast<object>().ToList(), "port", c.NewPort)));
                record["host"] = HostDir;
                if (c.NewAtSignIn) { SetRun("Pandora Dee host", $"\"{me}\" --start-host"); ((List<object>)record["run"]).Add("Pandora Dee host"); }
                Say(0.35, "Starting her home host");
                StartHost(HostDir);
                c.HostUrl = $"http://127.0.0.1:{c.NewPort}";
                // the new host shows its PIN in its own log: setup pairs this window with it
                var pin = await WaitForPin(Path.Combine(HostDir, "host.log"), ct);
                if (pin == null) throw new InvalidOperationException("Her new host didn't start (its log is in " + HostDir + "\\host.log).");
                using (var hc = new HostClient(c.HostUrl, id))
                {
                    await hc.Pair(pin, c.Device, ct);
                    c.Token = hc.Token;
                }
                record["hostUrl"] = c.HostUrl;
            }

            // 3. her things (a backup), when the person chose to bring them in now
            if (c.ImportNow && c.ImportConfirmed && File.Exists(c.BackupFile) && !string.IsNullOrEmpty(c.Token))
            {
                Say(0.5, "Bringing her things in (a backup)");
                using (var hc = new HostClient(c.HostUrl, c.ResidentId, c.Token))
                {
                    var id = c.PreviewId;
                    if (id == null) id = J.Str(await hc.PreviewImport(File.ReadAllBytes(c.BackupFile), Path.GetFileName(c.BackupFile), c.BackupPass, ct), "id");
                    var r = await hc.ApplyImport(id, ct);
                    Say(0.6, $"Brought in: {J.Num(r, "added")} new, {J.Num(r, "replaced")} replaced (it can be undone at the Harbor's sea chest)");
                }
            }

            // 4. her window's profile: where she lives, the device's sealed key, the window's options
            Say(0.7, "Keeping this window's place and options");
            var dir = Path.Combine(Places.AppData, "Pandora Dee", c.Profile);
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir, "client.json"), Json.Write(J.O("host", c.HostUrl, "resident", c.ResidentId ?? "", "residentName", c.ResidentName ?? "", "device", c.Device,
                "token", string.IsNullOrEmpty(c.Token) ? "" : Dpapi.Protect(c.Token), "lastChat", "", "options", c.WindowOptions())));
            record["profileDir"] = dir;

            // 5. shortcuts, and starting with Windows
            Say(0.8, "Making her shortcuts");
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

            // 6. Apps & Features: her own entry, so she's uninstalled on her own
            Say(0.9, "Listing it in Apps & Features");
            using (var k = Places.Open(UninstallKey + "\\PandoraDee-" + c.Profile, true))
            {
                k.SetValue("DisplayName", c.AppName); k.SetValue("DisplayIcon", exe); k.SetValue("Publisher", "AETHER-ENGINEERS");
                k.SetValue("DisplayVersion", "0.1.0"); k.SetValue("InstallLocation", c.InstallDir);
                k.SetValue("UninstallString", $"\"{me}\" --uninstall \"{c.Profile}\""); k.SetValue("NoModify", 1); k.SetValue("NoRepair", 1);
                k.SetValue("EstimatedSize", (int)(Directory.GetFiles(c.InstallDir, "*", SearchOption.AllDirectories).Sum(f => new FileInfo(f).Length) / 1024));
            }
            File.WriteAllText(Path.Combine(c.InstallDir, "install.json"), Json.Write(record));
            File.WriteAllLines(Path.Combine(c.InstallDir, "install.log"), log);
            Say(1.0, "Done.");
        }

        public static ZipArchive Payload()
        {
            var s = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip") ?? throw new InvalidOperationException("This setup was built without her window inside it.");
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

        // ---------- a host set up here: started hidden, its words in a log ----------
        public static void StartHost(string hostDir)
        {
            var o = Json.Parse(File.ReadAllText(Path.Combine(hostDir, "start.json")));
            var node = J.Str(o, "node");
            var args = string.Join(" ", J.List(o, "args").Select(a => "\"" + Convert.ToString(a).Replace("\"", "\\\"") + "\""));
            var logFile = Path.Combine(hostDir, "host.log");
            // through cmd, so its words go to the log and it keeps running when setup (or the sign-in starter) is gone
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
                        var text = new StreamReader(f).ReadToEnd();
                        var m = Regex.Match(text, @"PIN for pairing a device: (\d{6})");
                        if (m.Success) return m.Groups[1].Value;
                    }
                }
                catch (IOException) { /* not written yet */ }
            }
            return null;
        }

        // ---------- the uninstall ----------
        /// <summary>Take this window away: its files, shortcuts, starting with Windows, its Apps &amp; Features entry, and (unless
        /// kept) its profile. Her home and her things on the host are never touched. → what was done, in plain words</summary>
        public static string Uninstall(string profile, bool alsoHost)
        {
            var key = UninstallKey + "\\PandoraDee-" + profile;
            string dir;
            using (var k = Places.Open(key, false)) dir = k?.GetValue("InstallLocation") as string;
            if (dir == null || !File.Exists(Path.Combine(dir, "install.json"))) return "There's no window for that resident installed here.";
            var rec = Json.Parse(File.ReadAllText(Path.Combine(dir, "install.json")));
            foreach (var lnk in J.List(rec, "shortcuts").OfType<string>()) { try { File.Delete(lnk); } catch { } }
            using (var r = Places.Open(RunKey, true))
                foreach (var name in J.List(rec, "run").OfType<string>())
                    if (name != "Pandora Dee host" || alsoHost) r.DeleteValue(name, false);
            if (!J.Bool(rec, "keepSettings")) { var pd = J.Str(rec, "profileDir"); if (pd != null && Directory.Exists(pd)) { try { Directory.Delete(pd, true); } catch { } } }
            if (alsoHost && J.Str(rec, "host") != null) StopHost(J.Str(rec, "hostUrl"));
            Registry.CurrentUser.DeleteSubKeyTree(Places.Key(key), false);
            // the folder goes once this program has closed (it runs from inside it)
            Process.Start(new ProcessStartInfo(Environment.GetEnvironmentVariable("ComSpec") ?? "cmd.exe", $"/d /c ping 127.0.0.1 -n 3 > nul & rmdir /s /q \"{dir}\"") { CreateNoWindow = true, UseShellExecute = false });
            var name2 = J.Str(rec, "appName", "her window");
            return alsoHost && J.Str(rec, "host") != null
                ? $"{name2} is uninstalled, and her home host here is stopped and won't start with Windows. Her home folder and everything in it stay where they are."
                : $"{name2} is uninstalled. Her home and her things on the host stay where they are.";
        }

        static void StopHost(string url)
        {
            // the host set up here: its node process, found by its command line
            try
            {
                foreach (var p in Process.GetProcessesByName("node"))
                {
                    try { if (CommandLineOf(p.Id)?.Contains(Path.Combine(HostDir, "host", "main.cjs")) == true) p.Kill(); } catch { }
                }
            }
            catch { }
        }
        static string CommandLineOf(int pid)
        {
            using (var s = new System.Management.ManagementObjectSearcher($"SELECT CommandLine FROM Win32_Process WHERE ProcessId = {pid}"))
                foreach (var o in s.Get()) return o["CommandLine"] as string;
            return null;
        }
    }
}
