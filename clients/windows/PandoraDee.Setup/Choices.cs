// Everything the person chooses, page by page, before anything is installed.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using PandoraDee.Client;

namespace PandoraDee.Setup
{
    /// <summary>What this Setup installs: the home host, the host and her window, or her window for a host elsewhere.</summary>
    public enum Mode { Both, Host, Client }
    public enum HostWay { Found, Typed }
    public enum Build { Auto, Net48, Net10 }
    public enum ListenOn { ThisComputer, House, Address }

    public sealed class Choices
    {
        public Mode Mode = Mode.Both;
        public bool WantsHost => Mode != Mode.Client;
        public bool WantsClient => Mode != Mode.Host;

        // ---- a host elsewhere (her window only) ----
        public HostWay Way = HostWay.Found;
        public string HostUrl = "";
        public FoundHost Found;

        // ---- her new home host, on this computer ----
        public string NodePath;
        public string NewHome = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Pandora Dee", "her home");
        public string StateDir = "";        // where the host keeps its records: empty, beside her home ("<home> (host)")
        public string HostInstallDir = "";  // where the host's program goes: empty, Places.LocalAppData\Pandora Dee\host
        public int NewPort = 8741;
        public ListenOn Listen = ListenOn.ThisComputer;
        public string ListenAddress = "";
        public string Trust = "";           // more ranges counted as the house's own network
        public string Brain = "host";       // her loop on the host (clients talk with her there) or in her Atelier
        public int NapGraceSec = 60;
        public bool Find = true, NewAtSignIn = true, HarborMenu = true, HarborDesktop = false;

        // ---- whom it's for ----
        public string ResidentId = "";
        public string ResidentName = "";

        // ---- pairing ----
        public string Device = Environment.MachineName.Length > 0 ? $"{Environment.MachineName} (Windows)" : "Windows";
        public string Token;               // the device's key, once paired (never written anywhere but her sealed profile)
        public bool PairLater;

        // ---- her things (a backup) ----
        public bool ImportNow;
        public string BackupFile = "";
        public string BackupPass = "";
        public string PreviewId;
        public bool ImportConfirmed;

        // ---- her window: names ----
        public string AppName = "";        // the shortcut's text, Apps & Features' name
        public string ExeName = "";        // the program's file name, and so its process name
        public string MenuFolder = "Pandora Dee";

        // ---- her window: where and how ----
        public string InstallDir = "";
        public Build Build = Build.Auto;
        public bool MenuShortcut = true, DesktopShortcut = true, StartWithWindows = false, StartMinimized = false;
        public bool KeepSettingsOnUninstall = false;

        // ---- her window: how it looks and behaves ----
        public string Accent = "#BD72F3";
        public double FontSize = 14;
        public string FontFamily = "Segoe UI";
        public bool EnterSends = true;
        public string ToolSteps = "folded";
        public bool ShowThinking = true, FlashOnReply = true, RememberLastChat = true;

        // ---- afterwards ----
        public bool OpenNow = true, OpenHarbor = true;

        public string Profile => string.IsNullOrEmpty(ResidentId) ? (Found?.Residents.FirstOrDefault().id ?? "home") : ResidentId;
        /// <summary>A name as a file or folder name: only what Windows forbids there is left out (her name keeps its · and its brackets).</summary>
        public static string FileName(string s) => new string((s ?? "").Where(ch => Array.IndexOf(Path.GetInvalidFileNameChars(), ch) < 0).ToArray()).Trim().TrimEnd('.');
        public static string Safe(string s) => new string((s ?? "").Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_' || c == '.' || c == ' ').ToArray()).Trim();

        public string StateDirOrDefault => string.IsNullOrWhiteSpace(StateDir) ? NewHome.TrimEnd('\\', '/') + " (host)" : StateDir;
        public string HostDirOrDefault => string.IsNullOrWhiteSpace(HostInstallDir) ? Path.Combine(Places.LocalAppData, "Pandora Dee", "host") : HostInstallDir;

        public void FillNames()
        {
            var name = string.IsNullOrWhiteSpace(ResidentName) ? "her" : ResidentName.Trim();
            if (string.IsNullOrWhiteSpace(AppName)) AppName = $"Pandora Dee · {name}";
            if (string.IsNullOrWhiteSpace(ExeName)) ExeName = "PandoraDee-" + Safe(Profile).Replace(' ', '-');
            if (string.IsNullOrWhiteSpace(InstallDir)) InstallDir = Path.Combine(Places.LocalAppData, "Programs", "Pandora Dee", Safe(Profile));
        }

        /// <summary>The window's own options, as its profile keeps them (PandoraDee.Window: Settings.Options).</summary>
        public Dictionary<string, object> WindowOptions() => new Dictionary<string, object>
        {
            ["accent"] = Accent, ["fontSize"] = FontSize, ["fontFamily"] = FontFamily, ["enterSends"] = EnterSends, ["toolSteps"] = ToolSteps,
            ["showThinking"] = ShowThinking, ["startMinimized"] = StartMinimized, ["flashOnReply"] = FlashOnReply, ["rememberLastChat"] = RememberLastChat,
        };
    }
}
