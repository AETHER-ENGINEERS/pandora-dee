// This computer's tools, for her loop on the host (host/devices.cjs, host/API.md "A device's own tools"), while this
// window is open and the person lends them (Settings → This window, off until they turn it on). One tool, desktop:
//   notify            a notification on this computer (the notification area): asks no one, it only tells
//   clipboard_write   puts text on the clipboard: asks no one, as her Atelier's phone tool does
//   screenshot        she sees the screen            ┐
//   windows           the titles of the open windows │ each asks the person first, every time,
//   clipboard_read    what's on the clipboard        │ in a dialog that says what she asks for
//   open              a link, in their browser       │
//   pick_file         files they choose to give her  ┘ (kept in her vault, under /attachments/<day>/)
// The screen is sent to her as a picture her model sees (shrunk to 1568 px, as her Atelier sends pictures).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using PandoraDee.Client;

namespace PandoraDee.Window
{
    public partial class MainWindow
    {
        CancellationTokenSource lending;
        readonly TaskCompletionSource<bool> lentOnce = new TaskCompletionSource<bool>(); // the first offer made (for --say)
        System.Windows.Forms.NotifyIcon tray;
        string Whose => settings.ResidentName.Length > 0 ? settings.ResidentName : "She";

        static readonly object DesktopDef = J.O("type", "function", "function", J.O(
            "name", "desktop",
            "description", "This Windows computer of {{PERSON_NAME}}'s, while its window of yours is open. notify: a notification on it (title, body). clipboard_write: put text on its clipboard (text). screenshot: see the screen. windows: the titles of the windows open on it. clipboard_read: what's on its clipboard. open: open a web link in their browser (url). pick_file: ask them to choose files to give you (prompt: what for); they're kept in your vault. All but notify and clipboard_write ask them first, every time.",
            "parameters", J.O("type", "object", "properties", J.O(
                "action", J.O("type", "string", "enum", new List<object> { "notify", "clipboard_write", "screenshot", "windows", "clipboard_read", "open", "pick_file" }),
                "title", J.O("type", "string", "description", "notify: its title"),
                "body", J.O("type", "string", "description", "notify: what it says"),
                "text", J.O("type", "string", "description", "clipboard_write: the text"),
                "url", J.O("type", "string", "description", "open: an http or https link"),
                "prompt", J.O("type", "string", "description", "pick_file: what the files are for, in a few words")),
            "required", new List<object> { "action" })));

        /// <summary>Lend her this computer's tools, if the person said so: offer them, then answer her calls until stopped.</summary>
        void StartLending()
        {
            if (client == null || lending != null || !settings.Opt("lendDesktop", false)) return;
            lending = new CancellationTokenSource(); var ct = lending.Token; var c = client;
            _ = Task.Run(async () =>
            {
                var offered = false; var wait = 1000;
                while (!ct.IsCancellationRequested)
                {
                    try
                    {
                        if (!offered) { await c.OfferTools(new List<object> { DesktopDef }, ct); offered = true; lentOnce.TrySetResult(true); }
                        var call = await c.NextCall(25000, ct);
                        wait = 1000;
                        if (call == null) continue;
                        DeviceAnswer a;
                        try { a = await await Dispatcher.InvokeAsync(() => Run(call)); }
                        catch (Exception e) { a = new DeviceAnswer { Ok = false, Out = e.Message }; }
                        await c.Answer(call.Id, a, ct);
                    }
                    catch (OperationCanceledException) when (ct.IsCancellationRequested) { return; }
                    catch (HostException e) when (e.Status == 409) { offered = false; }
                    catch (Exception) { offered = false; try { await Task.Delay(wait, ct); } catch { return; } wait = Math.Min(wait * 2, 30000); }
                }
            });
        }
        void StopLending()
        {
            if (lending == null) return;
            lending.Cancel(); lending = null;
            var c = client; if (c != null) _ = Task.Run(async () => { try { await c.ByeTools(); } catch { } });
        }

        static string Arg(DeviceCall c, string k) => c.Args.TryGetValue(k, out var v) && v != null ? Convert.ToString(v, System.Globalization.CultureInfo.InvariantCulture) : "";
        /// <summary>The person's yes, asked in a dialog in front of everything, saying what she asks for.</summary>
        bool Ask(string what)
        {
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
            Activate();
            return MessageBox.Show(this, $"{Whose} asks to {what}.\n\nLet her?", "Pandora Dee", MessageBoxButton.YesNo, MessageBoxImage.Question, MessageBoxResult.No) == MessageBoxResult.Yes;
        }
        static DeviceAnswer No(string why) => new DeviceAnswer { Ok = false, Out = why };
        static DeviceAnswer Said(string s) => new DeviceAnswer { Ok = true, Out = s };

        async Task<DeviceAnswer> Run(DeviceCall c)
        {
            var action = Arg(c, "action");
            switch (action)
            {
                case "notify":
                {
                    var title = Arg(c, "title"); var body = Arg(c, "body");
                    if (title.Length == 0 && body.Length == 0) return No("Give the notification a title or some words.");
                    Tray().ShowBalloonTip(10000, (title.Length > 0 ? title : Whose).Substring(0, Math.Min(63, (title.Length > 0 ? title : Whose).Length)), body.Length > 0 ? body.Substring(0, Math.Min(255, body.Length)) : " ", System.Windows.Forms.ToolTipIcon.None);
                    return Said("The notification is shown on this computer.");
                }
                case "clipboard_write":
                {
                    var text = Arg(c, "text"); if (text.Length == 0) return No("Give the text to put on the clipboard.");
                    return await PutOnClipboard(text) ? Said($"Put {text.Length} characters on the clipboard.") : No("Another program is holding the clipboard: try again in a moment.");
                }
                case "clipboard_read":
                {
                    if (!Ask("read what's on your clipboard")) return No("They said no.");
                    // another program may hold the clipboard a moment: a few tries, then plain words
                    for (var i = 0; i < 5; i++)
                    {
                        try
                        {
                            if (Clipboard.ContainsText()) { var t = Clipboard.GetText(); return Said(t.Length > 20000 ? t.Substring(0, 20000) + "\n…(the rest left out)" : t); }
                            if (Clipboard.ContainsImage()) { var img = Clipboard.GetImage(); var a = Said("A picture is on the clipboard."); a.Images.Add((Jpeg(img), "image/jpeg")); return a; }
                            if (Clipboard.ContainsFileDropList()) return Said("Files are on the clipboard: " + string.Join(", ", Clipboard.GetFileDropList().Cast<string>().Select(Path.GetFileName)));
                            return Said("The clipboard is empty.");
                        }
                        catch (COMException) { await Task.Delay(150); }
                    }
                    return No("Another program is holding the clipboard: try again in a moment.");
                }
                case "windows":
                {
                    if (!Ask("see the titles of the windows open on this computer")) return No("They said no.");
                    var titles = OpenWindows();
                    return Said(titles.Count == 0 ? "No windows with titles are open." : string.Join("\n", titles));
                }
                case "screenshot":
                {
                    if (!Ask("see your screen")) return No("They said no.");
                    var was = WindowState; WindowState = WindowState.Minimized; // the screen as it is, not this window over it
                    await Task.Delay(500);
                    string jpeg; int w, h;
                    try { (jpeg, w, h) = Screen(); }
                    finally { WindowState = was == WindowState.Minimized ? WindowState.Minimized : WindowState.Normal; }
                    var a = Said($"The screen ({w}×{h}), as it is now."); a.Images.Add((jpeg, "image/jpeg")); return a;
                }
                case "open":
                {
                    var url = Arg(c, "url");
                    if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || (u.Scheme != "http" && u.Scheme != "https")) return No("Only http and https links.");
                    if (!Ask($"open {u.Host} in your browser\n\n{url}")) return No("They said no.");
                    System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(u.ToString()) { UseShellExecute = true });
                    return Said($"Opened {u} in their browser.");
                }
                case "pick_file":
                {
                    var why = Arg(c, "prompt");
                    var d = new Microsoft.Win32.OpenFileDialog { Multiselect = true, Title = $"{Whose} asks for files{(why.Length > 0 ? ": " + why : "")} (Cancel gives none)" };
                    if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
                    Activate();
                    if (d.ShowDialog(this) != true || d.FileNames.Length == 0) return No("They chose no files.");
                    var a = Said("They gave you: " + string.Join(", ", d.FileNames.Select(Path.GetFileName)));
                    foreach (var f in d.FileNames.Take(FilesMax))
                    {
                        var fi = new FileInfo(f);
                        if (fi.Length > FileMax) { a.Out += $"\n{fi.Name} is over 25 MB, so it was left out."; continue; }
                        a.Files.Add(new Outgoing { Name = fi.Name, Type = TypeOf(fi.Name), Data = File.ReadAllBytes(f) });
                    }
                    return a;
                }
                default: return No($"desktop does notify, clipboard_write, screenshot, windows, clipboard_read, open and pick_file (not \"{action}\").");
            }
        }

        /// <summary>Text onto the clipboard. Windows' clipboard can be held a moment by another program (a clipboard manager,
        /// a remote session), and WPF then throws even when the text went on: so it tries a few times, and counts it done when
        /// the text is there.</summary>
        static async Task<bool> PutOnClipboard(string text)
        {
            for (var i = 0; i < 3; i++)
            {
                // WinForms' own call opens the clipboard with retries of its own (WPF's gives up at once)
                try { System.Windows.Forms.Clipboard.SetDataObject(text, true, 10, 100); return true; }
                catch (Exception e) when (e is COMException || e is System.Runtime.InteropServices.ExternalException)
                {
                    try { if (System.Windows.Forms.Clipboard.GetText() == text) return true; } catch (Exception) { }
                }
                await Task.Delay(200);
            }
            return false;
        }

        System.Windows.Forms.NotifyIcon Tray()
        {
            if (tray != null) return tray;
            System.Drawing.Icon icon = null;
            try { icon = System.Drawing.Icon.ExtractAssociatedIcon(System.Reflection.Assembly.GetEntryAssembly().Location); } catch { }
            tray = new System.Windows.Forms.NotifyIcon { Icon = icon ?? System.Drawing.SystemIcons.Information, Text = "Pandora Dee", Visible = true };
            tray.BalloonTipClicked += (_, __) => { WindowState = WindowState.Normal; Activate(); };
            return tray;
        }

        // ---------- the screen, its windows ----------
        [DllImport("user32.dll")] static extern int GetSystemMetrics(int i);
        [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
        [DllImport("user32.dll")] static extern IntPtr GetWindowDC(IntPtr h);
        [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc);
        [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleBitmap(IntPtr dc, int w, int h);
        [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
        [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr dst, int x, int y, int w, int h, IntPtr src, int sx, int sy, int rop);
        [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
        [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
        delegate bool EnumProc(IntPtr h, IntPtr l);
        [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
        [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
        [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);

        /// <summary>The whole screen (every monitor), shrunk to 1568 px at most, as JPEG in base64.</summary>
        static (string jpeg, int w, int h) Screen()
        {
            int x = GetSystemMetrics(76), y = GetSystemMetrics(77), w = GetSystemMetrics(78), h = GetSystemMetrics(79);
            var src = GetWindowDC(GetDesktopWindow()); var dc = CreateCompatibleDC(src); var bmp = CreateCompatibleBitmap(src, w, h);
            try
            {
                var old = SelectObject(dc, bmp);
                BitBlt(dc, 0, 0, w, h, src, x, y, 0x00CC0020 | 0x40000000); // SRCCOPY | CAPTUREBLT
                SelectObject(dc, old);
                var img = Imaging.CreateBitmapSourceFromHBitmap(bmp, IntPtr.Zero, Int32Rect.Empty, BitmapSizeOptions.FromEmptyOptions());
                return (Jpeg(img), w, h);
            }
            finally { DeleteObject(bmp); DeleteDC(dc); ReleaseDC(GetDesktopWindow(), src); }
        }
        static string Jpeg(BitmapSource img, int max = 1568)
        {
            var k = Math.Min(1.0, (double)max / Math.Max(img.PixelWidth, img.PixelHeight));
            BitmapSource b = k < 1 ? new TransformedBitmap(img, new ScaleTransform(k, k)) : img;
            var enc = new JpegBitmapEncoder { QualityLevel = 85 }; enc.Frames.Add(BitmapFrame.Create(b));
            using (var ms = new MemoryStream()) { enc.Save(ms); return Convert.ToBase64String(ms.ToArray()); }
        }
        /// <summary>The titles of the visible windows (not tool windows), this one left out.</summary>
        List<string> OpenWindows()
        {
            var me = new WindowInteropHelper(this).Handle; var list = new List<string>();
            EnumWindows((hw, _) =>
            {
                if (hw == me || !IsWindowVisible(hw) || (GetWindowLong(hw, -20) & 0x80) != 0) return true; // WS_EX_TOOLWINDOW
                var sb = new StringBuilder(512); if (GetWindowText(hw, sb, sb.Capacity) > 0) { var t = sb.ToString().Trim(); if (t.Length > 0 && t != "Program Manager") list.Add(t); }
                return list.Count < 200;
            }, IntPtr.Zero);
            return list.Distinct().ToList();
        }
    }
}
