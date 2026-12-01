// Her vault, in the window (host/API.md, "Her vault"): her folders and notes at the left, a note at the right, read
// (her Markdown, drawn) or changed (plain text, saved back to her home on the host). A note she shows with open_note
// opens here by itself. Her key files are never in the list: the host doesn't hand them to any window.
// Her live scripts (```dataviewjs, ```jade-js, inline `$= …`) run on the host while a note is read here, and her
// templates go in from the editor's { } button (host/templates.cjs); notes from other apps come in with Import…
// (host/notes_import.cjs).
using System;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using PandoraDee.Client;

namespace PandoraDee.Window
{
    public partial class MainWindow
    {
        string folder = "/";
        VaultFile note;       // the note shown (null: none yet)
        bool editing, dirty, loadingNote, vaultShown;
        string newIn;         // a new note being written, in this folder (null: an existing one)

        void ShowSide(bool vault) => ShowView(vault ? "vault" : "chats");
        /// <summary>Her chats, her vault, or the settings: one at a time, its tab lit.</summary>
        void ShowView(string v)
        {
            Visibility Is(string x) => v == x ? Visibility.Visible : Visibility.Collapsed;
            ChatSide.Visibility = ChatMain.Visibility = Is("chats");
            VaultSide.Visibility = VaultMain.Visibility = Is("vault");
            SettingsSide.Visibility = SettingsMain.Visibility = Is("settings");
            Style S(string x) => v == x ? (Style)FindResource("Solid") : (Style)FindResource(typeof(Button));
            ChatsTab.Style = S("chats"); VaultTab.Style = S("vault"); SettingsTab.Style = S("settings");
        }
        void ChatsTab_Click(object sender, RoutedEventArgs e) => ShowSide(false);
        async void VaultTab_Click(object sender, RoutedEventArgs e) => await ShowVault();
        async Task ShowVault()
        {
            ShowSide(true);
            if (!vaultShown) { vaultShown = true; await LoadFolder(folder); }
        }

        async Task LoadFolder(string path)
        {
            if (client == null) return;
            VaultNote.Text = "";
            try
            {
                var items = await client.VaultList(path);
                folder = path; FolderPath.Text = path; UpButton.IsEnabled = path != "/";
                suppressVault = true; VaultItems.ItemsSource = items; VaultItems.SelectedItem = null; suppressVault = false;
            }
            catch (Exception e) { VaultNote.Text = e.Message; }
        }
        static string FolderOf(string p) { var i = (p ?? "/").TrimEnd('/').LastIndexOf('/'); return i <= 0 ? "/" : p.Substring(0, i); }
        async void Up_Click(object sender, RoutedEventArgs e) { if (folder != "/") await LoadFolder(FolderOf(folder)); }

        bool suppressVault;
        async void VaultItems_SelectionChanged(object sender, SelectionChangedEventArgs e)
        {
            if (suppressVault) return;
            if (VaultItems.SelectedItem is VaultItem it) { if (it.Dir) await LoadFolder(it.Path); else await OpenNote(it.Path); }
            else if (VaultItems.SelectedItem is VaultHit h) await OpenNote(h.Path);
        }

        async void VaultSearch_KeyDown(object sender, KeyEventArgs e)
        {
            if (e.Key != Key.Enter || client == null) return;
            e.Handled = true;
            var q = VaultSearch.Text.Trim();
            if (q.Length == 0) { await LoadFolder(folder); return; }
            try
            {
                var hits = await client.VaultSearch(q);
                suppressVault = true; VaultItems.ItemsSource = hits; VaultItems.SelectedItem = null; suppressVault = false;
                FolderPath.Text = hits.Count == 0 ? $"Nothing found for “{q}”" : $"{hits.Count} found for “{q}”";
            }
            catch (Exception ex) { VaultNote.Text = ex.Message; }
        }

        /// <summary>Whether it's all right to leave the note shown (its changes saved, or the person lets them go).</summary>
        bool MayLeave()
        {
            if (!editing || !dirty) return true;
            return MessageBox.Show(this, "Leave this note without saving your changes?", "Pandora Dee", MessageBoxButton.YesNo, MessageBoxImage.Question) == MessageBoxResult.Yes;
        }

        async Task OpenNote(string path, string mode = "read")
        {
            if (client == null || !MayLeave()) return;
            VaultNote.Text = ""; loadingNote = true;
            try
            {
                var f = await client.VaultRead(path);
                note = f; newIn = null;
                NoteTitle.Text = f.Path; NoteTitle.ToolTip = $"{f.Path} · {f.Size:0} bytes";
                ShowRead();
                if (mode == "edit" || mode == "split") BeginEdit();
            }
            catch (Exception e) { VaultNote.Text = e.Message; }
            finally { loadingNote = false; }
        }

        void ShowRead()
        {
            editing = dirty = false;
            NewName.Visibility = Visibility.Collapsed; NoteTitle.Visibility = Visibility.Visible;
            NoteEditor.Visibility = Visibility.Collapsed; NoteScroller.Visibility = Visibility.Visible;
            EditButton.Visibility = ReloadButton.Visibility = note != null ? Visibility.Visible : Visibility.Collapsed;
            SaveButton.Visibility = CancelButton.Visibility = TemplateButton.Visibility = Visibility.Collapsed;
            var t = note?.Text ?? "";
            // her notes are Markdown; anything else is shown as it is
            NoteView.Markdown = note == null || note.Path.EndsWith(".md", StringComparison.OrdinalIgnoreCase) || note.Path.EndsWith(".markdown", StringComparison.OrdinalIgnoreCase) ? t : "```\n" + t.Replace("```", "`​``") + "\n```";
            NoteScroller.ScrollToTop();
            if (note != null && NoteScripts.HasScripts(t) && note.Path.EndsWith(".md", StringComparison.OrdinalIgnoreCase)) _ = RunScripts(note);
        }
        /// <summary>Her live scripts, run on the host as her Atelier runs them, and drawn in place of their code.</summary>
        async Task RunScripts(VaultFile f)
        {
            if (client == null) return;
            VaultNote.Text = "Running her note's scripts…";
            try
            {
                var shown = await client.VaultShown(f.Path);
                if (note != f || editing) return; // another note, or the person began changing this one
                VaultNote.Text = shown.Off ? "Her live note scripts are switched off (her Settings: tplOn)." : "";
                if (!shown.Off) { var off = NoteScroller.VerticalOffset; NoteView.Markdown = shown.Markdown; NoteScroller.ScrollToVerticalOffset(off); }
            }
            catch (Exception e) { if (note == f) VaultNote.Text = "Her note's scripts didn't run: " + e.Message; }
        }
        void BeginEdit()
        {
            editing = true; dirty = false;
            loadingNote = true; NoteEditor.Text = note?.Text ?? ""; loadingNote = false;
            NoteScroller.Visibility = Visibility.Collapsed; NoteEditor.Visibility = Visibility.Visible;
            EditButton.Visibility = ReloadButton.Visibility = Visibility.Collapsed;
            SaveButton.Visibility = CancelButton.Visibility = TemplateButton.Visibility = Visibility.Visible;
            NoteEditor.Focus();
        }
        void NoteEditor_TextChanged(object sender, TextChangedEventArgs e) { if (!loadingNote) dirty = true; }
        void Edit_Click(object sender, RoutedEventArgs e) { if (note != null) BeginEdit(); }
        void Cancel_Click(object sender, RoutedEventArgs e)
        {
            if (!MayLeave()) return;
            if (newIn != null) { newIn = null; note = null; NoteTitle.Text = "Her vault"; NoteView.Markdown = ""; }
            ShowRead();
        }
        async void Reload_Click(object sender, RoutedEventArgs e) { if (note != null) await OpenNote(note.Path); }

        void NewNote_Click(object sender, RoutedEventArgs e)
        {
            if (!MayLeave()) return;
            ShowSide(true);
            note = null; newIn = folder; VaultNote.Text = "";
            NoteTitle.Visibility = Visibility.Collapsed; NewName.Visibility = Visibility.Visible; NewName.Text = "";
            BeginEdit();
            NewName.Focus();
        }

        async void Save_Click(object sender, RoutedEventArgs e)
        {
            if (client == null || !editing) return;
            VaultNote.Text = ""; SaveButton.IsEnabled = false;
            try
            {
                string path; double? mtime;
                if (newIn != null)
                {
                    var name = (NewName.Text ?? "").Trim().Replace('\\', '/').Trim('/');
                    if (name.Length == 0) { VaultNote.Text = "Give the new note a name first."; return; }
                    if (!System.IO.Path.HasExtension(name)) name += ".md";
                    path = (newIn == "/" ? "" : newIn) + "/" + name; mtime = null;
                }
                else { path = note.Path; mtime = note.Mtime; }
                var text = NoteEditor.Text;
                var at = await client.VaultWrite(path, text, mtime);
                var made = newIn != null;
                note = new VaultFile { Path = path, Text = text, Mtime = at, Size = System.Text.Encoding.UTF8.GetByteCount(text) };
                newIn = null; NoteTitle.Text = path;
                ShowRead();
                if (made) await LoadFolder(folder);
            }
            catch (HostException ex) when (ex.Status == 409)
            {
                VaultNote.Text = ex.Message + " Your text is still here: copy what you need, then Reload to see the note as it is now.";
                ReloadButton.Visibility = Visibility.Visible;
            }
            catch (Exception ex) { VaultNote.Text = ex.Message; }
            finally { SaveButton.IsEnabled = true; }
        }

        /// <summary>The path of the note being written (an existing one, or a new one by the name given so far).</summary>
        string EditingPath()
        {
            if (newIn == null) return note?.Path;
            var name = (NewName.Text ?? "").Trim().Replace('\\', '/').Trim('/');
            if (name.Length == 0) name = "Untitled";
            if (!System.IO.Path.HasExtension(name)) name += ".md";
            return (newIn == "/" ? "" : newIn) + "/" + name;
        }

        /// <summary>The editor's { }: her templates to insert, the tags already in this note to run, or (with none yet)
        /// her Atelier's example template to begin with.</summary>
        async void Template_Click(object sender, RoutedEventArgs e)
        {
            if (client == null || !editing) return;
            VaultTemplates list;
            try { list = await client.VaultTemplates(); }
            catch (Exception ex) { VaultNote.Text = ex.Message; return; }
            var menu = new ContextMenu { PlacementTarget = TemplateButton, Placement = System.Windows.Controls.Primitives.PlacementMode.Bottom };
            foreach (var t in list.Templates)
            {
                var it = new MenuItem { Header = t.Name, ToolTip = t.Path };
                it.Click += async (_, __) => await PutTemplate(() => client.RenderTemplate(EditingPath(), t.Path), NoteEditor.Text.Trim().Length == 0, $"Inserted {t.Name}.");
                menu.Items.Add(it);
            }
            if (NoteScripts.HasTags(NoteEditor.Text))
            {
                if (menu.Items.Count > 0) menu.Items.Add(new Separator());
                var run = new MenuItem { Header = "⟳ Run the <% %> tags in this note" };
                run.Click += async (_, __) => await PutTemplate(() => client.RunTemplateTags(EditingPath(), NoteEditor.Text), true, "Ran the template tags.");
                menu.Items.Add(run);
            }
            if (list.Templates.Count == 0)
            {
                var mk = new MenuItem { Header = $"＋ Create an example template in {list.Dir}", ToolTip = $"Templates are notes in {list.Dir}. They use Templater tags like <% tp.date.now() %>." };
                mk.Click += async (_, __) =>
                {
                    try { var p = await client.ExampleTemplate(); VaultNote.Text = $"Made {p}. Press {{ }} again to use it."; }
                    catch (Exception ex) { VaultNote.Text = ex.Message; }
                };
                menu.Items.Add(mk);
            }
            menu.IsOpen = true;
        }
        async Task PutTemplate(Func<Task<Rendered>> render, bool all, string said)
        {
            VaultNote.Text = "";
            try
            {
                var r = await render();
                if (!editing) return;
                var (text, caret) = NoteScripts.Insert(NoteEditor.Text, NoteEditor.SelectionStart, NoteEditor.SelectionLength, r, all);
                NoteEditor.Text = text; NoteEditor.CaretIndex = Math.Min(caret, text.Length); NoteEditor.Focus();
                dirty = true; VaultNote.Text = said + " Save to keep it.";
            }
            catch (Exception ex) { VaultNote.Text = ex.Message; }
        }

        /// <summary>Notes from other apps, picked on this computer, into her vault (under /Imported, with a short report).</summary>
        async void ImportNotes_Click(object sender, RoutedEventArgs e)
        {
            if (client == null) return;
            var d = new Microsoft.Win32.OpenFileDialog
            {
                Multiselect = true, Title = "Bring notes into her vault",
                Filter = "Notes from other apps|*.zip;*.json;*.md;*.markdown;*.txt;*.html;*.htm;*.docx;*.pdf;*.sdocx|All files|*.*",
            };
            if (d.ShowDialog(this) != true || d.FileNames.Length == 0) return;
            const long Max = 32L * 1024 * 1024;
            long total = 0; foreach (var f in d.FileNames) total += new System.IO.FileInfo(f).Length;
            if (total > Max) { VaultNote.Text = $"That's {total / 1048576.0:0.#} MB: one import takes 32 MB in all. Bring them in a few at a time."; return; }
            var files = d.FileNames.Select(f => new Outgoing { Name = System.IO.Path.GetFileName(f), Data = System.IO.File.ReadAllBytes(f) }).ToList();
            ImportButton.IsEnabled = false; VaultNote.Text = $"Bringing in {files.Count} file{(files.Count == 1 ? "" : "s")}…";
            try
            {
                var r = await client.ImportNotes(files);
                var where = r.Into.Count == 1 ? r.Into[0] : "/Imported";
                VaultNote.Text = r.Leaves > 0
                    ? $"Imported {r.Leaves} lea{(r.Leaves == 1 ? "f" : "ves")} into {where}{(r.Trashed > 0 ? $" ({r.Trashed} from the Keep trash left out)" : "")}{(r.Skipped.Count > 0 ? $"; {r.Skipped.Count} not imported, see the report" : "")}."
                    : r.Skipped.Count > 0 ? r.Skipped[0] : "Nothing to import.";
                ShowSide(true); vaultShown = true;
                if (r.Leaves > 0 || r.Report != null) { var keep = VaultNote.Text; await LoadFolder(where); VaultNote.Text = keep; if (r.Report != null) { await OpenNote(r.Report); VaultNote.Text = keep; } }
            }
            catch (Exception ex) { VaultNote.Text = ex.Message; }
            finally { ImportButton.IsEnabled = true; }
        }

        /// <summary>She showed a note (open_note): open it here, and let the person know if the window is behind others.</summary>
        async Task OnShow(Change ch)
        {
            if (string.IsNullOrEmpty(ch.Path)) return;
            if (editing && dirty) { VaultNote.Text = $"She opened {ch.Path}: save or cancel your changes here to see it."; Flash(); return; }
            vaultShown = true; ShowSide(true);
            await LoadFolder(FolderOf(ch.Path)); // the folder it's in, at the left
            await OpenNote(ch.Path, ch.Mode ?? "read");
            if (!IsActive) Flash();
        }
    }
}
