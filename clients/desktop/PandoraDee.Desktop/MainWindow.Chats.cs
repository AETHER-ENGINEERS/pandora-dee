// Her chats: the list every device of hers sees, one chat's messages with her tool steps folded, the box to talk with
// her, Stop, files to send, and a chat's own actions (edit and ask again, retry, branch, rename, delete).
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Input.Platform;
using Avalonia.Interactivity;
using Avalonia.Layout;
using Avalonia.Media;
using Avalonia.Platform.Storage;
using Avalonia.Threading;
using PandoraDee.Client;

namespace PandoraDee.Desktop
{
    public sealed partial class MainWindow
    {
        readonly ListBox chatList = new ListBox();
        readonly StackPanel messages = new StackPanel { Spacing = 10, Margin = new Thickness(12) };
        readonly ScrollViewer messagesScroll = new ScrollViewer();
        readonly TextBlock chatTitle = Ui.Text("A new chat", 16, FontWeight.SemiBold);
        readonly TextBox input = new TextBox { AcceptsReturn = true, TextWrapping = TextWrapping.Wrap, MinHeight = 44, MaxHeight = 200, PlaceholderText = "Say something to her" };
        readonly WrapPanel pending = new WrapPanel();
        readonly List<Outgoing> files = new List<Outgoing>();
        Button sendBtn, stopBtn, renameBtn, deleteBtn;
        string currentChat;
        Chat shown;
        Turn running;
        int editingAt = -1;
        bool loadingList;

        Control BuildChats()
        {
            var newChat = Ui.Btn("New chat", () => { currentChat = null; shown = null; editingAt = -1; chatList.SelectedItem = null; RenderChat(); input.Focus(); });
            newChat.HorizontalAlignment = HorizontalAlignment.Stretch; newChat.Margin = new Thickness(0, 0, 0, 8);
            var left = new DockPanel { Width = 250, Margin = new Thickness(0, 8, 8, 0) };
            DockPanel.SetDock(newChat, Dock.Top); left.Children.Add(newChat); left.Children.Add(chatList);
            chatList.SelectionChanged += async (_, __) =>
            {
                if (loadingList || !(chatList.SelectedItem is ListBoxItem li) || !(li.Tag is string id) || id == currentChat) return;
                editingAt = -1;
                await ShowChat(id);
            };

            renameBtn = Ui.Btn("Rename", async () =>
            {
                if (currentChat == null) return;
                var t = await Ui.Ask(this, "A new name for this chat", shown?.Title);
                if (string.IsNullOrWhiteSpace(t)) return;
                await Try(() => client.Rename(currentChat, t.Trim()));
                await LoadChats(currentChat); await ShowChat(currentChat);
            });
            deleteBtn = Ui.Btn("Delete", async () =>
            {
                if (currentChat == null) return;
                if (!await Ui.Confirm(this, $"Delete \"{shown?.Title}\"? It goes from every device of hers.", "Delete")) return;
                await Try(() => client.Delete(currentChat));
                currentChat = null; shown = null; RenderChat(); await LoadChats(null);
            });
            var head = new DockPanel { Margin = new Thickness(0, 8, 0, 4) };
            var acts = Ui.Row(renameBtn, deleteBtn); DockPanel.SetDock(acts, Dock.Right); head.Children.Add(acts);
            chatTitle.VerticalAlignment = VerticalAlignment.Center; head.Children.Add(chatTitle);

            sendBtn = Ui.Btn("Send", async () => await Send()); sendBtn.Classes.Add("accent");
            stopBtn = Ui.Btn("Stop", async () => { if (running != null) await Try(() => client.Stop(running.Id)); }, "She stops between steps.");
            stopBtn.IsVisible = false;
            var attach = Ui.Btn("📎", async () => await PickFiles(), "Send files with your message: they're saved in her vault, text is read to her, pictures shown to her.");
            input.AddHandler(KeyDownEvent, async (s, e) =>
            {
                // pasting: files copied in the file manager, or a picture, go with the message; text pastes as text
                if (e.Key == Key.V && (e.KeyModifiers & (KeyModifiers.Control | KeyModifiers.Meta)) != 0 && (e.KeyModifiers & (KeyModifiers.Shift | KeyModifiers.Alt)) == 0)
                {
                    e.Handled = true; await Paste(); return;
                }
                if (e.Key != Key.Enter) return;
                var shift = (e.KeyModifiers & KeyModifiers.Shift) != 0; var ctrl = (e.KeyModifiers & (KeyModifiers.Control | KeyModifiers.Meta)) != 0;
                if (profile.EnterSends ? !shift : ctrl) { e.Handled = true; await Send(); }
            }, RoutingStrategies.Tunnel);
            input.FontSize = profile.TextSize;
            var buttons = Ui.Row(attach, stopBtn, sendBtn); buttons.VerticalAlignment = VerticalAlignment.Bottom; buttons.Margin = new Thickness(8, 0, 0, 0);
            var composer = new DockPanel { Margin = new Thickness(0, 6, 0, 0) };
            DockPanel.SetDock(pending, Dock.Top); composer.Children.Add(pending);
            DockPanel.SetDock(buttons, Dock.Right); composer.Children.Add(buttons);
            composer.Children.Add(input);

            messagesScroll.Content = messages;
            var right = new DockPanel();
            DockPanel.SetDock(head, Dock.Top); right.Children.Add(head);
            DockPanel.SetDock(composer, Dock.Bottom); right.Children.Add(composer);
            right.Children.Add(new Border { BorderThickness = new Thickness(1), BorderBrush = new SolidColorBrush(Color.FromArgb(40, 128, 128, 128)), CornerRadius = new CornerRadius(6), Child = messagesScroll });

            var g = new Grid { ColumnDefinitions = new ColumnDefinitions("Auto,*") };
            Grid.SetColumn(right, 1);
            g.Children.Add(left); g.Children.Add(right);
            RenderChat();
            return g;
        }

        async Task Try(Func<Task> act)
        {
            try { await act(); }
            catch (HostException e) { Say(e.Message); }
        }

        async Task LoadChats(string select)
        {
            if (client == null) return;
            List<ChatInfo> list;
            try { list = await client.Chats(); }
            catch (HostException e) { Say(e.Message); return; }
            loadingList = true;
            try
            {
                chatList.Items.Clear();
                foreach (var c in list) chatList.Items.Add(new ListBoxItem { Content = c.Title, Tag = c.Id });
                if (select != null)
                {
                    var li = chatList.Items.OfType<ListBoxItem>().FirstOrDefault(x => (string)x.Tag == select);
                    chatList.SelectedItem = li;
                }
            }
            finally { loadingList = false; }
            if (select != null && select != currentChat && list.Any(x => x.Id == select)) await ShowChat(select);
        }

        async Task ShowChat(string id, bool keepScroll = false)
        {
            Chat c;
            try { c = await client.Chat(id); }
            catch (HostException e) { Say(e.Message); return; }
            if (c == null) { if (id == currentChat) { currentChat = null; shown = null; RenderChat(); } return; }
            var atEnd = !keepScroll || messagesScroll.Offset.Y + messagesScroll.Viewport.Height >= messagesScroll.Extent.Height - 30;
            currentChat = id; shown = c;
            if (profile.LastChat != id) { profile.LastChat = id; profile.Save(); }
            RenderChat();
            if (atEnd) Dispatcher.UIThread.Post(() => messagesScroll.ScrollToEnd(), DispatcherPriority.Background);
        }

        void RenderChat()
        {
            chatTitle.Text = shown?.Title ?? "A new chat";
            renameBtn.IsEnabled = deleteBtn.IsEnabled = shown != null;
            messages.Children.Clear();
            if (shown == null)
            {
                messages.Children.Add(Ui.Text("Say something to her below. Her chats are kept on her host, so every device of hers sees them.", opacity: 0.7));
                return;
            }
            var results = shown.Messages.Where(m => m.Role == "tool" && m.For != null).GroupBy(m => m.For).ToDictionary(g => g.Key, g => g.First());
            var lastAssistant = shown.Messages.FindLastIndex(m => m.Role == "assistant");
            // a tool's result is shown inside the step that called it; one whose call isn't here is shown on its own
            var calls = new HashSet<string>(shown.Messages.SelectMany(x => x.ToolCalls).Select(tc => tc.Id).Where(x => x != null));
            for (var i = 0; i < shown.Messages.Count; i++)
            {
                var m = shown.Messages[i]; var at = i;
                if (m.Role == "tool" && m.For != null && calls.Contains(m.For)) continue;
                if (m.Role == "user") messages.Children.Add(Mine(m, at));
                else if (m.Role == "assistant") { var h = Hers(m, at, results, at == lastAssistant); if (h != null) messages.Children.Add(h); }
                else if (m.Role == "tool" && profile.ShowSteps) messages.Children.Add(Step("↳ " + (m.ToolName ?? "a tool"), m.Content, m.ToolFailed));
            }
            if (running != null && running.Chat == currentChat) messages.Children.Add(Ui.Text("She's working…", opacity: 0.6));
        }

        Control Mine(ChatMessage m, int at)
        {
            var words = Ui.Words(m.Display ?? m.Content, profile.TextSize);
            var col = Ui.Column(4, words);
            foreach (var a in m.Attachments) col.Children.Add(Ui.Text($"{a.Icon} {a.Name}  ({a.Path})", 12, opacity: 0.8));
            if (!string.IsNullOrEmpty(m.Via)) col.Children.Add(Ui.Text("from " + m.Via, 11, opacity: 0.55));
            var b = new Border { Child = col, Padding = new Thickness(10, 7), CornerRadius = new CornerRadius(10), HorizontalAlignment = HorizontalAlignment.Right, MaxWidth = 640, Background = new SolidColorBrush(Color.FromArgb(46, App.Violet.R, App.Violet.G, App.Violet.B)) };
            var menu = new ContextMenu();
            menu.Items.Add(Item("Edit and ask again", () => { editingAt = at; input.Text = m.Display ?? m.Content; input.Focus(); Say("Editing your message: Send goes back to it and asks her again from there (what came after goes from this chat)."); }));
            menu.Items.Add(Item("Branch from here", async () => await BranchAt(at + 1)));
            menu.Items.Add(Item("Copy", async () => await Copy(m.Display ?? m.Content)));
            b.ContextMenu = menu;
            ToolTip.SetTip(b, "Right-click: edit and ask again, branch from here, copy");
            return b;
        }

        Control Hers(ChatMessage m, int at, Dictionary<string, ChatMessage> results, bool latest)
        {
            var col = Ui.Column(6);
            if (profile.ShowThinking && !string.IsNullOrEmpty(m.Thinking)) col.Children.Add(Step("💭 her thinking", m.Thinking, false));
            if (!string.IsNullOrEmpty(m.Content)) col.Children.Add(Md.Render(m.Content, profile.TextSize));
            if (!string.IsNullOrEmpty(m.Error)) col.Children.Add(Ui.Text(m.Error, profile.TextSize, opacity: 0.6).With(t => t.FontStyle = FontStyle.Italic));
            if (m.ToolCalls.Count > 0)
            {
                if (profile.ShowSteps)
                    foreach (var tc in m.ToolCalls)
                    {
                        results.TryGetValue(tc.Id ?? "", out var res);
                        var args = tc.Arguments is string s ? s : Json.Write(tc.Arguments);
                        col.Children.Add(Step("🔧 " + tc.Name, "asked: " + args + (res != null ? "\n\ngave back (it may quote untrusted pages):\n" + res.Content : ""), res != null && res.ToolFailed));
                    }
                else col.Children.Add(Ui.Text(m.ToolCalls.Count == 1 ? "(a tool step)" : $"({m.ToolCalls.Count} tool steps)", 12, opacity: 0.55));
            }
            if (col.Children.Count == 0) return null;
            if (!string.IsNullOrEmpty(m.Model)) col.Children.Add(Ui.Text(m.Model, 11, opacity: 0.5));
            var b = new Border { Child = col, Padding = new Thickness(10, 7), CornerRadius = new CornerRadius(10), HorizontalAlignment = HorizontalAlignment.Left, MaxWidth = 760, Background = new SolidColorBrush(Color.FromArgb(22, 128, 128, 128)) };
            var menu = new ContextMenu();
            if (latest) menu.Items.Add(Item("Ask her again", async () => await Begin(() => client.Retry(currentChat))));
            menu.Items.Add(Item("Branch from here", async () => await BranchAt(at + 1)));
            menu.Items.Add(Item("Copy", async () => await Copy(m.Content ?? "")));
            b.ContextMenu = menu;
            return b;
        }

        Control Step(string head, string text, bool failed) => new Expander
        {
            Header = Ui.Text(head + (failed ? "  (failed)" : ""), 12, opacity: 0.8),
            Content = Ui.Words(text, Math.Max(10, profile.TextSize - 2)).With(w => w.FontFamily = new FontFamily("monospace")),
            HorizontalAlignment = HorizontalAlignment.Stretch,
        };

        async Task Copy(string text) { if (Clipboard != null) await Clipboard.SetTextAsync(text ?? ""); }

        static MenuItem Item(string header, Action act) { var i = new MenuItem { Header = header }; i.Click += (_, __) => act(); return i; }

        async Task BranchAt(int upto)
        {
            if (currentChat == null) return;
            try
            {
                var id = await client.Branch(currentChat, upto);
                await LoadChats(id); await ShowChat(id);
                Say("A new chat, from there. The first is as it was.");
            }
            catch (HostException e) { Say(e.Message); }
        }

        async Task PickFiles()
        {
            var picked = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions { AllowMultiple = true, Title = "Files to send her" });
            await AddFiles(picked);
        }

        /// <summary>Ctrl+V (⌘V): files from the clipboard, else a picture, are added to the message; else its text is pasted.</summary>
        async Task Paste()
        {
            var cb = Clipboard; if (cb == null) return;
            try
            {
                var items = await cb.TryGetFilesAsync();
                var picked = items?.OfType<IStorageFile>().ToList();
                if (picked != null && picked.Count > 0) { await AddFiles(picked); return; }
                using (var bmp = await cb.TryGetBitmapAsync())
                {
                    if (bmp != null)
                    {
                        var ms = new MemoryStream(); bmp.Save(ms);
                        if (files.Count >= 10) { Say("Ten files at most in a message."); return; }
                        files.Add(new Outgoing { Name = "pasted picture " + DateTime.Now.ToString("HH.mm.ss") + ".png", Data = ms.ToArray(), Type = "image/png" });
                        RenderPending(); Say("The picture goes with your next message.");
                        return;
                    }
                }
                var text = await cb.TryGetTextAsync();
                if (string.IsNullOrEmpty(text)) return;
                var s = input.Text ?? ""; var a = Math.Min(input.SelectionStart, input.SelectionEnd); var b = Math.Max(input.SelectionStart, input.SelectionEnd);
                a = Math.Clamp(a, 0, s.Length); b = Math.Clamp(b, a, s.Length);
                input.Text = s.Substring(0, a) + text + s.Substring(b);
                input.CaretIndex = a + text.Length;
            }
            catch (Exception e) { Say("Nothing could be pasted from the clipboard (" + e.Message + ")."); }
        }

        async Task AddFiles(IEnumerable<IStorageFile> picked)
        {
            foreach (var f in picked)
            {
                using (var s = await f.OpenReadAsync())
                {
                    if (s.Length > 25L * 1024 * 1024) { Say(f.Name + " is bigger than 25 MB."); continue; }
                    var ms = new MemoryStream(); await s.CopyToAsync(ms);
                    if (files.Count >= 10) { Say("Ten files at most in a message."); break; }
                    files.Add(new Outgoing { Name = f.Name, Data = ms.ToArray(), Type = "" });
                }
            }
            RenderPending();
        }

        void RenderPending()
        {
            pending.Children.Clear();
            foreach (var f in files.ToList())
            {
                var x = Ui.Btn("✕", () => { files.Remove(f); RenderPending(); }); x.Padding = new Thickness(6, 0);
                pending.Children.Add(new Border { Margin = new Thickness(0, 0, 6, 6), Padding = new Thickness(8, 2), CornerRadius = new CornerRadius(8), Background = new SolidColorBrush(Color.FromArgb(30, 128, 128, 128)), Child = Ui.Row(Ui.Text("📎 " + f.Name, 12), x) });
            }
        }

        async Task Send()
        {
            var text = (input.Text ?? "").Trim();
            if (client == null || running != null || (text.Length == 0 && files.Count == 0)) return;
            var at = editingAt; var chat = currentChat; var outgoing = files.ToList();
            await Begin(async () =>
            {
                var t = at >= 0 && chat != null ? await client.Edit(chat, at, text) : await client.Say(text, chat, outgoing);
                input.Text = ""; files.Clear(); RenderPending(); editingAt = -1;
                return t;
            });
        }

        /// <summary>Start a turn (a message, an edit, a retry) and follow it to its end.</summary>
        async Task Begin(Func<Task<Turn>> start)
        {
            Turn t;
            try { t = await start(); }
            catch (HostException e) { Say(e.Message); return; }
            running = t; stopBtn.IsVisible = true; sendBtn.IsEnabled = false; Say("");
            if (t.Chat != currentChat) { currentChat = t.Chat; await LoadChats(t.Chat); }
            await ShowChat(t.Chat);
            try
            {
                var c = client;
                t = await Task.Run(() => Talk.Follow(c, t));
                if (t.State == "failed") Say(t.Error ?? "She couldn't answer right now.");
                else if (t.State == "stopped") Say("Stopped.");
            }
            catch (HostException e) { Say(e.Message); }
            finally { running = null; stopBtn.IsVisible = false; sendBtn.IsEnabled = true; }
            if (currentChat == t.Chat) await ShowChat(t.Chat);
        }
    }
}
