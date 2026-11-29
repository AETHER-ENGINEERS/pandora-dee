// Everything the person chooses, page by page, before anything is installed.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using PandoraDee.Client;

namespace PandoraDee.Setup
{
    public enum HostWay { Found, New, Typed }
    public enum Build { Auto, Net48, Net10 }

    public sealed class Choices
    {
        // ---- her host ----
        public HostWay Way = HostWay.Found;
        public string HostUrl = "";
        public FoundHost Found;
        // a new host on this computer
        public string NodePath;
        public string NewHome = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Pandora Dee", "her home");
        public int NewPort = 8741;
        public bool NewLan = false;
        public bool NewAtSignIn = true;

        // ---- whom it's for ----
        public string ResidentId = "";      // empty: the host's first resident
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
        public string PreviewText = "";
        public bool ImportConfirmed;

        // ---- names ----
        public string AppName = "";        // the shortcut's text, Apps & Features' name
        public string ExeName = "";        // the program's file name, and so its process name
        public string MenuFolder = "Pandora Dee";

        // ---- where and how ----
        public string InstallDir = "";
        public Build Build = Build.Auto;
        public bool MenuShortcut = true, DesktopShortcut = true, StartWithWindows = false, StartMinimized = false;
        public bool KeepSettingsOnUninstall = false;

        // ---- her window ----
        public string Accent = "#BD72F3";
        public double FontSize = 14;
        public string FontFamily = "Segoe UI";
        public bool EnterSends = true;
        public string ToolSteps = "folded";
        public bool ShowThinking = true, FlashOnReply = true, RememberLastChat = true;

        // ---- afterwards ----
        public bool OpenNow = true, OpenHarbor = false;

        /// <summary>Her id, made safe for a file or process name.</summary>
        public string Profile => string.IsNullOrEmpty(ResidentId) ? (Found?.Residents.FirstOrDefault().id ?? "home") : ResidentId;
        /// <summary>A name as a file or folder name: only what Windows forbids there is left out (her name keeps its · and its brackets).</summary>
        public static string FileName(string s) => new string((s ?? "").Where(ch => Array.IndexOf(Path.GetInvalidFileNameChars(), ch) < 0).ToArray()).Trim().TrimEnd('.');
        public static string Safe(string s) => new string((s ?? "").Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_' || c == '.' || c == ' ').ToArray()).Trim();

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
