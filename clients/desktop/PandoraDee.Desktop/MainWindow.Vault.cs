// Her vault: her folders and notes, the real ones in her home on the host. A note is read here and edited as plain
// text; Save writes it back unless someone changed it since it was opened (then nothing is written, and the text is
// kept). New note, and a search of her notes (words, or a #tag). Her key files are never listed.
using System;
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
        readonly ListBox vaultList = new ListBox();
        readonly TextBlock vaultWhere = Ui.Text("/", 13, FontWeight.SemiBold);
        readonly TextBox vaultSearch = Ui.Box("search her notes: words, or a #tag");
        readonly TextBlock noteName = Ui.Text("", 15, FontWeight.SemiBold);
        readonly SelectableTextBlock noteText = new SelectableTextBlock { TextWrapping = TextWrapping.Wrap };
        readonly TextBox noteEdit = new TextBox { AcceptsReturn = true, TextWrapping = TextWrapping.Wrap, IsVisible = false, FontFamily = new FontFamily("monospace") };
        Button editBtn, saveBtn, cancelBtn;
        string vaultPath = "/";
        VaultFile note;

        Control BuildVault()
        {
            var up = Ui.Btn("↑", async () => await OpenFolder(ParentOf(vaultPath)), "The folder above");
            var newNote = Ui.Btn("New note", async () =>
            {
                var name = await Ui.Ask(this, "Its name (in " + vaultPath + ")", "A new note.md");
                if (string.IsNullOrWhiteSpace(name)) return;
                name = name.Trim(); if (!name.Contains('.')) name += ".md";
                var path = (vaultPath.TrimEnd('/') + "/" + name);
                try { await client.VaultWrite(path, "", null); await OpenFolder(vaultPath); await OpenNote(path, true); }
                catch (HostException e) { Say(e.Message); }
            });
            vaultSearch.KeyDown += async (_, e) => { if (e.Key == Avalonia.Input.Key.Enter) await Search(); };
            var bar = new DockPanel { Margin = new Thickness(0, 8, 0, 6) };
            var leftBar = Ui.Row(up, vaultWhere); DockPanel.SetDock(leftBar, Dock.Left); bar.Children.Add(leftBar);
            DockPanel.SetDock(newNote, Dock.Right); bar.Children.Add(newNote);
            vaultSearch.Margin = new Thickness(12, 0, 8, 0); bar.Children.Add(vaultSearch);

            vaultList.SelectionChanged += async (_, __) =>
            {
                if (!(vaultList.SelectedItem is ListBoxItem li)) return;
                if (li.Tag is VaultItem it) { if (it.Dir) await OpenFolder(it.Path); else await OpenNote(it.Path, false); }
                else if (li.Tag is VaultHit h) await OpenNote(h.Path, false);
            };

            editBtn = Ui.Btn("Edit", () => Editing(true));
            saveBtn = Ui.Btn("Save", async () => await SaveNote()); saveBtn.Classes.Add("accent");
            cancelBtn = Ui.Btn("Cancel", () => Editing(false));
            var noteBar = new DockPanel { Margin = new Thickness(0, 0, 0, 6) };
            var nb = Ui.Row(editBtn, saveBtn, cancelBtn); DockPanel.SetDock(nb, Dock.Right); noteBar.Children.Add(nb);
            noteName.VerticalAlignment = VerticalAlignment.Center; noteBar.Children.Add(noteName);
            var noteView = new DockPanel { Margin = new Thickness(12, 0, 0, 0) };
            DockPanel.SetDock(noteBar, Dock.Top); noteView.Children.Add(noteBar);
            noteView.Children.Add(new Panel { Children = { new ScrollViewer { Content = noteText }, noteEdit } });
            Editing(false);

            var g = new Grid { ColumnDefinitions = new ColumnDefinitions("300,*") };
            Grid.SetColumn(noteView, 1);
            g.Children.Add(vaultList); g.Children.Add(noteView);
            var all = new DockPanel();
            DockPanel.SetDock(bar, Dock.Top); all.Children.Add(bar); all.Children.Add(g);
            return all;
        }

        static string ParentOf(string p) { p = (p ?? "/").TrimEnd('/'); var i = p.LastIndexOf('/'); return i <= 0 ? "/" : p.Substring(0, i); }

        void Editing(bool on)
        {
            if (on && note == null) return;
            if (on) noteEdit.Text = note.Text;
            noteEdit.IsVisible = on; noteText.IsVisible = !on;
            editBtn.IsVisible = !on && note != null; saveBtn.IsVisible = cancelBtn.IsVisible = on;
            if (on) noteEdit.Focus();
        }

        async Task OpenFolder(string path)
        {
            if (client == null) return;
            try
            {
                var items = await client.VaultList(path);
                vaultPath = path; vaultWhere.Text = path;
                vaultList.Items.Clear();
                foreach (var it in items) vaultList.Items.Add(new ListBoxItem { Content = it.Icon + "  " + it.Name, Tag = it });
            }
            catch (HostException e) { Say(e.Message); }
        }

        async Task Search()
        {
            var q = (vaultSearch.Text ?? "").Trim();
            if (q.Length == 0) { await OpenFolder(vaultPath); return; }
            try
            {
                var hits = await client.VaultSearch(q);
                vaultWhere.Text = $"{hits.Count} found";
                vaultList.Items.Clear();
                foreach (var h in hits) vaultList.Items.Add(new ListBoxItem { Content = Ui.Column(2, Ui.Text("📝 " + h.Name), Ui.Text(h.Snippet, 11, opacity: 0.65)), Tag = h });
            }
            catch (HostException e) { Say(e.Message); }
        }

        async Task OpenNote(string path, bool edit)
        {
            try
            {
                note = await client.VaultRead(path);
                noteName.Text = note.Path; noteText.Text = note.Text; noteText.FontSize = profile.TextSize; noteEdit.FontSize = profile.TextSize;
                Editing(edit);
            }
            catch (HostException e) { Say(e.Message); }
        }

        async Task SaveNote()
        {
            if (note == null) return;
            try
            {
                var text = noteEdit.Text ?? "";
                note.Mtime = await client.VaultWrite(note.Path, text, note.Mtime);
                note.Text = text; noteText.Text = text; Editing(false); Say("Saved.");
            }
            catch (HostException e) when (e.Status == 409) { Say("Someone changed this note since it was opened, so nothing was written. Your text is still here: copy it, then open the note again."); }
            catch (HostException e) { Say(e.Message); }
        }
    }
}
