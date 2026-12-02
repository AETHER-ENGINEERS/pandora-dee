// Her words, in Markdown, drawn as the window's own text (crisp, selectable), as her Windows window draws them: headings,
// paragraphs, lists, quotes, code, emphasis and links. Markdig parses; this draws what it found with Avalonia's own
// controls. Anything it doesn't know is shown as its text, so nothing she says is ever dropped.
using System;
using System.Linq;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Documents;
using Avalonia.Layout;
using Avalonia.Media;
using Markdig;
using Markdig.Syntax;
using Markdig.Syntax.Inlines;
using MdInline = Markdig.Syntax.Inlines.Inline;

namespace PandoraDee.Desktop
{
    static class Md
    {
        static readonly MarkdownPipeline Pipeline = new MarkdownPipelineBuilder().UseEmphasisExtras().UseAutoLinks().UseTaskLists().Build();
        static readonly FontFamily Mono = new FontFamily("Menlo, DejaVu Sans Mono, Liberation Mono, Consolas, monospace");
        static readonly IBrush CodeBack = new SolidColorBrush(Color.FromArgb(28, 128, 128, 128));
        static readonly IBrush QuoteLine = new SolidColorBrush(Color.FromArgb(90, 189, 114, 243));

        /// <summary>Markdown as a column of the window's own text. Falls back to plain text if it can't be read.</summary>
        public static Control Render(string markdown, double size)
        {
            var text = markdown ?? "";
            try
            {
                var doc = Markdown.Parse(text, Pipeline);
                var col = new StackPanel { Spacing = 6 };
                foreach (var b in doc) col.Children.Add(Block(b, size));
                return col.Children.Count > 0 ? col : (Control)Ui.Words(text, size);
            }
            catch (Exception) { return Ui.Words(text, size); }
        }

        static Control Block(Block b, double size)
        {
            switch (b)
            {
                case HeadingBlock h:
                    return Para(h.Inline, size * (h.Level <= 1 ? 1.45 : h.Level == 2 ? 1.25 : 1.1)).With(t => t.FontWeight = FontWeight.SemiBold);
                case ParagraphBlock p:
                    return Para(p.Inline, size);
                case FencedCodeBlock fc:
                    return Code(string.Join("\n", fc.Lines.Lines.Take(fc.Lines.Count).Select(l => l.ToString())), size);
                case CodeBlock c:
                    return Code(string.Join("\n", c.Lines.Lines.Take(c.Lines.Count).Select(l => l.ToString())), size);
                case QuoteBlock q:
                {
                    var inner = new StackPanel { Spacing = 4 };
                    foreach (var x in q) inner.Children.Add(Block(x, size));
                    return new Border { BorderBrush = QuoteLine, BorderThickness = new Thickness(3, 0, 0, 0), Padding = new Thickness(10, 2, 0, 2), Child = inner, Opacity = 0.9 };
                }
                case ListBlock l:
                {
                    var list = new StackPanel { Spacing = 3 };
                    var n = int.TryParse(l.OrderedStart, out var start) ? start : 1;
                    foreach (var item in l.OfType<ListItemBlock>())
                    {
                        var body = new StackPanel { Spacing = 3 };
                        foreach (var x in item) body.Children.Add(Block(x, size));
                        var mark = new TextBlock { Text = l.IsOrdered ? (n++) + "." : "•", FontSize = size, Margin = new Thickness(0, 0, 8, 0), MinWidth = 18, TextAlignment = TextAlignment.Right };
                        var row = new DockPanel();
                        DockPanel.SetDock(mark, Dock.Left); row.Children.Add(mark); row.Children.Add(body);
                        list.Children.Add(row);
                    }
                    return new Border { Padding = new Thickness(4, 0, 0, 0), Child = list };
                }
                case ThematicBreakBlock _:
                    return new Border { Height = 1, Margin = new Thickness(0, 4), Background = new SolidColorBrush(Color.FromArgb(60, 128, 128, 128)) };
                case LeafBlock leaf when leaf.Inline != null:
                    return Para(leaf.Inline, size);
                case LeafBlock leaf:
                    return Ui.Words(string.Join("\n", leaf.Lines.Lines.Take(leaf.Lines.Count).Select(x => x.ToString())), size);
                case ContainerBlock cb:
                {
                    var col = new StackPanel { Spacing = 4 };
                    foreach (var x in cb) col.Children.Add(Block(x, size));
                    return col;
                }
                default:
                    return Ui.Words(b.ToString(), size);
            }
        }

        static SelectableTextBlock Para(ContainerInline inl, double size)
        {
            var t = new SelectableTextBlock { TextWrapping = TextWrapping.Wrap, FontSize = size };
            if (inl != null) foreach (var x in inl) Add(t.Inlines, x);
            return t;
        }

        static Control Code(string text, double size) => new Border
        {
            Background = CodeBack, CornerRadius = new CornerRadius(6), Padding = new Thickness(8, 6),
            Child = new SelectableTextBlock { Text = text.TrimEnd('\n'), FontFamily = Mono, FontSize = Math.Max(10, size - 1), TextWrapping = TextWrapping.Wrap },
        };

        static void Add(InlineCollection into, MdInline x)
        {
            switch (x)
            {
                case LiteralInline lit: into.Add(new Run(lit.Content.ToString())); break;
                case LineBreakInline _: into.Add(new LineBreak()); break;
                case CodeInline c: into.Add(new Run(c.Content) { FontFamily = Mono, Background = CodeBack }); break;
                case AutolinkInline a: into.Add(new Run(a.Url) { TextDecorations = TextDecorations.Underline }); break;
                case LinkInline link:
                {
                    var span = new Span { TextDecorations = TextDecorations.Underline };
                    foreach (var c in link) Add(span.Inlines, c);
                    into.Add(span);
                    // the address is shown when the words don't already say it (a link can't hide where it goes)
                    var words = string.Concat(link.OfType<LiteralInline>().Select(l => l.Content.ToString()));
                    if (!link.IsImage && !string.IsNullOrEmpty(link.Url) && words != link.Url) into.Add(new Run(" (" + link.Url + ")") { Foreground = new SolidColorBrush(Color.FromArgb(160, 128, 128, 128)) });
                    break;
                }
                case EmphasisInline e:
                {
                    Span span = e.DelimiterChar == '~' ? new Span { TextDecorations = TextDecorations.Strikethrough }
                        : e.DelimiterCount >= 2 ? (Span)new Bold() : new Italic();
                    foreach (var c in e) Add(span.Inlines, c);
                    into.Add(span);
                    break;
                }
                case Markdig.Extensions.TaskLists.TaskList task: into.Add(new Run(task.Checked ? "☑ " : "☐ ")); break;
                case HtmlInline h: into.Add(new Run(h.Tag)); break;
                case ContainerInline ci: foreach (var c in ci) Add(into, c); break;
                default: into.Add(new Run(x.ToString())); break;
            }
        }
    }
}
