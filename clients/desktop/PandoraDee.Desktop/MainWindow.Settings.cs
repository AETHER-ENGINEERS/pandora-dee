// Settings: her switches on the host (each says why it's off), her models job by job (to read: they're changed in the
// Harbor, with their keys), her settings that the host uses, this window's own options, and this device itself. From
// outside the house's network or the tailnet her things are shown, and the window says they can't be changed there.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;
using PandoraDee.Client;

namespace PandoraDee.Desktop
{
    public sealed partial class MainWindow
    {
        readonly StackPanel herPart = new StackPanel { Spacing = 8 };
        static readonly Dictionary<string, string> SettingNames = new Dictionary<string, string>
        {
            ["journalOn"] = "Her journal (a quiet chat is written into today's quest log)",
            ["storyOn"] = "Her Storybook",
            ["compactAuto"] = "Make long chats fit by themselves",
            ["embedOn"] = "Search by meaning",
            ["toolRouter"] = "Her tool router",
            ["knowledgeOn"] = "The knowledge graph",
            ["lispOn"] = "Jade Lisp",
            ["vaultLociOn"] = "Vault Loci",
            ["routerOn"] = "Her model router (her decision model picks which of her models answers)",
        };

        Control BuildSettings()
        {
            ToggleSwitch Opt(string label, bool on, Action<bool> set)
            {
                var t = new ToggleSwitch { Content = label, IsChecked = on };
                t.IsCheckedChanged += (_, __) => { set(t.IsChecked == true); profile.Save(); };
                return t;
            }
            var size = new NumericUpDown { Minimum = 9, Maximum = 32, Increment = 1, Value = (decimal)profile.TextSize, Width = 140, HorizontalAlignment = HorizontalAlignment.Left };
            size.ValueChanged += (_, __) => { profile.TextSize = (double)(size.Value ?? 14); input.FontSize = profile.TextSize; profile.Save(); RenderChat(); };
            var mine = Ui.Column(8,
                Ui.Text("This window", 16, FontWeight.SemiBold),
                Ui.Text("Used at once, and kept on this computer.", 12, opacity: 0.7),
                Opt("Enter sends (Shift+Enter starts a new line)", profile.EnterSends, v => profile.EnterSends = v),
                Opt("Show her tool steps", profile.ShowSteps, v => { profile.ShowSteps = v; RenderChat(); }),
                Opt("Show her thinking", profile.ShowThinking, v => { profile.ShowThinking = v; RenderChat(); }),
                Opt("Open the last chat on start", profile.ReopenLastChat, v => profile.ReopenLastChat = v),
                Opt("Lend her this computer's tools while this window is open (notifications and the clipboard; the screen, its windows, links and files only with your yes, each time)", profile.LendDesktop, v => { profile.LendDesktop = v; if (v) StartLending(); else StopLending(); }),
                Ui.Row(Ui.Text("Text size"), size));

            var unpair = Ui.Btn("Forget this device", async () =>
            {
                if (!await Ui.Confirm(this, "Unpair this window? Its key stops working on her host, and it's forgotten here. Her chats stay on her host.", "Unpair")) return;
                StopLending();
                await Talk.Unpair(profile);
                client?.Dispose(); client = null;
                ShowPairing("Unpaired. Pair again with a new PIN from her host.");
            });
            // her host's addresses: home first, then the tailnet; the one in use marked; one added by hand
            var addrList = Ui.Text("", 12);
            void FillAddrs() => addrList.Text = client == null ? "" : string.Join("\n", client.Addresses.Select(a => (a == client.BaseUrl ? "● " : "○ ") + a));
            FillAddrs();
            if (client != null) { client.AddressChanged += _ => Avalonia.Threading.Dispatcher.UIThread.Post(FillAddrs); client.AddressesLearned += _ => Avalonia.Threading.Dispatcher.UIThread.Post(FillAddrs); }
            var addrBox = new TextBox { Watermark = "https://the-host.tailnet-name.ts.net", MinWidth = 320 };
            var addrAdd = Ui.Btn("Add", () =>
            {
                var url = HostClient.Clean(addrBox.Text);
                if (url == null) { Say("An address is http:// or https:// and the host, with nothing after it."); return; }
                if (client == null) return;
                client.AddAddresses(new[] { url }); profile.Addresses = client.Addresses.ToList(); profile.Save();
                addrBox.Text = ""; FillAddrs(); Say("Kept: tried when the others don't answer.");
            });
            var addresses = Ui.Column(6,
                Ui.Text("Her host's addresses", 16, FontWeight.SemiBold),
                Ui.Text("Home first, then the tailnet: when the one in use (●) stops answering, the next is used, and home again once it answers. Her host tells this window its own; add one by hand (Tailscale Serve's https address, say).", 12, opacity: 0.7),
                addrList, Ui.Row(addrBox, addrAdd));

            var device = Ui.Column(6,
                Ui.Text("This device", 16, FontWeight.SemiBold),
                Ui.Text($"Paired as \"{profile.Device}\" with {profile.Host}" + (string.IsNullOrEmpty(profile.Resident) ? "" : $" (resident {profile.Resident})") + ".", opacity: 0.85),
                Ui.Text("Its key is kept " + KeyStore.Describe(profile.KeyIn) + ".", opacity: 0.85),
                Ui.Text($"Profile: {profile.Name}, in {profile.Dir}", 12, opacity: 0.6),
                unpair);

            return new ScrollViewer { Content = Ui.Column(22, herPart, mine, addresses, device).With(p => p.Margin = new Thickness(16, 12)) };
        }

        async Task LoadSettings()
        {
            if (client == null) return;
            HostStatus st; Dictionary<string, object> hers; bool mayHers;
            try { st = await client.Status(); var h = await client.HerSettings(); hers = h.settings; mayHers = h.mayChange; }
            catch (HostException e) { Say(e.Message); return; }
            herPart.Children.Clear();
            herPart.Children.Add(Ui.Text("Her switches", 16, FontWeight.SemiBold));
            if (!st.MayChange) herPart.Children.Add(Ui.Text($"From here ({st.Place ?? "outside the house"}) her things are shown, but they can only be changed from the house's network or the tailnet.", 12, opacity: 0.75));
            if (st.Napping) herPart.Children.Add(Ui.Text("She's napping: her switches wake with a window of hers.", 12, opacity: 0.75));
            foreach (var sw in st.Switches)
            {
                var t = new ToggleSwitch { Content = sw.Name, IsChecked = sw.Wanted, IsEnabled = st.MayChange };
                var id = sw.Id;
                t.IsCheckedChanged += async (_, __) => { await Try(() => client.SetSwitch(id, t.IsChecked == true)); await LoadSettings(); };
                herPart.Children.Add(Ui.Column(0, t, Ui.Text(sw.On ? "on" : (string.IsNullOrEmpty(sw.Why) ? "off" : sw.Why), 11, opacity: 0.6)));
            }
            var acts = Ui.Row();
            if (st.AnyOffByHost && st.MayChange) acts.Children.Add(Ui.Btn("Turn back on what the host turned off", async () => { await Try(() => client.Resume()); await LoadSettings(); }));
            acts.Children.Add(Ui.Btn("Try her model again", async () =>
            {
                try { Say(await client.CheckModel() ? "Her model answered." : "Her model didn't answer."); } catch (HostException e) { Say(e.Message); }
                await LoadSettings();
            }));
            herPart.Children.Add(acts);

            herPart.Children.Add(Ui.Text("Her models", 16, FontWeight.SemiBold).With(t => t.Margin = new Thickness(0, 12, 0, 0)));
            herPart.Children.Add(Ui.Text(!st.ModelAttached ? "Her model isn't answering" + (string.IsNullOrEmpty(st.ModelTrouble) ? "." : $" ({st.ModelTrouble}).") : "Changed in the Harbor, with their keys.", 12, opacity: 0.7));
            foreach (var j in st.Jobs) herPart.Children.Add(Ui.Text($"{j.Name}: {j.Model}", 13));

            herPart.Children.Add(Ui.Text("Her settings the host uses", 16, FontWeight.SemiBold).With(t => t.Margin = new Thickness(0, 12, 0, 0)));
            foreach (var kv in hers.OrderBy(k => SettingNames.ContainsKey(k.Key) ? 0 : 1).ThenBy(k => k.Key))
            {
                var key = kv.Key;
                if (kv.Value is bool b)
                {
                    var t = new ToggleSwitch { Content = SettingNames.TryGetValue(key, out var n) ? n : key, IsChecked = b, IsEnabled = mayHers };
                    t.IsCheckedChanged += async (_, __) => await Try(async () => { await client.SetHerSettings(new Dictionary<string, object> { [key] = t.IsChecked == true }); });
                    herPart.Children.Add(t);
                }
                else herPart.Children.Add(Ui.Text($"{key}: {(kv.Value is string s ? s : Json.Write(kv.Value))}", 13, opacity: 0.85));
            }
        }
    }
}
