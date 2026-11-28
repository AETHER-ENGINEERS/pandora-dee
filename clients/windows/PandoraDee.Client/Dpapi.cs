// The device's key, kept safe the Windows way: DPAPI, for this Windows account only, called directly (no package, the
// same on .NET Framework 4.8 and .NET 10). Someone who copies the file to another account or computer can't read it.
using System;
using System.Runtime.InteropServices;
using System.Text;

namespace PandoraDee.Client
{
    public static class Dpapi
    {
        [StructLayout(LayoutKind.Sequential)]
        struct Blob { public int Size; public IntPtr Data; }

        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool CryptProtectData(ref Blob input, string desc, IntPtr entropy, IntPtr reserved, IntPtr prompt, int flags, out Blob output);
        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        static extern bool CryptUnprotectData(ref Blob input, IntPtr desc, IntPtr entropy, IntPtr reserved, IntPtr prompt, int flags, out Blob output);
        [DllImport("kernel32.dll")]
        static extern IntPtr LocalFree(IntPtr mem);
        const int UiForbidden = 0x1;

        static byte[] Run(byte[] data, bool protect)
        {
            var input = new Blob { Size = data.Length, Data = Marshal.AllocHGlobal(Math.Max(1, data.Length)) };
            try
            {
                Marshal.Copy(data, 0, input.Data, data.Length);
                var ok = protect
                    ? CryptProtectData(ref input, "Pandora Dee device key", IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, UiForbidden, out var output)
                    : CryptUnprotectData(ref input, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero, UiForbidden, out output);
                if (!ok) throw new InvalidOperationException("Windows couldn't keep or open the device's key here.");
                try { var r = new byte[output.Size]; Marshal.Copy(output.Data, r, 0, output.Size); return r; }
                finally { LocalFree(output.Data); }
            }
            finally { Marshal.FreeHGlobal(input.Data); }
        }

        public static string Protect(string text) => Convert.ToBase64String(Run(Encoding.UTF8.GetBytes(text ?? ""), true));
        public static string Unprotect(string sealedText)
        {
            if (string.IsNullOrEmpty(sealedText)) return null;
            try { return Encoding.UTF8.GetString(Run(Convert.FromBase64String(sealedText), false)); } catch { return null; }
        }
    }
}
