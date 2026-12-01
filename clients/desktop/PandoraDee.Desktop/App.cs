// The app itself: the Fluent look in the system's light or dark, her violet (#BD72F3) as its accent, and her window.
using Avalonia;
using Avalonia.Controls.ApplicationLifetimes;
using Avalonia.Media;
using Avalonia.Styling;
using Avalonia.Themes.Fluent;

namespace PandoraDee.Desktop
{
    public sealed class App : Application
    {
        public static readonly Color Violet = Color.Parse("#BD72F3");

        public override void Initialize()
        {
            Name = "Pandora Dee";
            Styles.Add(new FluentTheme());
            RequestedThemeVariant = ThemeVariant.Default; // follows the system
            Resources["SystemAccentColor"] = Violet;
            Resources["SystemAccentColorDark1"] = Color.Parse("#A35AD8");
            Resources["SystemAccentColorLight1"] = Color.Parse("#CC8FF6");
        }

        public override void OnFrameworkInitializationCompleted()
        {
            if (ApplicationLifetime is IClassicDesktopStyleApplicationLifetime d)
                d.MainWindow = new MainWindow(Profile.Load(Program.Opt("profile") ?? Program.Opt("resident") ?? "default"));
            base.OnFrameworkInitializationCompleted();
        }
    }
}
