using System.Text;
using YoutubeExplode;
using YoutubeExplode.Videos;
using YoutubeExplode.Videos.Streams;

namespace YtDownloader.WinUI.Services;

public class DownloadService
{
    private readonly YoutubeClient _client = new();

    public async Task<string> DownloadVideoAsync(string? url, string? outputFolder, IProgress<double>? progress, CancellationToken cancellationToken)
    {
        ArgumentException.ThrowIfNullOrWhiteSpace(url);
        ArgumentException.ThrowIfNullOrWhiteSpace(outputFolder);

        var videoId = VideoId.TryParse(url);
        if (videoId is null)
        {
            throw new InvalidOperationException("Ungültiger YouTube-Link.");
        }

        Directory.CreateDirectory(outputFolder);

        var streamManifest = await _client.Videos.Streams.GetManifestAsync(videoId.Value, cancellationToken);
        var streamInfo = streamManifest.GetMuxedStreams().GetWithHighestVideoQuality();
        if (streamInfo is null)
        {
            throw new InvalidOperationException("Es wurde kein kombinierter Audio/Video-Stream gefunden.");
        }

        var video = await _client.Videos.GetAsync(videoId.Value, cancellationToken);
        var safeTitle = CreateSafeFileName(video.Title);
        var extension = streamInfo.Container.Name;
        var filePath = Path.Combine(outputFolder, $"{safeTitle}.{extension}");

        await _client.Videos.Streams.DownloadAsync(streamInfo, filePath, progress, cancellationToken);
        return filePath;
    }

    private static string CreateSafeFileName(string title)
    {
        var invalidChars = Path.GetInvalidFileNameChars();
        var builder = new StringBuilder(title.Length);
        foreach (var c in title)
        {
            builder.Append(invalidChars.Contains(c) ? '_' : c);
        }

        var sanitized = builder.ToString().Trim();
        return string.IsNullOrWhiteSpace(sanitized) ? "video" : sanitized;
    }
}
