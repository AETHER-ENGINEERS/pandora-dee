// Her window: pairing first (when this profile has no key), then her chats, her vault and her settings, live from her
// host's stream. The parts are in MainWindow.Chats.cs, MainWindow.Vault.cs and MainWindow.Settings.cs.
using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Controls.Shapes;
using Avalonia.Media.Imaging;
using Avalonia.Threading;
using PandoraDee.Client;

namespace PandoraDee.Desktop
{
    public sealed partial class MainWindow : Window
    {
        readonly Profile profile;
        HostClient client;
        CancellationTokenSource watching;
        readonly TextBlock herName = Ui.Text("Pandora Dee", 18, FontWeight.SemiBold);
        readonly Ellipse liveDot = new Ellipse { Width = 9, Height = 9, Fill = Brushes.Gray, VerticalAlignment = VerticalAlignment.Center };
        readonly TextBlock status = Ui.Text("", 12, opacity: 0.75);
        readonly ContentControl body = new ContentControl();
        TabControl tabs;

        public MainWindow(Profile p)
        {
            profile = p;
            Title = "Pandora Dee";
            Width = 1060; Height = 720; MinWidth = 640; MinHeight = 420;
            var host = Program.Opt("host"); var resident = Program.Opt("resident");
            if (!string.IsNullOrEmpty(host) && host != profile.Host) { profile.Host = host; profile.Resident = resident ?? ""; KeyStore.Forget(profile); }
            else if (resident != null && resident != profile.Resident) { profile.Resident = resident; KeyStore.Forget(profile); }

            var top = new DockPanel { Margin = new Thickness(14, 10, 14, 6) };
            var who = Ui.Row(liveDot, herName);
            ToolTip.SetTip(liveDot, "Grey: not connected. Violet: live with her host.");
            DockPanel.SetDock(who, Dock.Left); top.Children.Add(who);
            status.VerticalAlignment = VerticalAlignment.Center; status.HorizontalAlignment = HorizontalAlignment.Right; status.TextAlignment = TextAlignment.Right;
            top.Children.Add(status);
            var all = new DockPanel();
            DockPanel.SetDock(top, Dock.Top); all.Children.Add(top);
            all.Children.Add(body);
            Content = all;

            Opened += async (_, __) => await Start();
            Closing += (_, __) => { watching?.Cancel(); lending?.Cancel(); lending = null; try { client?.ByeTools().Wait(1500); } catch { } };
        }

        public void Say(string words) => status.Text = words ?? "";
        /// <summary>Which of her host's addresses is in use, in words: at home, on the tailnet, …</summary>
        string Where()
        {
            if (client == null) return "";
            switch (client.Kind) { case "home": return "at home"; case "tailnet": return "on the tailnet"; case "this machine": return "on this computer"; }
            return Uri.TryCreate(client.BaseUrl, UriKind.Absolute, out var u) ? "at " + u.Host : "";
        }

        async Task Start()
        {
            client?.Dispose();
            client = Talk.Connect(profile);
            if (client == null) { ShowPairing(); await Snapshot(); return; }
            // which of her host's addresses is in use: said when it changes (away from home, and home again)
            client.AddressChanged += _ => Dispatcher.UIThread.Post(() => Say("Talking with her " + Where() + " now."));
            try
            {
                var hello = await client.Hello();
                if (!hello.paired) { KeyStore.Forget(profile); profile.Save(); client.Dispose(); client = null; ShowPairing("Her host doesn't know this device any more: pair it again."); await Snapshot(); return; }
                profile.ResidentName = hello.name ?? profile.ResidentName; profile.Save();
            }
            catch (HostException e) { Say(e.Message + " Showing what's here when it answers."); }
            ShowHer();
            await LoadChats(profile.ReopenLastChat ? profile.LastChat : null);
            Watch();
            StartLending();
            await Snapshot();
        }

        void ShowHer()
        {
            herName.Text = string.IsNullOrEmpty(profile.ResidentName) ? "Pandora Dee" : profile.ResidentName;
            Title = herName.Text + " · Pandora Dee";
            tabs = new TabControl { Margin = new Thickness(8, 0, 8, 8) };
            tabs.Items.Add(new TabItem { Header = "Chats", Content = BuildChats() });
            tabs.Items.Add(new TabItem { Header = "Vault", Content = BuildVault() });
            tabs.Items.Add(new TabItem { Header = "Settings", Content = BuildSettings() });
            tabs.SelectionChanged += async (_, __) =>
            {
                if (tabs.SelectedIndex == 1 && vaultList.ItemCount == 0) await OpenFolder(vaultPath);
                if (tabs.SelectedIndex == 2) await LoadSettings();
            };
            body.Content = tabs;
        }

        // ---------- the live stream ----------
        void Watch()
        {
            watching?.Cancel();
            watching = new CancellationTokenSource();
            var ct = watching.Token; var c = client;
            Task.Run(async () =>
            {
                try
                {
                    await c.Watch(ch => Dispatcher.UIThread.Post(() => OnChange(ch)),
                        live => Dispatcher.UIThread.Post(() => liveDot.Fill = live ? new SolidColorBrush(App.Violet) : Brushes.Gray), ct);
                }
                catch (HostException e) when (e.Status == 401)
                {
                    Dispatcher.UIThread.Post(() => { KeyStore.Forget(profile); profile.Save(); ShowPairing(e.Message); });
                }
                catch { /* closed */ }
            });
        }

        async void OnChange(Change ch)
        {
            try
            {
                if (ch.Kind == "db" && ch.Key == "sessions") { await LoadChats(currentChat); return; }
                if (ch.Kind == "db" && currentChat != null && ch.Key == "session:" + currentChat) { await ShowChat(currentChat, keepScroll: true); return; }
                if (ch.Kind == "db" && ch.Key != null && ch.Key.StartsWith("session:")) { await LoadChats(currentChat); return; }
                if (ch.Kind == "show" && !string.IsNullOrEmpty(ch.Path))
                {
                    tabs.SelectedIndex = 1;
                    await OpenNote(ch.Path, ch.Mode == "edit");
                    Activate();
                }
            }
            catch (HostException e) { Say(e.Message); }
        }

        // ---------- pairing ----------
        void ShowPairing(string why = null)
        {
            watching?.Cancel();
            herName.Text = "Pandora Dee"; Title = "Pandora Dee";
            var address = Ui.Box("her host's address, like http://the-host:8741", profile.Host);
            var resident = Ui.Box("her id on that host (empty for its first resident)", profile.Resident);
            var pin = Ui.Box("the six-digit PIN her host shows"); pin.MaxLength = 6;
            var device = Ui.Box("this device's name, as her host lists it", string.IsNullOrEmpty(profile.Device) ? Profile.DefaultDevice() : profile.Device);
            var found = new ListBox { MaxHeight = 180, IsVisible = false };
            var said = Ui.Text(why ?? "", opacity: 0.85);
            Button pair = null;
            pair = Ui.Btn("Pair", async () =>
            {
                pair.IsEnabled = false; said.Text = "Pairing…";
                try
                {
                    var where = await Talk.Pair(profile, address.Text, resident.Text, pin.Text, device.Text);
                    said.Text = ""; Say("Paired. Its key is kept " + KeyStore.Describe(where) + ".");
                    await Start();
                }
                catch (Exception e) when (e is HostException || e is ArgumentException) { said.Text = e.Message; }
                finally { pair.IsEnabled = true; }
            });
            pair.IsDefault = true; pair.Classes.Add("accent");
            var look = Ui.Btn("Look for her host", async () =>
            {
                said.Text = "Asking this computer and the house's network…";
                var hosts = await Discovery.Find();
                found.Items.Clear();
                foreach (var h in hosts)
                    foreach (var r in h.Residents.DefaultIfEmpty((null, null)))
                        found.Items.Add(new ListBoxItem { Content = (r.Item2 ?? h.Name) + "  ·  " + h.Label, Tag = (h.Url, r.Item1 ?? "") });
                found.IsVisible = found.ItemCount > 0;
                said.Text = hosts.Count == 0 ? "No host answered. Type its address (the host's window or her jetty in the Harbor shows it)." : "Pick her, then type the PIN her host shows.";
            });
            found.SelectionChanged += (_, __) =>
            {
                if (found.SelectedItem is ListBoxItem li && li.Tag is ValueTuple<string, string> t) { address.Text = t.Item1; resident.Text = t.Item2; pin.Focus(); }
            };
            var form = Ui.Column(10,
                Ui.Text("Pair this window with her home host", 20, FontWeight.SemiBold),
                Ui.Text("Her host shows a six-digit PIN: in its own window, or at her jetty in the Harbor. A PIN works once, for ten minutes.", opacity: 0.8),
                look, found,
                Ui.Text("Her host", 12, FontWeight.SemiBold), address,
                Ui.Text("Who", 12, FontWeight.SemiBold), resident,
                Ui.Text("PIN", 12, FontWeight.SemiBold), pin,
                Ui.Text("This device", 12, FontWeight.SemiBold), device,
                Ui.Row(pair), said);
            form.MaxWidth = 520; form.Margin = new Thickness(24); form.HorizontalAlignment = HorizontalAlignment.Center;
            body.Content = new ScrollViewer { Content = form };
        }

        // ---------- a picture of the window, for checks with no one at the screen ----------
        bool snapped;
        async Task Snapshot()
        {
            var file = Program.Opt("snapshot");
            if (file == null || snapped) return;
            snapped = true;
            var say = Program.Opt("say");
            if (!string.IsNullOrEmpty(say) && client != null)
            {
                input.Text = say; await Send();
                for (var i = 0; i < 600 && running != null; i++) await Task.Delay(100);
                await Task.Delay(400);
            }
            await Task.Delay(300);
            var size = new PixelSize((int)Bounds.Width, (int)Bounds.Height);
            using (var bmp = new RenderTargetBitmap(size, new Vector(96, 96)))
            {
                bmp.Render(this);
#pragma warning disable CS0618 // the plain PNG overload is what is wanted here
                bmp.Save(file);
#pragma warning restore CS0618
            }
            Close();
        }
    }
}
