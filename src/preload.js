const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ytDownloader", {
  getDefaultDownloadDirectory: () => ipcRenderer.invoke("app:get-default-download-directory"),
  pickDirectory: () => ipcRenderer.invoke("dialog:pick-directory"),
  getHistory: () => ipcRenderer.invoke("history:get"),
  fetchVideoInfo: (url) => ipcRenderer.invoke("video:fetch-info", url),
  startDownload: (payload) => ipcRenderer.invoke("download:start", payload),
  showInFolder: (filePath) => ipcRenderer.invoke("file:show-in-folder", filePath),
  onDownloadProgress: (listener) => {
    const wrappedListener = (_event, payload) => listener(payload);
    ipcRenderer.on("download:progress", wrappedListener);

    return () => {
      ipcRenderer.removeListener("download:progress", wrappedListener);
    };
  },
  onHistoryUpdated: (listener) => {
    const wrappedListener = (_event, payload) => listener(payload);
    ipcRenderer.on("history:updated", wrappedListener);

    return () => {
      ipcRenderer.removeListener("history:updated", wrappedListener);
    };
  }
});
