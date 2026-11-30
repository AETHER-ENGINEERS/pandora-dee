// A chat itself, in the window (host/API.md, "Her chats"): change what you said and ask her again from there, ask her
// again for her last answer, branch a chat from any message into a new one, rename a chat, delete it. As her Atelier
// does (resendFrom, renameSession, deleteSession), with branching added so nothing has to be lost to try another way.
using System;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;

namespace PandoraDee.Window
{
    public partial class MainWindow
    {
        int? editAt; // the person's message being changed (its place in the chat), while they write it again

        void EditMsg_Click(object sender, RoutedEventArgs e)
        {
            if (!((sender as FrameworkElement)?.DataContext is PersonMsg m) || openChat == null) return;
            if (turn != null) { Note.Text = "She's still answering: stop her turn first, or wait for her."; return; }
            editAt = m.At; Input.Text = m.Text; EditBanner.Visibility = Visibility.Visible;
            Input.Focus(); Input.CaretIndex = Input.Text.Length;
        }
        void CancelEdit_Click(object sender, RoutedEventArgs e) { Input.Text = ""; EndEdit(); }
        void EndEdit() { editAt = null; EditBanner.Visibility = Visibility.Collapsed; }

        async void RetryMsg_Click(object sender, RoutedEventArgs e)
        {
            if (openChat == null) return;
            if (turn != null) { Note.Text = "She's still answering: stop her turn first, or wait for her."; return; }
            var chat = openChat;
            await Go(() => client.Retry(chat), false);
        }

        async void BranchMsg_Click(object sender, RoutedEventArgs e)
        {
            if (openChat == null || client == null) return;
            var ctx = (sender as FrameworkElement)?.DataContext;
            var upto = ctx is PersonMsg p ? p.At + 1 : ctx is HerMsg h ? h.Upto : 0;
            if (upto <= 0) return;
            try
            {
                var id = await client.Branch(openChat, upto);
                await RefreshChats();
                var sel = chats.FirstOrDefault(c => c.Id == id);
                if (sel != null) Chats.SelectedItem = sel; else await Open(id);
                Note.Text = "A branch: this chat goes on from here, and the one it came from is as it was.";
            }
            catch (Exception ex) { Note.Text = ex.Message; }
        }

        // ---------- rename and delete ----------
        void Rename_Click(object sender, RoutedEventArgs e)
        {
            if (openChat == null) return;
            RenameBox.Text = ChatTitle.Text; ChatTitle.Visibility = Visibility.Collapsed; RenameBox.Visibility = Visibility.Visible;
            RenameBox.Focus(); RenameBox.SelectAll();
        }
        async void RenameBox_KeyDown(object sender, KeyEventArgs e)
        {
            if (e.Key == Key.Escape) { e.Handled = true; EndRename(); return; }
            if (e.Key != Key.Enter) return;
            e.Handled = true;
            var name = RenameBox.Text.Trim(); var chat = openChat;
            EndRename();
            if (name.Length == 0 || chat == null || name == ChatTitle.Text) return;
            try { await client.Rename(chat, name); ChatTitle.Text = name; await RefreshChats(); }
            catch (Exception ex) { Note.Text = ex.Message; }
        }
        void RenameBox_LostFocus(object sender, RoutedEventArgs e) => EndRename();
        void EndRename() { RenameBox.Visibility = Visibility.Collapsed; ChatTitle.Visibility = Visibility.Visible; }

        async void Delete_Click(object sender, RoutedEventArgs e)
        {
            if (openChat == null || client == null) return;
            if (MessageBox.Show(this, $"Delete “{ChatTitle.Text}”? It goes from every device of hers, and can't be brought back.", "Pandora Dee", MessageBoxButton.YesNo, MessageBoxImage.Warning) != MessageBoxResult.Yes) return;
            try
            {
                await client.Delete(openChat);
                openChat = null;
                await RefreshChats();
                var next = chats.FirstOrDefault();
                if (next != null) Chats.SelectedItem = next; else await Open(null);
            }
            catch (Exception ex) { Note.Text = ex.Message; }
        }
    }
}
