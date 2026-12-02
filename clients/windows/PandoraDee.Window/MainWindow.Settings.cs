// Settings, in the window (host/API.md, "Her settings"): her switches on the host, her models (to read: they're changed
// in the Harbor, with their keys), the settings of hers that the host uses, and this window's own options. Her things
// change only from the house's network or the tailnet; from elsewhere the window shows them and says so.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using PandoraDee.Client;

namespace PandoraDee.Window
{
    public partial class MainWindow
    {
        Dictionary<string, object> herSettings = new Dictionary<string, object>();
        bool fillingOptions;

        async void SettingsTab_Click(object sender, RoutedEventArgs e) { ShowView("settings"); FillWindowOptions(); await LoadSettings(); }
        async void SettingsReload_Click(object sender, RoutedEventArgs e) => await LoadSettings();

        async Task LoadSettings()
        {
            if (client == null) return;
            SettingsNote.Text = "";
            try
            {
                var st = await client.Status();
                SwitchList.ItemsSource = st.Switches;
                ResumeButton.Visibility = st.AnyOffByHost ? Visibility.Visible : Visibility.Collapsed;
                ModelState.Text = st.ModelAttached ? (st.Napping ? "Her model is attached. The host is napping (no window of hers is open there)." : "Her model is attached and answering.") : $"Her model isn't answering{(string.IsNullOrEmpty(st.ModelTrouble) ? "" : $" ({Trouble(st.ModelTrouble)})")}: what needs it waits.";
                JobList.ItemsSource = st.Jobs;
                var (her, may) = await client.HerSettings();
                herSettings = her; FillHerSettings();
                var change = st.MayChange && may;
                SwitchList.IsEnabled = ResumeButton.IsEnabled = CheckModelButton.IsEnabled = HerSettingsPanel.IsEnabled = change;
                SettingsPlace.Text = change ? "" : "This device is connected from elsewhere: it can look, but her switches and settings change only from the house's network or the tailnet.";
            }
            catch (Exception e) { SettingsNote.Text = e.Message; }
        }
        static string Trouble(string kind) => kind == "usage-limit" ? "it reached its usage limit" : kind == "auth" ? "its key was refused" : kind == "unreachable" ? "it can't be reached" : "it stopped";

        async void Switch_Click(object sender, RoutedEventArgs e)
        {
            if (!(sender is CheckBox c) || !(c.DataContext is Switch sw)) return;
            try { await client.SetSwitch(sw.Id, c.IsChecked == true); }
            catch (Exception ex) { SettingsNote.Text = ex.Message; }
            await LoadSettings();
        }
        async void Resume_Click(object sender, RoutedEventArgs e)
        {
            try { await client.Resume(); } catch (Exception ex) { SettingsNote.Text = ex.Message; }
            await LoadSettings();
        }
        async void CheckModel_Click(object sender, RoutedEventArgs e)
        {
            CheckModelButton.IsEnabled = false; CheckModelSays.Text = "asking…";
            try { CheckModelSays.Text = await client.CheckModel() ? "She answered." : "No answer: the Harbor at the host shows why."; }
            catch (Exception ex) { CheckModelSays.Text = ex.Message; }
            finally { CheckModelButton.IsEnabled = true; }
            await LoadSettings();
        }

        // ---------- her settings that the host uses ----------
        object Her(string k) => herSettings.TryGetValue(k, out var v) ? v : null;
        static void Pick(ComboBox box, string tag) { foreach (ComboBoxItem i in box.Items) if ((string)i.Tag == tag) { box.SelectedItem = i; return; } box.SelectedIndex = 0; }
        void FillHerSettings()
        {
            JournalOn.IsChecked = Her("journalOn") as bool? == true;
            StoryOn.IsChecked = Her("storyOn") as bool? == true;
            CompactAuto.IsChecked = Her("compactAuto") as bool? != false;
            CompactPct.Text = Her("compactPct") is double d ? ((int)d).ToString() : "85";
            Pick(ToolRouter, Her("toolRouter") as string ?? "off");
            EmbedOn.IsChecked = Her("embedOn") as bool? != false;
            EmbedModel.Text = Her("embedModel") as string ?? "";
            EmbedHost.Text = Her("embedHost") as string ?? "";
            Pick(Engine, Her("engine") as string ?? "auto");
            RouterOn.IsChecked = Her("routerOn") as bool? == true;
            RouterModels.Text = RouterText(Her("routerModels"));
            RouterDecider.Text = Her("routerDecider") as string ?? "";
        }
        /// <summary>Her router's list as she writes it in her Atelier: "provider | model | note", one a line.</summary>
        static string RouterText(object list) => list is IEnumerable<object> l
            ? string.Join("\r\n", l.OfType<Dictionary<string, object>>().Select(o => string.Join(" | ", new[] { "prov", "model", "note" }.Select(k => o.TryGetValue(k, out var v) ? Convert.ToString(v) : "")).TrimStart(' ', '|')))
            : "";
        static List<object> RouterList(string text) => (text ?? "").Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0 && !l.StartsWith("#")).Select(l =>
        {
            var p = l.Split('|').Select(x => x.Trim()).ToList();
            return (object)(p.Count >= 3 ? new Dictionary<string, object> { ["prov"] = p[0], ["model"] = p[1], ["note"] = string.Join(" | ", p.Skip(2)) }
                : new Dictionary<string, object> { ["prov"] = "", ["model"] = p[0], ["note"] = p.Count > 1 ? p[1] : "" });
        }).Take(20).ToList();
        async void SaveHerSettings_Click(object sender, RoutedEventArgs e)
        {
            SettingsNote.Text = "";
            if (!int.TryParse(CompactPct.Text.Trim(), out var pct) || pct < 50 || pct > 95) { SettingsNote.Text = "How full the context may get: a whole number from 50 to 95."; return; }
            var want = new Dictionary<string, object>
            {
                ["journalOn"] = JournalOn.IsChecked == true, ["storyOn"] = StoryOn.IsChecked == true, ["compactAuto"] = CompactAuto.IsChecked == true, ["compactPct"] = pct,
                ["toolRouter"] = (string)((ComboBoxItem)ToolRouter.SelectedItem)?.Tag ?? "off", ["embedOn"] = EmbedOn.IsChecked == true,
                ["embedModel"] = EmbedModel.Text.Trim(), ["embedHost"] = EmbedHost.Text.Trim(), ["engine"] = (string)((ComboBoxItem)Engine.SelectedItem)?.Tag ?? "auto",
                ["routerOn"] = RouterOn.IsChecked == true, ["routerDecider"] = RouterDecider.Text.Trim(),
            };
            var list = RouterList(RouterModels.Text);
            if (RouterText(list) != RouterText(Her("routerModels"))) want["routerModels"] = list;
            // only what changed: what another device changed meanwhile is left as it is
            var patch = want.Where(kv => !Same(Her(kv.Key), kv.Value)).ToDictionary(kv => kv.Key, kv => kv.Value);
            if (patch.Count == 0) { SettingsNote.Text = "Nothing changed."; return; }
            SaveHerSettings.IsEnabled = false;
            try { herSettings = await client.SetHerSettings(patch); FillHerSettings(); SettingsNote.Text = $"Saved ({string.Join(", ", patch.Keys)})."; }
            catch (Exception ex) { SettingsNote.Text = ex.Message; }
            finally { SaveHerSettings.IsEnabled = true; }
        }
        static bool Same(object a, object b) => a is double d && b is int i ? (int)d == i : Equals(a, b) || (a == null && b is string s && s.Length == 0);

        // ---------- this window ----------
        static readonly string[] Fonts = { "Segoe UI", "Calibri", "Verdana", "Georgia", "Cascadia Mono", "Consolas" };
        /// <summary>Her host's addresses, as this window keeps them, the one in use marked.</summary>
        void FillAddresses()
        {
            if (client == null) { AddressList.Text = ""; return; }
            AddressList.Text = string.Join("\n", client.Addresses.Select(a => (a == client.BaseUrl ? "● " : "○ ") + a));
        }
        void AddAddress_Click(object sender, RoutedEventArgs e)
        {
            var url = HostClient.Clean(AddressBox.Text);
            if (url == null) { SettingsNote.Text = "An address is http:// or https:// and the host, like https://the-host.tailnet-name.ts.net, with nothing after it."; return; }
            if (client == null) return;
            client.AddAddresses(new[] { url });
            settings.Addresses = client.Addresses.ToList(); settings.Save();
            AddressBox.Text = ""; FillAddresses(); SettingsNote.Text = "Kept: tried when the others don't answer.";
        }

        void FillWindowOptions()
        {
            FillAddresses();
            fillingOptions = true;
            try
            {
                AccentBox.Text = settings.Opt("accent", "#BD72F3");
                if (FontSizeBox.Items.Count == 0) foreach (var n in new[] { 12, 13, 14, 15, 16, 18, 20 }) FontSizeBox.Items.Add(n);
                FontSizeBox.SelectedItem = (int)settings.Opt("fontSize", 14.0); if (FontSizeBox.SelectedItem == null) FontSizeBox.SelectedItem = 14;
                if (FontBox.Items.Count == 0) foreach (var f in Fonts) FontBox.Items.Add(f);
                FontBox.SelectedItem = settings.Opt("fontFamily", "Segoe UI"); if (FontBox.SelectedItem == null) FontBox.SelectedIndex = 0;
                Pick(ToolStepsBox, settings.Opt("toolSteps", "folded"));
                EnterSendsBox.IsChecked = settings.Opt("enterSends", true);
                ThinkingBox.IsChecked = settings.Opt("showThinking", true);
                FlashBox.IsChecked = settings.Opt("flashOnReply", true);
                LastChatBox.IsChecked = settings.Opt("rememberLastChat", true);
                MinimizedBox.IsChecked = settings.Opt("startMinimized", false);
                LendBox.IsChecked = settings.Opt("lendDesktop", false);
            }
            finally { fillingOptions = false; }
        }
        /// <summary>One of this window's options changed: kept on this computer, and used now.</summary>
        void WindowOption_Changed(object sender, RoutedEventArgs e)
        {
            if (fillingOptions || settings == null) return;
            var o = settings.Options;
            var hex = AccentBox.Text.Trim();
            if (System.Text.RegularExpressions.Regex.IsMatch(hex, "^#[0-9A-Fa-f]{6}$"))
            {
                o["accent"] = hex;
                try { var br = new SolidColorBrush((Color)ColorConverter.ConvertFromString(hex)); AccentSwatch.Background = br; Application.Current.Resources["Accent"] = br; } catch { }
            }
            if (FontSizeBox.SelectedItem is int size) { o["fontSize"] = (double)size; FontSize = size; }
            if (FontBox.SelectedItem is string font) { o["fontFamily"] = font; try { FontFamily = new FontFamily(font); } catch { } }
            o["toolSteps"] = (string)((ComboBoxItem)ToolStepsBox.SelectedItem)?.Tag ?? "folded";
            o["enterSends"] = EnterSendsBox.IsChecked == true;
            o["showThinking"] = ThinkingBox.IsChecked == true;
            o["flashOnReply"] = FlashBox.IsChecked == true;
            o["rememberLastChat"] = LastChatBox.IsChecked == true;
            o["startMinimized"] = MinimizedBox.IsChecked == true;
            o["lendDesktop"] = LendBox.IsChecked == true;
            if (LendBox.IsChecked == true) StartLending(); else StopLending();
            Input.ToolTip = settings.Opt("enterSends", true) ? "Enter sends; Shift+Enter starts a new line" : "Ctrl+Enter sends; Enter starts a new line";
            try { settings.Save(); SettingsNote.Text = "This window's options are saved (its colour is everywhere the next time it opens)."; }
            catch (Exception ex) { SettingsNote.Text = $"This window's options couldn't be saved: {ex.Message}"; }
            _ = ShowChat(); // tool steps and her thinking, as now chosen
        }
    }
}
