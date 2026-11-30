// What the window shows of a chat: her chat's messages (her Atelier's own shape) turned into things to draw.
using System;
using System.Collections.Generic;
using System.Linq;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Documents;
using PandoraDee.Client;

namespace PandoraDee.Window
{
    public abstract class Msg { }
    /// <summary>What the person said. At: its place in the chat (to edit it, or branch from it).</summary>
    public sealed class PersonMsg : Msg { public string Text { get; set; } public string By { get; set; } public int At { get; set; } public List<Attachment> Files { get; set; } = new List<Attachment>(); public bool HasFiles => Files.Count > 0; public bool HasText => !string.IsNullOrWhiteSpace(Text); }
    /// <summary>What she said. Upto: how much of the chat a branch from here keeps; Last: her latest answer (Retry).</summary>
    public sealed class HerMsg : Msg { public string Text { get; set; } public string Reasoning { get; set; } public bool HasReasoning => !string.IsNullOrWhiteSpace(Reasoning); public int Upto { get; set; } public bool Last { get; set; } }
    /// <summary>A tool she reached for, and what it gave back (shown folded; it may quote untrusted pages).</summary>
    public sealed class ToolMsg : Msg { public string Line { get; set; } public string Text { get; set; } public bool Open { get; set; } }
    public sealed class NoteMsg : Msg { public string Text { get; set; } }
    public sealed class WorkingMsg : Msg { public string Text { get; set; } }

    public static class ChatView
    {
        /// <summary>Her chat, as the window draws it: what was said, each tool with its result beside it, and notes.</summary>
        /// <param name="toolSteps">folded (the default), open, or hidden</param>
        public static List<Msg> Of(Chat chat, string toolSteps = "folded", bool showThinking = true)
        {
            var list = new List<Msg>();
            if (chat == null) return list;
            var results = chat.Messages.Where(m => m.Role == "tool" && m.For != null).GroupBy(m => m.For).ToDictionary(g => g.Key, g => g.Last());
            for (var i = 0; i < chat.Messages.Count; i++)
            {
                var m = chat.Messages[i];
                if (m.Role == "user") list.Add(new PersonMsg { Text = m.Attachments.Count > 0 && (m.Display ?? "").StartsWith("\U0001F4CE ") ? "" : m.Display ?? m.Content, By = m.Via ?? "", At = i, Files = m.Attachments });
                else if (m.Role == "assistant")
                {
                    if (!string.IsNullOrEmpty(m.Error)) { list.Add(new NoteMsg { Text = m.Error }); continue; }
                    if (!string.IsNullOrWhiteSpace(m.Content) || (showThinking && !string.IsNullOrWhiteSpace(m.Thinking))) list.Add(new HerMsg { Text = m.Content, Reasoning = showThinking ? m.Thinking : null, Upto = i + 1 });
                    if (toolSteps == "hidden") continue;
                    foreach (var c in m.ToolCalls)
                    {
                        results.TryGetValue(c.Id ?? "", out var r);
                        list.Add(new ToolMsg { Line = $"{(r == null ? "…" : r.ToolFailed ? "✗" : "✓")} {c.Name}  {Brief(c.Arguments)}", Text = r?.Content ?? "(still running)", Open = toolSteps == "open" });
                    }
                }
                else if (m.Role == "tool" && toolSteps != "hidden" && (m.For == null || !chat.Messages.Any(x => x.ToolCalls.Any(c => c.Id == m.For))))
                    list.Add(new ToolMsg { Line = $"✓ {m.ToolName}", Text = m.Content });
            }
            // her latest answer, if nothing was said after it: Retry asks her again
            var lastHer = list.OfType<HerMsg>().LastOrDefault();
            if (lastHer != null && !list.Skip(list.IndexOf(lastHer) + 1).OfType<PersonMsg>().Any()) lastHer.Last = true;
            return list;
        }

        /// <summary>A tool's arguments in one short line.</summary>
        static string Brief(object args)
        {
            if (!(args is IDictionary<string, object> d) || d.Count == 0) return "";
            var s = string.Join("  ", d.Take(3).Select(kv => $"{kv.Key}: {(kv.Value is string v ? v : Json.Write(kv.Value))}")).Replace("\r", " ").Replace("\n", " ");
            return s.Length > 120 ? s.Substring(0, 119) + "…" : s;
        }
    }

    /// <summary>Her words, in Markdown, drawn as the window's own text (crisp, selectable; links open in the browser).</summary>
    public sealed class MarkdownBox : RichTextBox
    {
        public static readonly DependencyProperty MarkdownProperty = DependencyProperty.Register(nameof(Markdown), typeof(string), typeof(MarkdownBox), new PropertyMetadata("", (d, e) => ((MarkdownBox)d).Render((string)e.NewValue)));
        static readonly Markdig.MarkdownPipeline Pipeline = Markdig.Wpf.MarkdownExtensions.UseSupportedExtensions(new Markdig.MarkdownPipelineBuilder()).Build();
        public string Markdown { get => (string)GetValue(MarkdownProperty); set => SetValue(MarkdownProperty, value); }

        public MarkdownBox()
        {
            IsReadOnly = true; IsDocumentEnabled = true; BorderThickness = new Thickness(0); Background = System.Windows.Media.Brushes.Transparent;
            Padding = new Thickness(0); IsTabStop = false;
            AddHandler(Hyperlink.RequestNavigateEvent, new System.Windows.Navigation.RequestNavigateEventHandler((_, e) =>
            {
                if (e.Uri.IsAbsoluteUri && (e.Uri.Scheme == "http" || e.Uri.Scheme == "https")) System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(e.Uri.ToString()) { UseShellExecute = true });
                e.Handled = true;
            }));
        }

        void Render(string md)
        {
            FlowDocument doc;
            try { doc = Markdig.Wpf.Markdown.ToFlowDocument(md ?? "", Pipeline); }
            catch { doc = new FlowDocument(new Paragraph(new Run(md ?? ""))); }
            doc.PagePadding = new Thickness(0);
            doc.FontFamily = FontFamily; doc.FontSize = FontSize;
            doc.Foreground = Application.Current?.TryFindResource("Ink") as System.Windows.Media.Brush ?? Foreground;
            Document = doc;
        }
    }
}
