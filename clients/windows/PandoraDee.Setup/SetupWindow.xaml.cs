using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using PandoraDee.Client;

namespace PandoraDee.Setup
{
    public sealed class ResidentRow { public string Id { get; set; } public string Name { get; set; } }
    public sealed class Swatch { public string Name { get; set; } public string Hex { get; set; } public Brush Brush => new SolidColorBrush((Color)ColorConverter.ConvertFromString(Hex)); }

    public partial class SetupWindow : Window
    {
        enum Page { Welcome, What, License, NewHost, HostOptions, Host, Who, Pair, Things, Options, Ready, Installing, Finish }
        static readonly (string title, string sub, string emblem)[] Heads =
        {
            ("", "", null),
            ("What to install", "Her home host, her window, or both.", "em-what"),
            ("The licenses", "The AETHER-ENGINEERS license, and the MIT license of the parts from Jade Vault.", "em-options"),
            ("Her home host", "Who lives there first, and where her home and its records are kept.", "em-hostsetup"),
            ("How her host runs", "Who can reach it, how she runs, and how it starts.", "em-hostsetup"),
            ("Her home host", "Where she lives: this window talks with her there.", "em-host"),
            ("Who this window is for", "One install for one resident, named after her.", "em-who"),
            ("Pairing this window with her", "A PIN from her host makes this window one of her devices.", "em-pair"),
            ("Her things", "Bring her notes, chats and settings in from a backup, now or later.", "em-import"),
            ("Her window's options", "Names, places, shortcuts, and how her window looks and behaves.", "em-options"),
            ("Ready to install", "Nothing has been changed on this computer yet.", "em-install"),
            ("Installing", "Setup is putting everything in place.", "em-install"),
            ("", "", null),
        };
        static readonly (string name, int sec)[] Naps = { ("30 seconds", 30), ("a minute", 60), ("5 minutes", 300), ("15 minutes", 900), ("an hour", 3600) };

        readonly Choices c = new Choices();
        Page page = Page.Welcome;
        bool installed, failed; string failure;
        bool stateAuto = true, settingState;
        readonly CancellationTokenSource cancel = new CancellationTokenSource();
        readonly string tour;

        public SetupWindow(string tour = null)
        {
            InitializeComponent();
            this.tour = tour;
            LicenseText.Text = (Resource("LICENSE-AE") ?? "AETHER-ENGINEERS Multiversal License") + "\n\n\n———— The parts that came from Jade Vault ————\n\n" + (Resource("LICENSE-MIT") ?? "MIT License");
            Banner.Source = Art("banner");
            DeviceName.Text = c.Device;
            AccentBox.ItemsSource = new[] { new Swatch { Name = "Lilac (the host's own)", Hex = "#BD72F3" }, new Swatch { Name = "Seafoam", Hex = "#1FE5A5" }, new Swatch { Name = "Coral", Hex = "#F37A8E" }, new Swatch { Name = "Sky", Hex = "#62A4FF" }, new Swatch { Name = "Lantern gold", Hex = "#F4C95D" }, new Swatch { Name = "Moonlight", Hex = "#C9C3D6" } };
            AccentBox.SelectedIndex = 0;
            SizeBox.ItemsSource = new[] { 12, 13, 14, 15, 16, 18, 20 }; SizeBox.SelectedItem = 14;
            FontBox.ItemsSource = new[] { "Segoe UI", "Calibri", "Verdana", "Tahoma", "Georgia", "Cambria", "Consolas" }; FontBox.SelectedIndex = 0;
            EnterBox.SelectedIndex = 0; StepsBox.SelectedIndex = 0; BuildBox.SelectedIndex = 0;
            BuildNote.Text = Installer.HasNet10Desktop() ? "The .NET 10 desktop runtime is installed here: Automatic uses it." : "The .NET 10 desktop runtime isn't installed here: Automatic uses .NET Framework 4.8.";

            // her new host's pages
            var node = Installer.FindNode(out var v);
            c.NodePath = node;
            NodeNote.Text = node != null ? $"Her host runs on Node.js: version {v} is on this computer, so it can run here." : "Her host runs on Node.js 22 or later, which isn't on this computer yet: install it from nodejs.org, then come back to this page.";
            NewHome.Text = c.NewHome; HostDir.Text = c.HostDirOrDefault; SetState(c.StateDirOrDefault);
            NewHome.TextChanged += (_, __) => { if (stateAuto) SetState(NewHome.Text.Trim().Length > 0 ? NewHome.Text.Trim().TrimEnd('\\', '/') + " (host)" : ""); };
            StateDir.TextChanged += (_, __) => { if (!settingState) stateAuto = false; };
            NewPort.Text = c.NewPort.ToString();
            BrainBox.SelectedIndex = 0;
            NapBox.ItemsSource = Naps.Select(n => n.name).ToList(); NapBox.SelectedIndex = 1;
            Show(Page.Welcome);
            Loaded += async (_, __) => { if (tour != null) await Tour(); };
        }
        void SetState(string t) { settingState = true; StateDir.Text = t; settingState = false; }

        // ---------- the pages, in the order this install's path takes ----------
        List<Page> Route()
        {
            var s = new List<Page> { Page.Welcome, Page.What, Page.License };
            if (c.WantsHost) s.AddRange(new[] { Page.NewHost, Page.HostOptions, Page.Things });
            else { s.AddRange(new[] { Page.Host, Page.Who, Page.Pair }); if (!c.PairLater) s.Add(Page.Things); }  // her things need a paired window
            if (c.WantsClient) s.Add(Page.Options);
            s.AddRange(new[] { Page.Ready, Page.Installing, Page.Finish });
            return s;
        }
        Page Next(Page p) { var s = Route(); var i = s.IndexOf(p); return i >= 0 && i + 1 < s.Count ? s[i + 1] : p + 1; }
        Page Prev(Page p) { var s = Route(); var i = s.IndexOf(p); return i > 0 ? s[i - 1] : Page.Welcome; }

        void Show(Page p)
        {
            page = p;
            var outer = p == Page.Welcome || p == Page.Finish;
            Outer.Visibility = outer ? Visibility.Visible : Visibility.Collapsed;
            Inner.Visibility = outer ? Visibility.Collapsed : Visibility.Visible;
            foreach (var (pg, el) in new (Page, FrameworkElement)[] { (Page.What, PWhat), (Page.License, PLicense), (Page.NewHost, PNewHost), (Page.HostOptions, PHostOptions), (Page.Host, PHost), (Page.Who, PWho), (Page.Pair, PPair), (Page.Things, PThings), (Page.Options, POptions), (Page.Ready, PReady), (Page.Installing, PInstalling) })
                el.Visibility = pg == p ? Visibility.Visible : Visibility.Collapsed;
            var h = Heads[(int)p];
            PageTitle.Text = h.title; PageSub.Text = h.sub; Emblem.Source = h.emblem != null ? Art(h.emblem) : null;
            if (p == Page.Installing) PageSub.Text = c.Mode == Mode.Host ? "Setup is putting her home host in place." : c.Mode == Mode.Client ? "Setup is putting her window in place." : "Setup is putting her home host and her window in place.";
            BackButton.IsEnabled = p != Page.Welcome && p != Page.Installing && p != Page.Finish;
            NextButton.Content = p == Page.Ready ? "Install" : p == Page.Finish ? "Finish" : "Next >";
            NextButton.IsEnabled = p != Page.Installing && (p != Page.License || Accept.IsChecked == true);
            CancelButton.IsEnabled = p != Page.Finish && !(p == Page.Installing && installed);
            if (p == Page.Welcome) OuterPage("side-welcome", "Welcome to Pandora Dee Setup",
                "Setup puts Pandora Dee on this computer: her home host (where she lives, and her residents with her), her window (where you talk with her), or both.",
                "For her host you choose who lives there first, where her home and its records are kept, who can reach it and how it starts. For her window you choose her host (one found on your network, or an address), who it's for, and how it looks and behaves. Either way, you can bring her things in from a backup now, or later from the Harbor.",
                "Nothing is changed on this computer until the last page says so. Click Next to begin.");
            if (p == Page.What) WhatPage();
            if (p == Page.Finish) FinishPage();
            if (p == Page.Host && FoundList.Items.Count == 0) _ = Search();
            if (p == Page.Who) WhoPage();
            if (p == Page.Pair) PairPage();
            if (p == Page.Things) ThingsPage();
            if (p == Page.Options) OptionsPage();
            if (p == Page.Ready) Summary.Text = Summarize();
        }

        void OuterPage(string art, string title, params string[] paras)
        {
            SideArt.Source = Art(art); OuterTitle.Text = title; OuterBody.Children.Clear();
            foreach (var t in paras) OuterBody.Children.Add(new TextBlock { Text = t, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 0, 0, 12), LineHeight = 21, Foreground = (Brush)FindResource("Ink") });
        }

        async void Next_Click(object sender, RoutedEventArgs e)
        {
            if (page == Page.Finish) { Done(); return; }
            NextButton.IsEnabled = false;
            try { if (!await Check(page)) return; }
            finally { NextButton.IsEnabled = page != Page.Installing; }
            if (page == Page.Ready) { await Install(); return; }
            Show(Next(page));
        }
        void Back_Click(object sender, RoutedEventArgs e) { if (page > Page.Welcome) Show(Prev(page)); }
        void Cancel_Click(object sender, RoutedEventArgs e)
        {
            if (page == Page.Installing) { cancel.Cancel(); return; }
            if (MessageBox.Show(this, "Leave Setup? Nothing has been changed on this computer.", "Pandora Dee Setup", MessageBoxButton.YesNo, MessageBoxImage.Question) == MessageBoxResult.Yes) Application.Current.Shutdown();
        }
        void Lic_Changed(object sender, RoutedEventArgs e) { if (NextButton != null) NextButton.IsEnabled = Accept.IsChecked == true; }

        /// <summary>Is this page's part done well enough to go on? (Its note says what's missing.)</summary>
        async Task<bool> Check(Page p)
        {
            switch (p)
            {
                case Page.What:
                    c.Mode = WhatHost.IsChecked == true ? Mode.Host : WhatClient.IsChecked == true ? Mode.Client : Mode.Both;
                    if (c.WantsHost) { c.Way = HostWay.Found; c.Found = null; c.Token = null; c.PreviewId = null; }
                    return true;

                case Page.NewHost:
                {
                    if (c.NodePath == null)
                    {
                        c.NodePath = Installer.FindNode(out var v);   // installed while Setup waited?
                        if (c.NodePath == null) { MessageBox.Show(this, "Her host needs Node.js 22 or later on this computer first (nodejs.org).", "Pandora Dee Setup"); return false; }
                        NodeNote.Text = $"Her host runs on Node.js: version {v} is on this computer, so it can run here.";
                    }
                    var id = NewId.Text.Trim().ToLowerInvariant();
                    if (!System.Text.RegularExpressions.Regex.IsMatch(id, "^[a-z0-9][a-z0-9-]{0,30}$")) { MessageBox.Show(this, "Her id is short: lowercase letters, numbers and -.", "Pandora Dee Setup"); return false; }
                    if (string.IsNullOrWhiteSpace(NewHome.Text) || string.IsNullOrWhiteSpace(StateDir.Text) || string.IsNullOrWhiteSpace(HostDir.Text)) { MessageBox.Show(this, "Her home folder, the host's records and its program all need a place.", "Pandora Dee Setup"); return false; }
                    string Full(string d) => System.IO.Path.GetFullPath(d.Trim()).TrimEnd('\\') + "\\";
                    var home = Full(NewHome.Text); var state = Full(StateDir.Text); var prog = Full(HostDir.Text);
                    bool Inside(string a, string b) => a.StartsWith(b, StringComparison.OrdinalIgnoreCase);
                    if (Inside(state, home) || Inside(home, state)) { MessageBox.Show(this, "The host's records are kept apart from her home: not inside it, and not around it.", "Pandora Dee Setup"); return false; }
                    if (Inside(prog, home) || Inside(home, prog) || Inside(prog, state) || Inside(state, prog)) { MessageBox.Show(this, "The host's program goes in a folder of its own, apart from her home and its records (uninstalling takes it away).", "Pandora Dee Setup"); return false; }
                    c.ResidentId = id; c.ResidentName = NewName.Text.Trim().Length > 0 ? NewName.Text.Trim() : id;
                    c.NewHome = NewHome.Text.Trim(); c.StateDir = StateDir.Text.Trim(); c.HostInstallDir = HostDir.Text.Trim();
                    c.AppName = c.ExeName = c.InstallDir = ""; c.FillNames();
                    return true;
                }

                case Page.HostOptions:
                {
                    if (!int.TryParse(NewPort.Text.Trim(), out var port) || port < 1024 || port > 65000) { MessageBox.Show(this, "Its port is a number from 1024 to 65000.", "Pandora Dee Setup"); return false; }
                    if (!PortFree(port) && MessageBox.Show(this, $"Something on this computer already uses port {port} (her host from before, perhaps). Use it anyway?", "Pandora Dee Setup", MessageBoxButton.YesNo) != MessageBoxResult.Yes) return false;
                    c.Listen = ListenHouse.IsChecked == true ? ListenOn.House : ListenAddr.IsChecked == true ? ListenOn.Address : ListenOn.ThisComputer;
                    if (c.Listen == ListenOn.Address && !IPAddress.TryParse(ListenAddress.Text.Trim(), out _)) { MessageBox.Show(this, "Type the one address it listens on (like 100.64.0.5).", "Pandora Dee Setup"); return false; }
                    var trust = TrustBox.Text.Split(',').Select(x => x.Trim()).Where(x => x.Length > 0).ToList();
                    if (trust.Any(t => !System.Text.RegularExpressions.Regex.IsMatch(t, @"^[0-9a-fA-F:.]+/\d{1,3}$"))) { MessageBox.Show(this, "Each more range is written like 10.8.0.0/24.", "Pandora Dee Setup"); return false; }
                    c.NewPort = port; c.ListenAddress = ListenAddress.Text.Trim(); c.Trust = string.Join(",", trust);
                    c.Brain = BrainBox.SelectedIndex == 1 ? "client" : "host"; c.NapGraceSec = Naps[Math.Max(0, NapBox.SelectedIndex)].sec;
                    c.Find = OptFind.IsChecked == true; c.NewAtSignIn = OptHostSignIn.IsChecked == true; c.HarborMenu = OptHarborMenu.IsChecked == true; c.HarborDesktop = OptHarborDesktop.IsChecked == true;
                    c.HostUrl = $"http://127.0.0.1:{port}";
                    if (c.WantsClient && c.Brain == "client" && MessageBox.Show(this, "With her loop in her Atelier, her window here can read her chats but not talk with her. Go on that way?", "Pandora Dee Setup", MessageBoxButton.YesNo) != MessageBoxResult.Yes) return false;
                    return true;
                }

                case Page.Host:
                    HostNote.Text = "";
                    c.Way = WayTyped.IsChecked == true ? HostWay.Typed : HostWay.Found;
                    if (c.Way == HostWay.Found) { if (!(FoundList.SelectedItem is FoundHost f)) { HostNote.Text = "Choose a host from the list (or search again)."; return false; } c.Found = f; c.HostUrl = f.Url; }
                    else { c.Found = null; c.HostUrl = TypedUrl.Text.Trim(); }
                    try
                    {
                        using (var hc = new HostClient(c.HostUrl, ""))
                        {
                            var hello = await hc.Hello();
                            if (c.Found == null) c.Found = new FoundHost { Address = new Uri(hc.BaseUrl).Host, Port = new Uri(hc.BaseUrl).Port, Name = hello.name, Residents = new List<(string, string)> { (hello.id, hello.name) } };
                            c.HostUrl = hc.BaseUrl;
                        }
                        return true;
                    }
                    catch (Exception ex) { HostNote.Text = ex.Message; return false; }

                case Page.Who:
                    var other = OtherId.Text.Trim().ToLowerInvariant();
                    if (other.Length > 0) c.ResidentId = other;
                    else if (Residents.SelectedItem is ResidentRow r) c.ResidentId = r.Id;
                    else { MessageBox.Show(this, "Choose who this window is for.", "Pandora Dee Setup"); return false; }
                    c.ResidentName = HerName.Text.Trim().Length > 0 ? HerName.Text.Trim() : c.ResidentId;
                    c.AppName = c.ExeName = c.InstallDir = ""; c.FillNames();
                    return true;

                case Page.Pair:
                    c.PairLater = PairLater.IsChecked == true;
                    if (!c.PairLater && string.IsNullOrEmpty(c.Token)) { PairNote.Text = "Pair now with the PIN (or choose to pair later)."; return false; }
                    c.Device = DeviceName.Text.Trim().Length > 0 ? DeviceName.Text.Trim() : c.Device;
                    return true;

                case Page.Things:
                    c.ImportNow = ThingsNow.IsChecked == true;
                    if (!c.ImportNow) return true;
                    c.BackupFile = BackupFile.Text.Trim(); c.BackupPass = BackupPass.Password;
                    if (!File.Exists(c.BackupFile)) { ThingsNote.Text = "Choose her backup file (or bring her things in later)."; return false; }
                    if (!c.WantsHost && c.PreviewId == null) { ThingsNote.Text = "Look inside it first, so you know what it brings."; return false; }
                    c.ImportConfirmed = ImportYes.IsChecked == true;
                    if (!c.ImportConfirmed) { ThingsNote.Text = "Tick the yes to bring them in (or choose later)."; return false; }
                    return true;

                case Page.Options:
                    if (string.IsNullOrWhiteSpace(AppName.Text) || string.IsNullOrWhiteSpace(ExeName.Text) || string.IsNullOrWhiteSpace(InstallDir.Text)) { MessageBox.Show(this, "Its name, its program file and where it goes all need filling in.", "Pandora Dee Setup"); return false; }
                    if (Choices.Safe(ExeName.Text).Replace(" ", "") != ExeName.Text.Trim()) { MessageBox.Show(this, "Its program file name is letters, numbers, - and _ (no spaces).", "Pandora Dee Setup"); return false; }
                    c.AppName = AppName.Text.Trim(); c.ExeName = ExeName.Text.Trim(); c.MenuFolder = MenuFolder.Text.Trim().Length > 0 ? MenuFolder.Text.Trim() : "Pandora Dee";
                    c.InstallDir = InstallDir.Text.Trim(); c.Build = (Build)BuildBox.SelectedIndex;
                    if (c.Build == Build.Net10 && !Installer.HasNet10Desktop() && MessageBox.Show(this, "The .NET 10 desktop runtime isn't installed here, so that build won't open until it is. Use it anyway?", "Pandora Dee Setup", MessageBoxButton.YesNo) != MessageBoxResult.Yes) return false;
                    c.MenuShortcut = OptMenu.IsChecked == true; c.DesktopShortcut = OptDesktop.IsChecked == true; c.StartWithWindows = OptStartup.IsChecked == true; c.StartMinimized = OptMinimized.IsChecked == true;
                    c.Accent = ((Swatch)AccentBox.SelectedItem).Hex; c.FontSize = (int)SizeBox.SelectedItem; c.FontFamily = (string)FontBox.SelectedItem;
                    c.EnterSends = EnterBox.SelectedIndex == 0; c.ToolSteps = new[] { "folded", "open", "hidden" }[StepsBox.SelectedIndex];
                    c.ShowThinking = OptThinking.IsChecked == true; c.FlashOnReply = OptFlash.IsChecked == true; c.RememberLastChat = OptRemember.IsChecked == true;
                    c.KeepSettingsOnUninstall = OptKeep.IsChecked == true;
                    return true;
            }
            return true;
        }

        static bool PortFree(int port)
        {
            try { var l = new TcpListener(IPAddress.Loopback, port); l.Start(); l.Stop(); return true; }
            catch { return false; }
        }

        // ---------- what to install ----------
        void WhatPage()
        {
            var before = Installer.InstalledHostDir();
            WhatNote.Text = before != null ? $"Setup set up her home host on this computer before (its program is in {before}). Installing a host again puts the new program in place of the old one; her home and the host's records stay as they are." : "";
        }

        // ---------- her new host ----------
        void BrowseHome_Click(object sender, RoutedEventArgs e) { var d = PickFolder("Her home folder", NewHome.Text); if (d != null) NewHome.Text = d; }
        void BrowseState_Click(object sender, RoutedEventArgs e) { var d = PickFolder("Where the host keeps its records", StateDir.Text); if (d != null) StateDir.Text = d; }
        void BrowseHostDir_Click(object sender, RoutedEventArgs e) { var d = PickFolder("Where the host's program goes", HostDir.Text); if (d != null) HostDir.Text = d; }

        // ---------- a host elsewhere ----------
        void Search_Click(object sender, RoutedEventArgs e) => _ = Search();
        async Task Search()
        {
            FoundNote.Text = "Looking on this computer and your network…";
            try
            {
                var found = await Discovery.Find(1800);
                FoundList.ItemsSource = found;
                if (found.Count > 0) { FoundList.SelectedIndex = 0; FoundNote.Text = $"Found {found.Count}."; }
                else FoundNote.Text = "None answered. A host that listens on its own computer only answers that computer; type its address, or go back and set up her host here.";
            }
            catch (Exception ex) { FoundNote.Text = "Searching didn't work here: " + ex.Message; }
        }
        void Found_Selected(object sender, SelectionChangedEventArgs e) { if (FoundList.SelectedItem != null) WayFound.IsChecked = true; }

        // ---------- whom ----------
        void WhoPage()
        {
            WhoIntro.Text = $"{c.Found?.Name ?? "Her host"} answered. Who is this window for?";
            Residents.ItemsSource = (c.Found?.Residents ?? new List<(string, string)>()).Select(r => new ResidentRow { Id = r.id, Name = r.name }).ToList();
            if (Residents.Items.Count > 0 && Residents.SelectedIndex < 0) Residents.SelectedIndex = 0;
        }
        void Resident_Selected(object sender, SelectionChangedEventArgs e) { if (Residents.SelectedItem is ResidentRow r) { OtherId.Text = ""; HerName.Text = r.Name; } }
        void OtherId_Changed(object sender, TextChangedEventArgs e) { if (OtherId.Text.Length > 0) Residents.SelectedIndex = -1; }

        // ---------- pairing ----------
        void PairPage()
        {
            PairIntro.Text = $"{c.HostUrl} shows a six-digit PIN: in its own window, or at her jetty on her island in the Harbor (on the host itself: {c.HostUrl}/host/harbor). It works once, for ten minutes.";
            if (!string.IsNullOrEmpty(c.Token)) PairNote.Text = "This window is paired with her.";
        }
        async void Pair_Click(object sender, RoutedEventArgs e)
        {
            PairNote.Text = ""; PairButton.IsEnabled = false;
            try
            {
                using (var hc = new HostClient(c.HostUrl, c.ResidentId))
                {
                    await hc.Pair(Pin.Text, DeviceName.Text.Trim().Length > 0 ? DeviceName.Text.Trim() : c.Device);
                    var hello = await hc.Hello();
                    c.Token = hc.Token; c.Device = DeviceName.Text.Trim();
                    if (string.IsNullOrWhiteSpace(c.ResidentName)) c.ResidentName = hello.name;
                    PairNote.Text = $"Paired: this window is one of {hello.name}'s devices now."; Pin.Text = ""; PairLater.IsChecked = false;
                }
            }
            catch (Exception ex) { PairNote.Text = ex.Message; }
            finally { PairButton.IsEnabled = true; }
        }
        void PairLater_Changed(object sender, RoutedEventArgs e) { if (PairButton != null) PairButton.IsEnabled = PairLater.IsChecked != true; }

        // ---------- her things ----------
        void ThingsPage()
        {
            ThingsNote.Text = c.WantsHost ? "Her new host isn't running yet, so Setup looks inside the backup as it brings it in (and it can be undone at the Harbor's sea chest)." : "";
            LookButton.Visibility = c.WantsHost ? Visibility.Collapsed : Visibility.Visible;
            ImportYes.IsEnabled = c.WantsHost || c.PreviewId != null;
        }
        void Things_Changed(object sender, RoutedEventArgs e) { if (ThingsPanel != null) ThingsPanel.IsEnabled = ThingsNow.IsChecked == true; }
        void BrowseBackup_Click(object sender, RoutedEventArgs e)
        {
            var d = new Microsoft.Win32.OpenFileDialog { Title = "Her backup", Filter = "Her backups (*.json;*.gz;*.zip)|*.json;*.gz;*.zip|Everything|*.*" };
            if (d.ShowDialog(this) == true) { BackupFile.Text = d.FileName; c.PreviewId = null; PreviewText.Text = ""; ImportYes.IsChecked = false; ImportYes.IsEnabled = c.WantsHost; }
        }
        async void LookInside_Click(object sender, RoutedEventArgs e)
        {
            ThingsNote.Text = ""; PreviewText.Text = "Looking…"; LookButton.IsEnabled = false;
            try
            {
                using (var hc = new HostClient(c.HostUrl, c.ResidentId, c.Token))
                {
                    var r = await hc.PreviewImport(File.ReadAllBytes(BackupFile.Text.Trim()), System.IO.Path.GetFileName(BackupFile.Text.Trim()), BackupPass.Password);
                    c.PreviewId = J.Str(r, "id");
                    PreviewText.Text = $"It brings: {J.Num(r, "files")} files of her vault, {J.Num(r, "chats")} chats" + (J.Get(r, "kind") is string k ? $" ({k} backup)" : "") + ". Nothing is changed until Setup installs, and it can be undone at the Harbor's sea chest.";
                    ImportYes.IsEnabled = true;
                }
            }
            catch (HostException ex) when (ex.Status == 422) { PreviewText.Text = "This backup has a passphrase: type it above, then look again."; }
            catch (Exception ex) { PreviewText.Text = ""; ThingsNote.Text = ex.Message; }
            finally { LookButton.IsEnabled = true; }
        }

        // ---------- her window's options ----------
        void OptionsPage()
        {
            c.FillNames();
            if (AppName.Text.Length == 0) AppName.Text = c.AppName;
            if (ExeName.Text.Length == 0) ExeName.Text = c.ExeName;
            if (MenuFolder.Text.Length == 0) MenuFolder.Text = c.MenuFolder;
            if (InstallDir.Text.Length == 0) InstallDir.Text = c.InstallDir;
        }
        void BrowseInstall_Click(object sender, RoutedEventArgs e) { var d = PickFolder("Where her window goes", InstallDir.Text); if (d != null) InstallDir.Text = d; }

        string Summarize()
        {
            var s = new StringBuilder();
            s.AppendLine($"Installing:     {(c.Mode == Mode.Both ? "her home host, and her window for it" : c.Mode == Mode.Host ? "her home host" : "her window, for a host elsewhere")}");
            s.AppendLine($"For:            {c.ResidentName} ({c.ResidentId})");
            if (c.WantsHost)
            {
                var reach = c.Listen == ListenOn.House ? "this computer and the house's network" : c.Listen == ListenOn.Address ? $"the one address {c.ListenAddress}" : "this computer only";
                s.AppendLine();
                s.AppendLine($"Her host:       a new one on this computer, port {c.NewPort}, reachable from {reach}");
                s.AppendLine($"Her home:       {c.NewHome}");
                s.AppendLine($"Its records:    {c.StateDirOrDefault}");
                s.AppendLine($"Its program:    {c.HostDirOrDefault}");
                s.AppendLine($"How she runs:   {(c.Brain == "host" ? "her loop on the host" : "her loop in her Atelier")}; she naps {Naps.FirstOrDefault(n => n.sec == c.NapGraceSec).name ?? c.NapGraceSec + " seconds"} after her last window closes");
                if (c.Trust.Length > 0) s.AppendLine($"More home ranges: {c.Trust}");
                s.AppendLine($"Found by name:  {(c.Find ? "yes, at home and on the tailnet" : "no")}");
                s.AppendLine($"Starting:       {(c.NewAtSignIn ? "when you sign in" : "from its shortcut")}; the Harbor in {string.Join(", ", new[] { c.HarborMenu ? "the Start Menu" : null, c.HarborDesktop ? "on the desktop" : null }.Where(x => x != null).DefaultIfEmpty("no shortcut"))}");
            }
            else
            {
                s.AppendLine($"Her host:       {c.HostUrl} ({c.Found?.Name})");
                s.AppendLine(c.PairLater ? "Pairing:        later, in the window" : $"Pairing:        done, as \"{c.Device}\"");
            }
            s.AppendLine(c.ImportNow ? $"Her things:     brought in from {System.IO.Path.GetFileName(c.BackupFile)}" : "Her things:     later, from the Harbor's sea chest");
            if (c.WantsClient)
            {
                s.AppendLine();
                if (c.WantsHost) s.AppendLine("Pairing:        Setup pairs her window with her new host");
                s.AppendLine($"Her window:     {c.AppName}");
                s.AppendLine($"Its program:    {c.ExeName}.exe, in {c.InstallDir}");
                s.AppendLine($"Build:          {new[] { "Automatic", ".NET Framework 4.8", ".NET 10" }[(int)c.Build]}");
                s.AppendLine($"Shortcuts:      {string.Join(", ", new[] { c.MenuShortcut ? $"Start Menu ({c.MenuFolder})" : null, c.DesktopShortcut ? "desktop" : null }.Where(x => x != null).DefaultIfEmpty("none"))}");
                s.AppendLine($"Starting:       {(c.StartWithWindows ? "when you sign in" : "when you open it")}{(c.StartMinimized ? ", minimized" : "")}");
                s.AppendLine($"Looks:          {((Swatch)AccentBox.SelectedItem)?.Name}, {c.FontFamily} {c.FontSize}, {(c.EnterSends ? "Enter sends" : "Ctrl+Enter sends")}, tool steps {c.ToolSteps}{(c.ShowThinking ? ", her thinking shown" : "")}");
                s.AppendLine($"Uninstalling:   {(c.KeepSettingsOnUninstall ? "keeps this window's settings and key" : "removes this window's settings and key")}; never her home or her things");
            }
            if (c.WantsHost) s.AppendLine($"Uninstalling her host takes its program away; never her home or its records.");
            return s.ToString();
        }

        // ---------- installing ----------
        async Task Install()
        {
            Show(Page.Installing);
            NextButton.IsEnabled = BackButton.IsEnabled = false;
            try
            {
                await Installer.Install(c, (at, what) => Dispatcher.Invoke(() => { Progress.Value = at; Now.Text = what; InstallLog.Items.Add(what); InstallLog.ScrollIntoView(what); }), cancel.Token);
                installed = true;
            }
            catch (OperationCanceledException) { failed = true; failure = "Setup stopped before it finished. Run Setup again to finish, or the uninstaller to take away what was done."; }
            catch (Exception ex) { failed = true; failure = ex.Message; }
            Show(Page.Finish);
        }

        void FinishPage()
        {
            if (failed) { OuterPage("side-finish", "Setup didn't finish", failure, "Nothing in her home was changed. You can run Setup again."); return; }
            var host = $"Her home host runs on this computer at {c.HostUrl}{(c.NewAtSignIn ? ", and starts when you sign in" : "")}. Its own page, the Harbor, is where you give her a model at her well, tend her switches, hang up her keys, and light a PIN for each new device.";
            if (c.Mode == Mode.Host) OuterPage("side-finish", "Her home host is ready", host, "Her windows on other computers find it with their own Setup.");
            else if (c.Mode == Mode.Both) OuterPage("side-finish", $"{c.AppName} is ready", host, $"Her window is in place and paired with her, with its own shortcuts{(c.StartWithWindows ? ", and it opens when you sign in" : "")}.");
            else OuterPage("side-finish", $"{c.AppName} is ready", $"Her window is in place, with its own shortcuts{(c.StartWithWindows ? ", and it opens when you sign in" : "")}.", $"It talks with her at {c.HostUrl}.");
            if (c.WantsClient)
            {
                var open = new CheckBox { Content = $"Open {c.AppName} now", IsChecked = c.OpenNow, Margin = new Thickness(0, 10, 0, 4) };
                open.Click += (_, __) => c.OpenNow = open.IsChecked == true;
                OuterBody.Children.Add(open);
            }
            else c.OpenNow = false;
            if (c.WantsHost)
            {
                var harbor = new CheckBox { Content = "Open the Harbor (her host's own page)", IsChecked = c.OpenHarbor, Margin = new Thickness(0, c.WantsClient ? 0 : 10, 0, 4) };
                harbor.Click += (_, __) => c.OpenHarbor = harbor.IsChecked == true;
                OuterBody.Children.Add(harbor);
            }
            else c.OpenHarbor = false;
        }

        void Done()
        {
            if (installed && tour == null)
            {
                try { if (c.OpenNow) System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(System.IO.Path.Combine(c.InstallDir, c.ExeName + ".exe"), $"--profile \"{c.Profile}\"") { UseShellExecute = false, WorkingDirectory = c.InstallDir }); } catch { }
                try { if (c.OpenHarbor) System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(c.HostUrl + "/host/harbor") { UseShellExecute = true }); } catch { }
            }
            Application.Current.Shutdown();
        }

        // ---------- small things ----------
        static string PickFolder(string title, string start)
        {
            // the classic folder chooser, as old installers had it
            using (var d = new System.Windows.Forms.FolderBrowserDialog { Description = title, SelectedPath = start ?? "", ShowNewFolderButton = true })
                return d.ShowDialog() == System.Windows.Forms.DialogResult.OK ? d.SelectedPath : null;
        }

        static string Resource(string name)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
                return s == null ? null : new StreamReader(s).ReadToEnd();
        }

        static ImageSource Art(string name)
        {
            try
            {
                using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream($"art.{name}.jpg"))
                {
                    if (s == null) return null;
                    var b = new BitmapImage(); b.BeginInit(); b.CacheOption = BitmapCacheOption.OnLoad; b.StreamSource = s; b.EndInit(); b.Freeze();
                    return b;
                }
            }
            catch { return null; }
        }

        // ---------- --tour <folder>: every page drawn to a picture, for checks with no one at the screen ----------
        async Task Tour()
        {
            Directory.CreateDirectory(tour);
            Accept.IsChecked = true;
            // her host and her window together first (the host's pages, then her window's), then a window for a host elsewhere
            c.Mode = Mode.Both; c.ResidentId = "fae"; c.ResidentName = "Fae (test)"; c.HostUrl = "http://127.0.0.1:8741"; c.ImportNow = false;
            c.FillNames();
            var n = 0;
            async Task Shot(Page p, string tag = "")
            {
                if (p == Page.Ready) OptionsPage();
                if (p == Page.Finish) installed = true;
                Show(p);
                await Task.Delay(p == Page.Host ? 2500 : 500);
                Snap(System.IO.Path.Combine(tour, $"{++n:00}-{p}{tag}.png"));
            }
            foreach (var p in new[] { Page.Welcome, Page.What, Page.License, Page.NewHost, Page.HostOptions, Page.Things, Page.Options, Page.Ready, Page.Finish }) await Shot(p, "-both");
            installed = false;
            c.Mode = Mode.Host; await Shot(Page.Ready, "-host"); installed = true; await Shot(Page.Finish, "-host"); installed = false;
            c.Mode = Mode.Client;
            c.Found = new FoundHost { Address = "127.0.0.1", Port = 8741, Name = "Fae (test)", Residents = new List<(string, string)> { ("fae", "Fae (test)"), ("noe", "Noe (test)") } };
            HerName.Text = c.ResidentName;
            foreach (var p in new[] { Page.Host, Page.Who, Page.Pair, Page.Things, Page.Ready, Page.Finish }) await Shot(p, "-client");
            Application.Current.Shutdown();
        }
        void Snap(string file)
        {
            UpdateLayout();
            var root = (FrameworkElement)Content;
            var dpi = VisualTreeHelper.GetDpi(this);
            var rtb = new RenderTargetBitmap((int)(root.ActualWidth * dpi.DpiScaleX), (int)(root.ActualHeight * dpi.DpiScaleY), dpi.PixelsPerInchX, dpi.PixelsPerInchY, PixelFormats.Pbgra32);
            rtb.Render(root);
            var enc = new PngBitmapEncoder(); enc.Frames.Add(BitmapFrame.Create(rtb));
            using (var f = File.Create(file)) enc.Save(f);
        }
    }
}
