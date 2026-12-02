using System;
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.IO;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using PandoraDee.Client;

namespace PandoraDee.Window
{
    public partial class MainWindow : System.Windows.Window
    {
        readonly Settings settings;
        readonly string snapshot, sayFirst, showFirst, attachFirst, viewFirst;
        HostClient client;
        CancellationTokenSource watching;
        readonly ObservableCollection<ChatInfo> chats = new ObservableCollection<ChatInfo>();
        string openChat;     // the chat shown (null: a new one, made by the first message)
        Turn turn;           // her turn in it, while she answers
        bool live;

        public MainWindow(Settings s, string snapshot = null, string sayFirst = null, string showFirst = null, string attachFirst = null, string viewFirst = null)
        {
            InitializeComponent();
            settings = s; this.snapshot = snapshot; this.sayFirst = sayFirst; this.showFirst = showFirst; this.attachFirst = attachFirst; this.viewFirst = viewFirst;
            Chats.ItemsSource = chats;
            // what setup chose: her text, how Enter behaves, starting minimized
            FontSize = s.Opt("fontSize", 14.0);
            try { FontFamily = new FontFamily(s.Opt("fontFamily", "Segoe UI")); } catch { }
            if (!s.Opt("enterSends", true)) Input.ToolTip = "Ctrl+Enter sends; Enter starts a new line";
            if (s.Opt("startMinimized", false) && snapshot == null) WindowState = WindowState.Minimized;
            Loaded += async (_, __) => await Start();
            Closed += (_, __) => { StopLending(); if (tray != null) { tray.Visible = false; tray.Dispose(); } watching?.Cancel(); client?.Dispose(); };
        }

        async Task Start()
        {
            if (string.IsNullOrEmpty(settings.Host) || string.IsNullOrEmpty(settings.Token)) { ShowPair(); await Snap(); return; }
            try { client = new HostClient(settings.Host, settings.Resident, settings.Token); }
            catch (Exception e) { ShowPair(e.Message); await Snap(); return; }
            // her host's other addresses (the tailnet's, away from home): kept, learned again, and which one is in use shown
            client.AddAddresses(settings.Addresses);
            client.AddressesLearned += list => Dispatcher.BeginInvoke(new Action(() => { settings.Addresses = list; try { settings.Save(); } catch { } FillAddresses(); }));
            client.AddressChanged += _ => Dispatcher.BeginInvoke(new Action(() => { SetLive(live); FillAddresses(); }));
            _ = Task.Run(async () => { try { await client.Hello(); } catch { } });
            await ShowChats();
            StartLending(); // this computer's tools, if the person lends them
            if (viewFirst == "settings") { ShowView("settings"); FillWindowOptions(); await LoadSettings(); }
            else if (viewFirst == "vault") await ShowVault();
            if (showFirst != null) await OnShow(new Change { Kind = "show", Path = showFirst });
            if (snapshot != null)
            {
                if (attachFirst != null) AddFiles(new[] { attachFirst });
                if (lending != null) await Task.WhenAny(lentOnce.Task, Task.Delay(5000)); // her tools on this computer, offered first
                if (sayFirst != null) { Input.Text = sayFirst; await SendNow(); for (var i = 0; i < 120 && turn != null; i++) await Task.Delay(500); }
                await Snap();
            }
        }

        // ---------- pairing ----------
        void ShowPair(string note = null)
        {
            ChatPanel.Visibility = Visibility.Collapsed; PairPanel.Visibility = Visibility.Visible;
            HostBox.Text = settings.Host; DeviceBox.Text = settings.Device; ResidentBox.Text = settings.Resident; PairNote.Text = note ?? "";
        }

        async void Look_Click(object sender, RoutedEventArgs e)
        {
            PairNote.Text = ""; PairButton.IsEnabled = false;
            try
            {
                using (var c = new HostClient(HostBox.Text, ""))
                {
                    var hello = await c.Hello();
                    ResidentFound.Text = $"{hello.name} is this host's first resident: leave this empty to pair with her, or type another resident's id (her name on the host).";
                    if (string.IsNullOrEmpty(ResidentBox.Text) && !string.IsNullOrEmpty(settings.Resident) && settings.Resident != hello.id) ResidentBox.Text = settings.Resident;
                    PairButton.IsEnabled = true;
                }
            }
            catch (Exception ex) { PairNote.Text = ex.Message; }
        }

        async void Pair_Click(object sender, RoutedEventArgs e)
        {
            PairNote.Text = ""; PairButton.IsEnabled = false;
            var id = (ResidentBox.Text ?? "").Trim().ToLowerInvariant();
            try
            {
                var c = new HostClient(HostBox.Text, id);
                await c.Pair(PinBox.Text, DeviceBox.Text.Trim().Length > 0 ? DeviceBox.Text.Trim() : settings.Device);
                var hello = await c.Hello();
                settings.Host = c.BaseUrl; settings.Resident = id; settings.ResidentName = hello.name; settings.Device = DeviceBox.Text.Trim();
                settings.Token = c.Token; settings.Save();
                client?.Dispose(); client = c;
                PinBox.Text = "";
                await ShowChats();
                StartLending();
            }
            catch (Exception ex) { PairNote.Text = ex.Message; }
            finally { PairButton.IsEnabled = true; }
        }

        // ---------- her chats ----------
        async Task ShowChats()
        {
            PairPanel.Visibility = Visibility.Collapsed; ChatPanel.Visibility = Visibility.Visible;
            Title = $"Pandora Dee · {(settings.ResidentName.Length > 0 ? settings.ResidentName : "her")}";
            HerName.Text = settings.ResidentName.Length > 0 ? settings.ResidentName : "Her chats";
            SetLive(false);
            try
            {
                var hello = await client.Hello();
                if (!hello.paired) { settings.Token = ""; settings.Save(); ShowPair("This window isn't one of hers any more (it was released at her jetty). Pair it again."); return; }
                HerName.Text = hello.name; settings.ResidentName = hello.name; settings.Save();
                if (hello.brain != "host") Note.Text = "Her loop runs in her Atelier right now, so this window can read her chats but not talk with her yet. The keeper can move it to the host at her well in the Harbor.";
            }
            catch (Exception e) { Note.Text = e.Message; }
            await RefreshChats();
            var start = chats.FirstOrDefault(c => c.Id == settings.LastChat);
            if (start != null) Chats.SelectedItem = start; else await Open(null);
            watching?.Cancel(); watching = new CancellationTokenSource();
            var ct = watching.Token;
            _ = Task.Run(() => client.Watch(ch => Dispatcher.BeginInvoke(new Action(async () => await OnChange(ch))), on => Dispatcher.BeginInvoke(new Action(() => SetLive(on))), ct)
                .ContinueWith(t => { if (t.Exception?.InnerException is HostException h && h.Status == 401) Dispatcher.BeginInvoke(new Action(() => { settings.Token = ""; settings.Save(); ShowPair(h.Message); })); }));
        }

        void SetLive(bool on) { live = on; Live.Text = (on ? "● live" : "○ reconnecting…") + Where(); Live.Foreground = (Brush)FindResource(on ? "Accent" : "Dim"); }
        /// <summary>Which of her host's addresses is in use, in words: at home, on the tailnet, …</summary>
        string Where()
        {
            if (client == null || client.Addresses.Count < 2) return "";
            switch (client.Kind) { case "home": return " · at home"; case "tailnet": return " · on the tailnet"; case "this machine": return " · on this computer"; }
            return Uri.TryCreate(client.BaseUrl, UriKind.Absolute, out var u) ? " · at " + u.Host : "";
        }

        async Task RefreshChats()
        {
            try
            {
                var list = await client.Chats();
                var keep = openChat;
                chats.Clear(); foreach (var c in list.OrderByDescending(c => c.Updated)) chats.Add(c);
                if (keep != null) { var sel = chats.FirstOrDefault(c => c.Id == keep); if (sel != null && Chats.SelectedItem != sel) { suppress = true; Chats.SelectedItem = sel; suppress = false; } }
            }
            catch (Exception e) { Note.Text = e.Message; }
        }

        bool suppress;
        async void Chats_SelectionChanged(object sender, System.Windows.Controls.SelectionChangedEventArgs e)
        {
            if (suppress || !(Chats.SelectedItem is ChatInfo c) || c.Id == openChat) return;
            await Open(c.Id);
        }

        async void New_Click(object sender, RoutedEventArgs e) { Chats.SelectedItem = null; await Open(null); Input.Focus(); }

        async Task Open(string id)
        {
            openChat = id; settings.LastChat = id ?? ""; try { settings.Save(); } catch { }
            EndEdit(); EndRename();
            ChatActions.Visibility = id == null ? Visibility.Collapsed : Visibility.Visible;
            if (id == null) { ChatTitle.Text = "A new chat"; Messages.ItemsSource = new List<Msg>(); return; }
            await ShowChat();
        }

        async Task ShowChat()
        {
            if (openChat == null) return;
            try
            {
                var chat = await client.Chat(openChat);
                if (chat == null) { await Open(null); return; }
                ChatTitle.Text = chat.Title; ChatActions.Visibility = Visibility.Visible;
                var items = ChatView.Of(chat, settings.Opt("toolSteps", "folded"), settings.Opt("showThinking", true));
                if (turn != null && turn.Chat == openChat) items.Add(new WorkingMsg { Text = "she's working…" });
                var atEnd = Scroller.VerticalOffset >= Scroller.ScrollableHeight - 40;
                Messages.ItemsSource = items;
                if (atEnd) { Scroller.UpdateLayout(); Scroller.ScrollToEnd(); }
            }
            catch (Exception e) { Note.Text = e.Message; }
        }

        async Task OnChange(Change ch)
        {
            if (ch.Kind == "show") { await OnShow(ch); return; } // a note she shows (open_note)
            if (ch.Kind != "db") return;
            if (ch.Key == "sessions") await RefreshChats();
            if (openChat != null && (ch.Key == "session:" + openChat || ch.Key == "sessions")) await ShowChat();
        }

        // ---------- talking with her ----------
        void Input_PreviewKeyDown(object sender, KeyEventArgs e)
        {
            if (e.Key == Key.V && (Keyboard.Modifiers & ModifierKeys.Control) != 0 && PasteFiles()) { e.Handled = true; return; } // a picture or files pasted: attached
            if (e.Key != Key.Enter) return;
            var send = settings.Opt("enterSends", true) ? (Keyboard.Modifiers & ModifierKeys.Shift) == 0 : (Keyboard.Modifiers & ModifierKeys.Control) != 0;
            if (send) { e.Handled = true; _ = SendNow(); }
        }
        async void Send_Click(object sender, RoutedEventArgs e) => await SendNow();

        async Task SendNow()
        {
            var text = Input.Text.Trim();
            if ((text.Length == 0 && (editAt.HasValue || pending.Count == 0)) || turn != null || client == null) return;
            var at = editAt; // changing one of the person's messages: back to it, and on from there (its files stay with it)
            var files = at.HasValue ? new List<Outgoing>() : pending.Select(f => new Outgoing { Name = f.Name, Type = f.Type, Data = f.Data }).ToList();
            await Go(() => at.HasValue && openChat != null ? client.Edit(openChat, at.Value, text) : client.Say(text, openChat, files), true);
        }

        /// <summary>Start one of her turns (a message, an edit, a retry) and follow it to its end.</summary>
        async Task Go(Func<Task<Turn>> start, bool clearInput)
        {
            if (turn != null || client == null) return;
            Note.Text = ""; SendButton.IsEnabled = false;
            try
            {
                turn = await start();
                if (clearInput) { Input.Text = ""; if (!editAt.HasValue) ClearPending(); }
                EndEdit();
                if (openChat != turn.Chat) { openChat = turn.Chat; settings.LastChat = openChat; try { settings.Save(); } catch { } await RefreshChats(); }
                StopButton.Visibility = Visibility.Visible;
                await ShowChat();
                await Follow(turn.Id);
            }
            catch (Exception ex) { Note.Text = ex.Message; }
            finally { turn = null; SendButton.IsEnabled = true; StopButton.Visibility = Visibility.Collapsed; await ShowChat(); }
        }

        /// <summary>Follow her turn to its end: the stream shows each step when it's live; this asks as well, so a dropped
        /// stream never leaves the window waiting (a long poll, one step at a time).</summary>
        async Task Follow(string id)
        {
            var steps = 0;
            while (true)
            {
                Turn t;
                try { t = await client.TurnNow(id, 25000, steps); }
                catch (HostException e) when (e.Status == 404) { return; }
                catch (Exception e) { Note.Text = e.Message; await Task.Delay(2000); continue; }
                if (t.Steps != steps && !live) await ShowChat();
                steps = t.Steps;
                if (!t.Running) { if (t.State == "failed") Note.Text = t.Error; else if (t.State == "done" && !IsActive && settings.Opt("flashOnReply", true)) Flash(); return; }
            }
        }

        [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO fi);
        [System.Runtime.InteropServices.StructLayout(System.Runtime.InteropServices.LayoutKind.Sequential)]
        struct FLASHWINFO { public uint cbSize; public IntPtr hwnd; public uint dwFlags; public uint uCount; public uint dwTimeout; }
        /// <summary>Her answer came while the window wasn't in front: its taskbar button glows until it's looked at.</summary>
        void Flash()
        {
            var fi = new FLASHWINFO { hwnd = new System.Windows.Interop.WindowInteropHelper(this).Handle, dwFlags = 3 | 12, uCount = 3 };
            fi.cbSize = (uint)System.Runtime.InteropServices.Marshal.SizeOf(fi);
            try { FlashWindowEx(ref fi); } catch { }
        }

        async void Stop_Click(object sender, RoutedEventArgs e)
        {
            if (turn == null) return;
            try { await client.Stop(turn.Id); } catch (Exception ex) { Note.Text = ex.Message; }
        }

        // ---------- --snapshot: draw the window to a picture (checks with no one at the screen) ----------
        async Task Snap()
        {
            if (snapshot == null) return;
            await Task.Delay(600);
            UpdateLayout();
            var dpi = VisualTreeHelper.GetDpi(this);
            var root = (FrameworkElement)Content;
            var rtb = new RenderTargetBitmap((int)(root.ActualWidth * dpi.DpiScaleX), (int)(root.ActualHeight * dpi.DpiScaleY), dpi.PixelsPerInchX, dpi.PixelsPerInchY, PixelFormats.Pbgra32);
            rtb.Render((Visual)Content);
            var enc = new PngBitmapEncoder(); enc.Frames.Add(BitmapFrame.Create(rtb));
            using (var f = File.Create(snapshot)) enc.Save(f);
            Close();
        }
    }
}
