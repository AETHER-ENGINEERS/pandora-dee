// This computer's tools, for her loop on the host (host/devices.cjs, host/API.md "A device's own tools"), while this
// window is open and the person lends them (Settings → This window, off until they turn it on). The same desktop tool
// her Windows window lends, on Linux and macOS:
//   notify            a notification on this computer: asks no one, it only tells
//   clipboard_write   puts text on the clipboard: asks no one, as her Atelier's phone tool does
//   screenshot        she sees the screen            ┐
//   windows           the titles of the open windows │ each asks the person first, every time,
//   clipboard_read    what's on the clipboard        │ in a dialog that says what she asks for
//   open              a link, in their browser       │
//   pick_file         files they choose to give her  ┘ (kept in her vault, under /attachments/<day>/)
// What it uses is what the system has: notify-send, xdg-open, wmctrl and a screenshot tool (grim, gnome-screenshot,
// spectacle, scrot or ImageMagick's import) on Linux; osascript, open and screencapture on macOS. Without one, the
// action says which to install. The screen goes to her as a picture her model sees (shrunk to 1568 px).
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Input.Platform;
using Avalonia.Media.Imaging;
using Avalonia.Platform.Storage;
using Avalonia.Threading;
using PandoraDee.Client;

namespace PandoraDee.Desktop
{
    public sealed partial class MainWindow
    {
        CancellationTokenSource lending;
        const long FileMax = 25L * 1024 * 1024; const int FilesMax = 10;
        string Whose => string.IsNullOrEmpty(profile.ResidentName) ? "She" : profile.ResidentName;
        static bool Mac => RuntimeInformation.IsOSPlatform(OSPlatform.OSX);
        static string Kind => Mac ? "macOS" : "Linux";

        static object DesktopDef => J.O("type", "function", "function", J.O(
            "name", "desktop",
            "description", $"This {Kind} computer of {{{{PERSON_NAME}}}}'s, while its window of yours is open. notify: a notification on it (title, body). clipboard_write: put text on its clipboard (text). screenshot: see the screen. windows: the titles of the windows open on it. clipboard_read: what's on its clipboard. open: open a web link in their browser (url). pick_file: ask them to choose files to give you (prompt: what for); they're kept in your vault. All but notify and clipboard_write ask them first, every time.",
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
            if (client == null || lending != null || !profile.LendDesktop) return;
            lending = new CancellationTokenSource(); var ct = lending.Token; var c = client;
            _ = Task.Run(async () =>
            {
                var offered = false; var wait = 1000;
                while (!ct.IsCancellationRequested)
                {
                    try
                    {
                        if (!offered) { await c.OfferTools(new List<object> { DesktopDef }, ct); offered = true; }
                        var call = await c.NextCall(25000, ct);
                        wait = 1000;
                        if (call == null) continue;
                        DeviceAnswer a;
                        try { a = await Dispatcher.UIThread.InvokeAsync(() => Run(call)); }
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
        /// <summary>The person's yes, asked in a dialog in front of this window, saying what she asks for.</summary>
        async Task<bool> Ask(string what)
        {
            if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
            Activate();
            return await Ui.Confirm(this, $"{Whose} asks to {what}.\n\nLet her?", "Let her");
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
                    if (title.Length == 0) title = Whose;
                    title = title.Substring(0, Math.Min(120, title.Length)); body = body.Substring(0, Math.Min(500, body.Length));
                    var shown = Mac
                        ? await Exec("osascript", "-e", $"display notification {AppleText(body)} with title {AppleText(title)}") != null
                        : await Exec("notify-send", "-a", "Pandora Dee", title, body) != null;
                    if (!shown) { Say($"{title}: {body}"); return Said(Mac ? "Shown in this window's status line (the notification couldn't be shown)." : "Shown in this window's status line (notify-send isn't installed: it's in libnotify-bin)."); }
                    return Said("The notification is shown on this computer.");
                }
                case "clipboard_write":
                {
                    var text = Arg(c, "text"); if (text.Length == 0) return No("Give the text to put on the clipboard.");
                    var cb = Clipboard; if (cb == null) return No("This window can't reach the clipboard.");
                    await cb.SetTextAsync(text);
                    return Said($"Put {text.Length} characters on the clipboard.");
                }
                case "clipboard_read":
                {
                    if (!await Ask("read what's on your clipboard")) return No("They said no.");
                    var cb = Clipboard; if (cb == null) return No("This window can't reach the clipboard.");
                    var t = await cb.TryGetTextAsync();
                    if (!string.IsNullOrEmpty(t)) return Said(t.Length > 20000 ? t.Substring(0, 20000) + "\n…(the rest left out)" : t);
                    using (var bmp = await cb.TryGetBitmapAsync())
                        if (bmp != null) { var a = Said("A picture is on the clipboard."); a.Images.Add((Png(bmp), "image/png")); return a; }
                    var items = await cb.TryGetFilesAsync();
                    var names = items?.Select(f => f.Name).ToList();
                    if (names != null && names.Count > 0) return Said("Files are on the clipboard: " + string.Join(", ", names));
                    return Said("The clipboard is empty.");
                }
                case "windows":
                {
                    if (!await Ask("see the titles of the windows open on this computer")) return No("They said no.");
                    var titles = await OpenWindows();
                    if (titles == null) return No(Mac ? "The window titles couldn't be read (macOS asks for Accessibility permission for this app the first time)." : "Reading window titles needs wmctrl (install the wmctrl package); on Wayland only some desktops allow it.");
                    return Said(titles.Count == 0 ? "No windows with titles are open." : string.Join("\n", titles));
                }
                case "screenshot":
                {
                    if (!await Ask("see your screen")) return No("They said no.");
                    var was = WindowState; WindowState = WindowState.Minimized; // the screen as it is, not this window over it
                    await Task.Delay(600);
                    byte[] png;
                    try { png = await Screen(); }
                    finally { WindowState = was == WindowState.Minimized ? WindowState.Minimized : WindowState.Normal; }
                    if (png == null) return No(Mac ? "The screen couldn't be captured (macOS asks for Screen Recording permission for this app the first time)." : "The screen couldn't be captured: install one of grim (Wayland), gnome-screenshot, spectacle, scrot or ImageMagick.");
                    using (var ms = new MemoryStream(png))
                    using (var bmp = Bitmap.DecodeToWidth(ms, 1568))
                    {
                        var a = Said($"The screen, as it is now."); a.Images.Add((Png(bmp), "image/png")); return a;
                    }
                }
                case "open":
                {
                    var url = Arg(c, "url");
                    if (!Uri.TryCreate(url, UriKind.Absolute, out var u) || (u.Scheme != "http" && u.Scheme != "https")) return No("Only http and https links.");
                    if (!await Ask($"open {u.Host} in your browser\n\n{url}")) return No("They said no.");
                    var opened = await Exec(Mac ? "open" : "xdg-open", u.ToString()) != null;
                    return opened ? Said($"Opened {u} in their browser.") : No(Mac ? "The link couldn't be opened." : "The link couldn't be opened (xdg-open isn't installed: it's in xdg-utils).");
                }
                case "pick_file":
                {
                    var why = Arg(c, "prompt");
                    if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
                    Activate();
                    var picked = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions { AllowMultiple = true, Title = $"{Whose} asks for files{(why.Length > 0 ? ": " + why : "")} (Cancel gives none)" });
                    if (picked == null || picked.Count == 0) return No("They chose no files.");
                    var a = Said("They gave you: " + string.Join(", ", picked.Select(f => f.Name)));
                    foreach (var f in picked.Take(FilesMax))
                    {
                        using (var s = await f.OpenReadAsync())
                        {
                            if (s.Length > FileMax) { a.Out += $"\n{f.Name} is over 25 MB, so it was left out."; continue; }
                            var ms = new MemoryStream(); await s.CopyToAsync(ms);
                            a.Files.Add(new Outgoing { Name = f.Name, Type = "", Data = ms.ToArray() });
                        }
                    }
                    return a;
                }
                default: return No($"desktop does notify, clipboard_write, screenshot, windows, clipboard_read, open and pick_file (not \"{action}\").");
            }
        }

        static string Png(Bitmap bmp) { using (var ms = new MemoryStream()) { bmp.Save(ms); return Convert.ToBase64String(ms.ToArray()); } }
        /// <summary>A string as AppleScript writes one.</summary>
        static string AppleText(string s) => "\"" + (s ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";

        /// <summary>Run a program with its arguments as given (no shell): its output, or null when it isn't there or failed.</summary>
        static async Task<string> Exec(string file, params string[] args)
        {
            try
            {
                var psi = new ProcessStartInfo(file) { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
                foreach (var a in args) psi.ArgumentList.Add(a);
                using (var p = Process.Start(psi))
                {
                    if (p == null) return null;
                    var outTask = p.StandardOutput.ReadToEndAsync(); var errTask = p.StandardError.ReadToEndAsync();
                    using (var cts = new CancellationTokenSource(TimeSpan.FromSeconds(20)))
                    {
                        try { await p.WaitForExitAsync(cts.Token); }
                        catch (OperationCanceledException) { try { p.Kill(true); } catch { } return null; }
                    }
                    var o = await outTask; await errTask;
                    return p.ExitCode == 0 ? o : null;
                }
            }
            catch { return null; } // not installed
        }

        /// <summary>The whole screen as PNG bytes, from the system's own screenshot tool; null when none could.</summary>
        static async Task<byte[]> Screen()
        {
            var file = Path.Combine(Path.GetTempPath(), $"pandora-dee-screen-{Guid.NewGuid():N}.png");
            try
            {
                var tries = Mac
                    ? new List<string[]> { new[] { "screencapture", "-x", "-t", "png", file } }
                    : new List<string[]>
                    {
                        new[] { "grim", file },
                        new[] { "gnome-screenshot", "-f", file },
                        new[] { "spectacle", "-b", "-n", "-f", "-o", file },
                        new[] { "scrot", "-o", file },
                        new[] { "import", "-window", "root", file },
                    };
                foreach (var t in tries)
                {
                    if (await Exec(t[0], t.Skip(1).ToArray()) != null && File.Exists(file) && new FileInfo(file).Length > 0) return await File.ReadAllBytesAsync(file);
                }
                return null;
            }
            finally { try { File.Delete(file); } catch { } }
        }

        /// <summary>The titles of the open windows, this one left out; null when the system's tool isn't there.</summary>
        async Task<List<string>> OpenWindows()
        {
            string raw;
            if (Mac)
            {
                raw = await Exec("osascript", "-e", "set out to \"\"\ntell application \"System Events\"\nrepeat with p in (every process whose visible is true)\nrepeat with w in (every window of p)\nset out to out & (name of p) & \" — \" & (name of w) & linefeed\nend repeat\nend repeat\nend tell\nreturn out");
                if (raw == null) return null;
            }
            else
            {
                raw = await Exec("wmctrl", "-l");
                if (raw == null) return null;
                // "0x01e00007  0 host-name Title words": the title is what follows the third column
                raw = string.Join("\n", raw.Split('\n').Select(l => { var p = l.Split((char[])null, 4, StringSplitOptions.RemoveEmptyEntries); return p.Length == 4 ? p[3] : ""; }));
            }
            var me = Title ?? "";
            return raw.Split('\n').Select(t => t.Trim()).Where(t => t.Length > 0 && t != me && !t.EndsWith(" — " + me)).Distinct().Take(200).ToList();
        }
    }
}
