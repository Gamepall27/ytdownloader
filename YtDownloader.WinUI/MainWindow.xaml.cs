using Microsoft.UI.Xaml;
using YtDownloader.WinUI.Services;
using YtDownloader.WinUI.ViewModels;

namespace YtDownloader.WinUI;

public sealed partial class MainWindow : Window
{
    private readonly MainViewModel _viewModel;

    public MainWindow()
    {
        InitializeComponent();
        _viewModel = new MainViewModel(new DownloadService());
        DataContext = _viewModel;
        Activated += OnActivated;
    }

    private void OnActivated(object sender, WindowActivatedEventArgs args)
    {
        Activated -= OnActivated;
        _viewModel.AttachWindow(this);
    }
}
