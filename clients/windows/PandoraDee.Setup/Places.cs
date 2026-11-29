// Where an install puts things: the person's own Programs, Start Menu, desktop and app data folders, and their own
// registry (Apps & Features, starting with Windows). With --sandbox <folder> (for tests), every one of them is inside
// that folder, and the registry entries under one key of their own, so a test never touches the real ones.
using System;
using System.IO;
using Microsoft.Win32;

namespace PandoraDee.Setup
{
    public static class Places
    {
        public static string Sandbox;
        const string SandboxKey = @"Software\AETHER-ENGINEERS\PandoraDee-Sandbox";

        static string Real(Environment.SpecialFolder f) => Environment.GetFolderPath(f);
        static string In(string name) => Path.Combine(Sandbox, name);

        public static string Programs => Sandbox == null ? Real(Environment.SpecialFolder.Programs) : In("Start Menu");
        public static string Desktop => Sandbox == null ? Real(Environment.SpecialFolder.DesktopDirectory) : In("Desktop");
        public static string AppData => Sandbox == null ? Real(Environment.SpecialFolder.ApplicationData) : In("AppData");
        public static string LocalAppData => Sandbox == null ? Real(Environment.SpecialFolder.LocalApplicationData) : In("LocalAppData");

        /// <summary>A registry key of the person's own (HKCU), or its stand-in under the sandbox's key.</summary>
        public static string Key(string path) => Sandbox == null ? path : SandboxKey + "\\" + path;
        public static void DeleteKey(string path) => Registry.CurrentUser.DeleteSubKeyTree(Key(path), false);
        public static RegistryKey Open(string path, bool write) => write ? Registry.CurrentUser.CreateSubKey(Key(path)) : Registry.CurrentUser.OpenSubKey(Key(path));
    }
}
