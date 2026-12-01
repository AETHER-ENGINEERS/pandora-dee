// Small helpers for building the window in code: no XAML, so the window is all in one language and easy to read.
using System;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Layout;
using Avalonia.Media;

namespace PandoraDee.Desktop
{
    static class Ui
    {
        public static T With<T>(this T c, Action<T> a) { a(c); return c; }

        public static TextBlock Text(string s, double size = 0, FontWeight weight = FontWeight.Normal, double opacity = 1) =>
            new TextBlock { Text = s, TextWrapping = TextWrapping.Wrap, FontWeight = weight, Opacity = opacity }.With(t => { if (size > 0) t.FontSize = size; });

        public static SelectableTextBlock Words(string s, double size) =>
            new SelectableTextBlock { Text = s ?? "", TextWrapping = TextWrapping.Wrap, FontSize = size };

        public static Button Btn(string label, Action click, string tip = null)
        {
            var b = new Button { Content = label, Margin = new Thickness(0, 0, 6, 0), VerticalAlignment = VerticalAlignment.Center };
            if (tip != null) ToolTip.SetTip(b, tip);
            b.Click += (_, __) => click();
            return b;
        }

        public static StackPanel Row(params Control[] items)
        {
            var p = new StackPanel { Orientation = Orientation.Horizontal, Spacing = 6 };
            foreach (var c in items) p.Children.Add(c);
            return p;
        }

        public static StackPanel Column(double spacing, params Control[] items)
        {
            var p = new StackPanel { Spacing = spacing };
            foreach (var c in items) p.Children.Add(c);
            return p;
        }

        public static TextBox Box(string placeholder, string text = "") => new TextBox { Text = text ?? "", PlaceholderText = placeholder };

        public static IBrush Brush(string hex) => new SolidColorBrush(Color.Parse(hex));

        /// <summary>A small question in a window of its own: a line of text, or null when cancelled.</summary>
        public static async Task<string> Ask(Window owner, string question, string initial)
        {
            var box = new TextBox { Text = initial ?? "", MinWidth = 320 };
            string answer = null;
            var w = new Window { Title = "Pandora Dee", SizeToContent = SizeToContent.WidthAndHeight, CanResize = false, WindowStartupLocation = WindowStartupLocation.CenterOwner };
            var ok = Btn("OK", () => { answer = box.Text; w.Close(); });
            ok.IsDefault = true;
            var cancel = Btn("Cancel", () => w.Close()); cancel.IsCancel = true;
            w.Content = new StackPanel { Margin = new Thickness(18), Spacing = 10, Children = { Text(question), box, Row(ok, cancel) } };
            w.Opened += (_, __) => { box.Focus(); box.SelectAll(); };
            await w.ShowDialog(owner);
            return answer;
        }

        /// <summary>Yes or no, in a window of its own.</summary>
        public static async Task<bool> Confirm(Window owner, string question, string yes)
        {
            var said = false;
            var w = new Window { Title = "Pandora Dee", SizeToContent = SizeToContent.WidthAndHeight, CanResize = false, WindowStartupLocation = WindowStartupLocation.CenterOwner };
            var y = Btn(yes, () => { said = true; w.Close(); });
            var n = Btn("Cancel", () => w.Close()); n.IsCancel = true; n.IsDefault = true;
            w.Content = new StackPanel { Margin = new Thickness(18), Spacing = 12, MaxWidth = 420, Children = { Text(question), Row(y, n) } };
            await w.ShowDialog(owner);
            return said;
        }
    }
}
