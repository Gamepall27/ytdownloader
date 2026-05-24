using CommunityToolkit.Mvvm.ComponentModel;
using CommunityToolkit.Mvvm.Input;
using Microsoft.UI.Xaml;
using Windows.Storage.Pickers;
using WinRT.Interop;
using YtDownloader.WinUI.Helpers;
using YtDownloader.WinUI.Services;

namespace YtDownloader.WinUI.ViewModels;

public partial class MainViewModel : ObservableObject
{
    private readonly DownloadService _downloadService;
    private nint _windowHandle;

    public MainViewModel(DownloadService downloadService)
    {
        _downloadService = downloadService;
        _outputFolder = Environment.GetFolderPath(Environment.SpecialFolder.MyVideos);
        _statusMessage = "Bereit zum Download.";

        BrowseFolderCommand = new AsyncRelayCommand(BrowseFolderAsync);
        DownloadCommand = new AsyncRelayCommand(DownloadAsync, CanDownload);
    }

    [ObservableProperty]
    private string _youtubeUrl = string.Empty;

    partial void OnYoutubeUrlChanged(string value)
    {
        DownloadCommand.NotifyCanExecuteChanged();
        OnPropertyChanged(nameof(IsDownloadEnabled));
    }

    [ObservableProperty]
    private string _outputFolder;

    partial void OnOutputFolderChanged(string value)
    {
        DownloadCommand.NotifyCanExecuteChanged();
        OnPropertyChanged(nameof(IsDownloadEnabled));
    }

    [ObservableProperty]
    private string _statusMessage;

    [ObservableProperty]
    private double _progress;

    [ObservableProperty]
    private bool _isBusy;

    partial void OnIsBusyChanged(bool value)
    {
        OnPropertyChanged(nameof(IsDownloadEnabled));
    }

    public IAsyncRelayCommand BrowseFolderCommand { get; }

    public IAsyncRelayCommand DownloadCommand { get; }

    public bool IsDownloadEnabled => DownloadCommand.CanExecute(null);

    public void AttachWindow(Window window)
    {
        _windowHandle = WindowHandleHelper.GetWindowHandle(window);
    }

    private async Task BrowseFolderAsync()
    {
        if (_windowHandle == nint.Zero)
        {
            StatusMessage = "Fenster ist noch nicht bereit, um einen Ordnerdialog zu öffnen.";
            return;
        }

        var picker = new FolderPicker
        {
            SuggestedStartLocation = PickerLocationId.ComputerFolder
        };
        picker.FileTypeFilter.Add("*");
        InitializeWithWindow.Initialize(picker, _windowHandle);

        var folder = await picker.PickSingleFolderAsync();
        if (folder is not null)
        {
            OutputFolder = folder.Path;
            StatusMessage = $"Ausgabeordner gesetzt: {OutputFolder}";
        }
    }

    private bool CanDownload()
    {
        return !IsBusy && !string.IsNullOrWhiteSpace(YoutubeUrl) && !string.IsNullOrWhiteSpace(OutputFolder);
    }

    private async Task DownloadAsync()
    {
        IsBusy = true;
        Progress = 0;
        StatusMessage = "Download wird vorbereitet...";
        DownloadCommand.NotifyCanExecuteChanged();

        var progressReporter = new Progress<double>(value =>
        {
            Progress = Math.Clamp(value * 100, 0, 100);
        });

        try
        {
            var filePath = await _downloadService.DownloadVideoAsync(YoutubeUrl, OutputFolder, progressReporter, CancellationToken.None);
            Progress = 100;
            StatusMessage = $"Download abgeschlossen: {filePath}";
        }
        catch (Exception ex)
        {
            StatusMessage = $"Fehler beim Download: {ex.Message}";
        }
        finally
        {
            IsBusy = false;
            DownloadCommand.NotifyCanExecuteChanged();
        }
    }
}
