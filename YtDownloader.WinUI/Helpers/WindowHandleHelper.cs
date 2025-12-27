using Microsoft.UI.Xaml;
using WinRT.Interop;

namespace YtDownloader.WinUI.Helpers;

public static class WindowHandleHelper
{
    public static nint GetWindowHandle(Window window) => WindowNative.GetWindowHandle(window);
}
