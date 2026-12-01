// The device's key (the token her host gave it when it paired), kept the way each system keeps such things:
//   macOS    the person's login keychain (Security.framework, called directly)
//   Linux    the Secret Service (GNOME Keyring, KWallet…) through `secret-tool`, the key going in on its standard input
//   Windows  DPAPI, as the Windows window does
// Where none of those can be had (no keyring running, a server with no desktop), it's a file only this account can
// read (mode 0600) in the profile's folder, and the window says so. PANDORA_DEE_KEYSTORE=file asks for that file
// (tests, a portable copy). The key itself is never written to a log, a command line or the profile.
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using PandoraDee.Client;

namespace PandoraDee.Desktop
{
    public static class KeyStore
    {
        const string Service = "Pandora Dee";

        static bool ForceFile => Environment.GetEnvironmentVariable("PANDORA_DEE_KEYSTORE") == "file";

        /// <summary>Keep the key for this profile. Returns where it went (and records it in the profile, unsaved).</summary>
        public static string Save(Profile p, string token)
        {
            Forget(p);
            string where = null;
            if (!ForceFile)
            {
                if (RuntimeInformation.IsOSPlatform(OSPlatform.OSX) && Keychain.Set(Account(p), token)) where = "keychain";
                else if (RuntimeInformation.IsOSPlatform(OSPlatform.Linux) && SecretTool.Store(Account(p), token)) where = "secret-service";
                else if (RuntimeInformation.IsOSPlatform(OSPlatform.Windows)) { WriteFile(p, "key.sealed", Dpapi.Protect(token)); where = "dpapi"; }
            }
            if (where == null) { WriteFile(p, "key", token); where = "file"; }
            p.KeyIn = where;
            return where;
        }

        public static string Load(Profile p)
        {
            try
            {
                switch (p.KeyIn)
                {
                    case "keychain": return Keychain.Get(Account(p));
                    case "secret-service": return SecretTool.Lookup(Account(p));
                    case "dpapi": return Dpapi.Unprotect(File.ReadAllText(Path.Combine(p.Dir, "key.sealed")).Trim());
                    case "file": return File.ReadAllText(Path.Combine(p.Dir, "key")).Trim();
                    default: return null;
                }
            }
            catch { return null; }
        }

        /// <summary>Forget the key wherever it was kept.</summary>
        public static void Forget(Profile p)
        {
            try
            {
                if (p.KeyIn == "keychain") Keychain.Delete(Account(p));
                else if (p.KeyIn == "secret-service") SecretTool.Clear(Account(p));
            }
            catch { /* it was gone already */ }
            foreach (var f in new[] { "key", "key.sealed" }) { try { File.Delete(Path.Combine(p.Dir, f)); } catch { } }
            p.KeyIn = "";
        }

        /// <summary>In words, for the window's Settings.</summary>
        public static string Describe(string keyIn) => keyIn switch
        {
            "keychain" => "in your login keychain",
            "secret-service" => "in your keyring (the Secret Service)",
            "dpapi" => "sealed for this Windows account (DPAPI)",
            "file" => "in a file only your account can read (no keyring was running)",
            _ => "not kept (this device isn't paired)",
        };

        static string Account(Profile p) => "profile:" + p.Name + (string.IsNullOrEmpty(Profile.Root()) ? "" : "@" + Hash(Profile.Root()));
        static string Hash(string s)
        {
            using (var h = System.Security.Cryptography.SHA256.Create())
                return BitConverter.ToString(h.ComputeHash(Encoding.UTF8.GetBytes(s))).Replace("-", "").Substring(0, 12).ToLowerInvariant();
        }

        static void WriteFile(Profile p, string name, string text)
        {
            Directory.CreateDirectory(p.Dir);
            var path = Path.Combine(p.Dir, name);
            try { File.Delete(path); } catch { }
            var opts = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
            if (!OperatingSystem.IsWindows()) opts.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite; // never readable by others, not even for a moment
            using (var f = new FileStream(path, opts))
            using (var w = new StreamWriter(f, new UTF8Encoding(false))) w.Write(text);
        }

        // ---- Linux: the Secret Service, through secret-tool (libsecret) ----
        static class SecretTool
        {
            static (int code, string output) Run(string input, params string[] args)
            {
                var psi = new ProcessStartInfo("secret-tool") { RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
                foreach (var a in args) psi.ArgumentList.Add(a);
                using (var p = Process.Start(psi))
                {
                    if (input != null) p.StandardInput.Write(input);
                    p.StandardInput.Close();
                    var output = p.StandardOutput.ReadToEnd();
                    if (!p.WaitForExit(10000)) { try { p.Kill(); } catch { } return (-1, ""); }
                    return (p.ExitCode, output);
                }
            }
            public static bool Store(string account, string token)
            {
                try { return Run(token, "store", "--label=Pandora Dee device key", "service", Service, "account", account).code == 0 && Lookup(account) == token; }
                catch { return false; } // secret-tool isn't there, or no keyring answers
            }
            public static string Lookup(string account)
            {
                var r = Run(null, "lookup", "service", Service, "account", account);
                return r.code == 0 && r.output.Length > 0 ? r.output.Trim() : null;
            }
            public static void Clear(string account) => Run(null, "clear", "service", Service, "account", account);
        }

        // ---- macOS: the login keychain, through Security.framework ----
        static class Keychain
        {
            const string Sec = "/System/Library/Frameworks/Security.framework/Security";
            const string CF = "/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation";
            [DllImport(Sec)] static extern int SecKeychainAddGenericPassword(IntPtr keychain, uint serviceLen, byte[] service, uint accountLen, byte[] account, uint passwordLen, byte[] password, IntPtr itemRef);
            [DllImport(Sec)] static extern int SecKeychainFindGenericPassword(IntPtr keychain, uint serviceLen, byte[] service, uint accountLen, byte[] account, out uint passwordLen, out IntPtr password, out IntPtr itemRef);
            [DllImport(Sec)] static extern int SecKeychainItemFreeContent(IntPtr attrList, IntPtr data);
            [DllImport(Sec)] static extern int SecKeychainItemDelete(IntPtr itemRef);
            [DllImport(CF)] static extern void CFRelease(IntPtr cf);

            static byte[] B(string s) => Encoding.UTF8.GetBytes(s);

            public static bool Set(string account, string token)
            {
                try
                {
                    Delete(account);
                    var s = B(Service); var a = B(account); var t = B(token);
                    return SecKeychainAddGenericPassword(IntPtr.Zero, (uint)s.Length, s, (uint)a.Length, a, (uint)t.Length, t, IntPtr.Zero) == 0 && Get(account) == token;
                }
                catch { return false; } // no keychain to be had (a locked one, or a session with no login keychain)
            }
            public static string Get(string account)
            {
                var s = B(Service); var a = B(account);
                if (SecKeychainFindGenericPassword(IntPtr.Zero, (uint)s.Length, s, (uint)a.Length, a, out var len, out var data, out var item) != 0) return null;
                try { var buf = new byte[len]; Marshal.Copy(data, buf, 0, (int)len); return Encoding.UTF8.GetString(buf); }
                finally { SecKeychainItemFreeContent(IntPtr.Zero, data); if (item != IntPtr.Zero) CFRelease(item); }
            }
            public static void Delete(string account)
            {
                var s = B(Service); var a = B(account);
                if (SecKeychainFindGenericPassword(IntPtr.Zero, (uint)s.Length, s, (uint)a.Length, a, out _, out var data, out var item) != 0) return;
                SecKeychainItemFreeContent(IntPtr.Zero, data);
                if (item != IntPtr.Zero) { SecKeychainItemDelete(item); CFRelease(item); }
            }
        }
    }
}
