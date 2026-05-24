using Microsoft.UI.Xaml;

namespace YtDownloader.WinUI;

public partial class App : Application
{
    public App()
    {
        InitializeComponent();
        UnhandledException += OnUnhandledException;
    }

    protected override void OnLaunched(LaunchActivatedEventArgs args)
    {
        var window = new MainWindow();
        window.Activate();
    }

    private void OnUnhandledException(object sender, UnhandledExceptionEventArgs e)
    {
        // Swallow exceptions that are already handled to avoid app crashes and allow user-friendly messaging.
        e.Handled = true;
    }
}
