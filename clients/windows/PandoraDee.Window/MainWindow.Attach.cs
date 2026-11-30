// Attachments, in the window: pictures and files to send her with a message, as her Atelier attaches them. The 📎
// button, a picture pasted (Ctrl+V), or files dropped on the chat. They wait in a row above the box until Send; the
// host saves them in her vault under /attachments/<day>/, puts text files in the message, and shows her the pictures.
using System;
using System.Collections.ObjectModel;
using System.IO;
using System.Linq;
using System.Windows;
using System.Windows.Media.Imaging;
using PandoraDee.Client;

namespace PandoraDee.Window
{
    /// <summary>A file waiting to go with the next message.</summary>
    public sealed class PendingFile
    {
        public string Name { get; set; }
        public string Type { get; set; }
        public byte[] Data { get; set; }
        public string Icon => Type.StartsWith("image/") ? "\U0001F5BC" : "\U0001F4CE";
        public string Label => $"{Name} · {Size(Data.Length)}";
        static string Size(long n) => n < 1024 ? $"{n} B" : n < 1048576 ? $"{n / 1024.0:0.0} KB" : $"{n / 1048576.0:0.0} MB";
    }

    public partial class MainWindow
    {
        const long FileMax = 25L * 1024 * 1024;
        const int FilesMax = 10;
        readonly ObservableCollection<PendingFile> pending = new ObservableCollection<PendingFile>();

        static string TypeOf(string name)
        {
            switch ((Path.GetExtension(name) ?? "").ToLowerInvariant())
            {
                case ".png": return "image/png";
                case ".jpg": case ".jpeg": return "image/jpeg";
                case ".gif": return "image/gif";
                case ".webp": return "image/webp";
                case ".svg": return "image/svg+xml";
                case ".pdf": return "application/pdf";
                case ".md": case ".markdown": return "text/markdown";
                case ".txt": case ".log": return "text/plain";
                case ".csv": return "text/csv";
                case ".json": return "application/json";
                case ".html": case ".htm": return "text/html";
                default: return "application/octet-stream";
            }
        }

        void ShowPending()
        {
            if (Pending.ItemsSource == null) Pending.ItemsSource = pending;
            Pending.Visibility = pending.Count > 0 ? Visibility.Visible : Visibility.Collapsed;
        }
        void ClearPending() { pending.Clear(); ShowPending(); }

        bool AddBytes(string name, string type, byte[] data)
        {
            if (pending.Count >= FilesMax) { Note.Text = $"{FilesMax} files at most in one message."; return false; }
            if (data == null || data.Length == 0) { Note.Text = $"{name} is empty."; return false; }
            if (data.Length > FileMax) { Note.Text = $"{name} is over 25 MB, so it can't be attached."; return false; }
            pending.Add(new PendingFile { Name = name, Type = type, Data = data }); ShowPending(); return true;
        }
        void AddFiles(System.Collections.Generic.IEnumerable<string> paths)
        {
            Note.Text = "";
            foreach (var p in paths)
            {
                try
                {
                    var fi = new FileInfo(p);
                    if (!fi.Exists) continue; // a folder: only files go
                    if (fi.Length > FileMax) { Note.Text = $"{fi.Name} is over 25 MB, so it can't be attached."; continue; }
                    if (!AddBytes(fi.Name, TypeOf(fi.Name), File.ReadAllBytes(p))) break;
                }
                catch (Exception e) { Note.Text = $"{Path.GetFileName(p)} couldn't be read: {e.Message}"; }
            }
            Input.Focus();
        }

        void Attach_Click(object sender, RoutedEventArgs e)
        {
            var d = new Microsoft.Win32.OpenFileDialog { Multiselect = true, Title = "Attach pictures or files", Filter = "All files|*.*|Pictures|*.png;*.jpg;*.jpeg;*.gif;*.webp|Text and notes|*.md;*.txt;*.csv;*.json" };
            if (d.ShowDialog(this) == true) AddFiles(d.FileNames);
        }
        void RemovePending_Click(object sender, RoutedEventArgs e)
        {
            if ((sender as FrameworkElement)?.DataContext is PendingFile f) { pending.Remove(f); ShowPending(); }
        }

        /// <summary>Ctrl+V with files or a picture on the clipboard: they're attached. False when it's only text (pasted as usual).</summary>
        bool PasteFiles()
        {
            try
            {
                if (Clipboard.ContainsFileDropList()) { AddFiles(Clipboard.GetFileDropList().Cast<string>()); return true; }
                if (Clipboard.ContainsImage())
                {
                    var img = Clipboard.GetImage(); if (img == null) return false;
                    var enc = new PngBitmapEncoder(); enc.Frames.Add(BitmapFrame.Create(img));
                    using (var ms = new MemoryStream()) { enc.Save(ms); AddBytes($"pasted-{DateTime.Now:yyyyMMdd-HHmmss}.png", "image/png", ms.ToArray()); }
                    return true;
                }
            }
            catch (Exception ex) { Note.Text = $"The clipboard couldn't be read: {ex.Message}"; return true; }
            return false;
        }

        void Chat_DragOver(object sender, DragEventArgs e)
        {
            if (!e.Data.GetDataPresent(DataFormats.FileDrop)) return;
            e.Effects = DragDropEffects.Copy; e.Handled = true;
        }
        void Chat_Drop(object sender, DragEventArgs e)
        {
            if (!(e.Data.GetData(DataFormats.FileDrop) is string[] files)) return;
            e.Handled = true; AddFiles(files);
        }

        /// <summary>A file that came with a message: a note or text opens in her vault view; anything else says where it is.</summary>
        async void FileChip_Click(object sender, RoutedEventArgs e)
        {
            if (!((sender as FrameworkElement)?.DataContext is Attachment a) || string.IsNullOrEmpty(a.Path)) return;
            if (a.Kind == "text") { vaultShown = true; ShowSide(true); await LoadFolder(FolderOf(a.Path)); await OpenNote(a.Path); return; }
            Note.Text = $"Saved in her vault at {a.Path}.";
        }
    }
}
