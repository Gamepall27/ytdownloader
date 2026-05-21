const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const path = require("node:path");
const fs = require("node:fs/promises");
const fsSync = require("node:fs");
const { execFileSync } = require("node:child_process");
const ffmpegPath = require("ffmpeg-static");
const ffprobe = require("ffprobe-static");
const YTDlpWrap = require("yt-dlp-wrap").default;

const VIDEO_OUTPUT_FORMATS = [
  { value: "mp4", label: "MP4" },
  { value: "mkv", label: "MKV" },
  { value: "webm", label: "WEBM" }
];

const AUDIO_OUTPUT_FORMATS = [
  { value: "mp3", label: "MP3" },
  { value: "m4a", label: "M4A" },
  { value: "aac", label: "AAC" },
  { value: "flac", label: "FLAC" },
  { value: "wav", label: "WAV" },
  { value: "opus", label: "OPUS" },
  { value: "vorbis", label: "VORBIS" }
];

const HISTORY_LIMIT = 20;
const HISTORY_FILE_NAME = "history.json";

let mainWindow = null;
let activeDownload = null;
let ytDlpBinaryPath = null;
let nodeRuntimePath = null;
let nodeRuntimeEnvironment = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 920,
    minWidth: 1120,
    minHeight: 760,
    backgroundColor: "#0d1116",
    title: "YT Downloader",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"));
}

function sendToRenderer(channel, payload) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  mainWindow.webContents.send(channel, payload);
}

function getHistoryFilePath() {
  return path.join(app.getPath("userData"), HISTORY_FILE_NAME);
}

async function readHistory() {
  try {
    const historyContent = await fs.readFile(getHistoryFilePath(), "utf8");
    const parsed = JSON.parse(historyContent);

    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed;
  } catch (error) {
    if (error.code === "ENOENT") {
      return [];
    }

    throw error;
  }
}

async function writeHistory(historyEntries) {
  await fs.writeFile(
    getHistoryFilePath(),
    JSON.stringify(historyEntries.slice(0, HISTORY_LIMIT), null, 2),
    "utf8"
  );
}

async function upsertHistory(entry) {
  const history = await readHistory();
  const nextHistory = [
    entry,
    ...history.filter((existingEntry) => existingEntry.url !== entry.url)
  ].slice(0, HISTORY_LIMIT);

  await writeHistory(nextHistory);
  sendToRenderer("history:updated", nextHistory);

  return nextHistory;
}

function formatBytes(size) {
  if (!Number.isFinite(size) || size <= 0) {
    return null;
  }

  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(
    Math.floor(Math.log(size) / Math.log(1024)),
    units.length - 1
  );
  const value = size / Math.pow(1024, index);

  return `${value.toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function buildQualityOptions(formats, mediaType) {
  if (mediaType === "video") {
    const heights = [...new Set(
      formats
        .filter((format) => format.vcodec && format.vcodec !== "none" && Number.isFinite(format.height))
        .map((format) => format.height)
    )].sort((left, right) => right - left);

    return [
      { value: "best", label: "Beste verfuegbare Qualitaet" },
      ...heights.map((height) => ({ value: String(height), label: `${height}p` }))
    ];
  }

  const bitrates = [...new Set(
    formats
      .filter((format) => format.acodec && format.acodec !== "none" && Number.isFinite(format.abr))
      .map((format) => Math.round(format.abr))
  )].sort((left, right) => right - left);

  return [
    { value: "best", label: "Beste verfuegbare Qualitaet" },
    ...bitrates.map((bitrate) => ({ value: String(bitrate), label: `${bitrate} kbps` }))
  ];
}

function mapVideoInfo(rawInfo, requestedUrl, history) {
  const formats = Array.isArray(rawInfo.formats) ? rawInfo.formats : [];
  const matchedHistoryEntry = history.find((entry) => entry.url === requestedUrl) || null;

  return {
    title: rawInfo.title || "Unbekannter Titel",
    uploader: rawInfo.uploader || rawInfo.channel || "Unbekannt",
    durationSeconds: Number.isFinite(rawInfo.duration) ? rawInfo.duration : null,
    thumbnail: rawInfo.thumbnail || null,
    webpageUrl: rawInfo.webpage_url || requestedUrl,
    description: rawInfo.description || "",
    sourceFormats: {
      total: formats.length,
      sample: formats.slice(0, 10).map((format) => ({
        formatId: format.format_id,
        ext: format.ext,
        resolution: format.resolution || (format.height ? `${format.height}p` : "Audio"),
        note: format.format_note || "",
        audioBitrate: Number.isFinite(format.abr) ? format.abr : null,
        videoBitrate: Number.isFinite(format.tbr) ? format.tbr : null,
        size: formatBytes(format.filesize || format.filesize_approx)
      }))
    },
    selectors: {
      videoFormats: VIDEO_OUTPUT_FORMATS,
      audioFormats: AUDIO_OUTPUT_FORMATS,
      videoQualities: buildQualityOptions(formats, "video"),
      audioQualities: buildQualityOptions(formats, "audio")
    },
    lastOutputPath: matchedHistoryEntry ? matchedHistoryEntry.outputPath || null : null
  };
}

function ensureValidUrl(url) {
  try {
    return new URL(url).toString();
  } catch (error) {
    throw new Error("Bitte eine gueltige URL einfuegen.");
  }
}

function findNodeExecutable() {
  const candidates = [
    process.execPath,
    process.env.npm_node_execpath,
    process.execPath && path.basename(process.execPath).toLowerCase().startsWith("node") ? process.execPath : null
  ].filter(Boolean);

  if (process.platform === "win32") {
    candidates.push(path.join(process.env.ProgramFiles || "", "nodejs", "node.exe"));
    candidates.push(path.join(process.env["ProgramFiles(x86)"] || "", "nodejs", "node.exe"));
  }

  for (const candidate of candidates) {
    if (candidate && fsSync.existsSync(candidate)) {
      return candidate;
    }
  }

  try {
    const command = process.platform === "win32" ? "where" : "which";
    const result = execFileSync(command, ["node"], {
      encoding: "utf8",
      windowsHide: true
    });
    const resolvedPath = result
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find(Boolean);

    if (resolvedPath && fsSync.existsSync(resolvedPath)) {
      return resolvedPath;
    }
  } catch (error) {
    return null;
  }

  return null;
}

function buildNodeRuntimeEnvironment() {
  if (nodeRuntimeEnvironment) {
    return nodeRuntimeEnvironment;
  }

  nodeRuntimeEnvironment = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1"
  };

  return nodeRuntimeEnvironment;
}

function ensureNodeRuntimePath() {
  if (nodeRuntimePath) {
    return nodeRuntimePath;
  }

  const nodeExecutable = findNodeExecutable();
  if (!nodeExecutable) {
    throw new Error("Kein Node.js-Runtime gefunden. Bitte Node.js 20+ installieren, damit yt-dlp YouTube analysieren kann.");
  }

  const versionOutput = execFileSync(nodeExecutable, ["-v"], {
    encoding: "utf8",
    windowsHide: true,
    env: buildNodeRuntimeEnvironment()
  }).trim();
  const majorVersion = Number.parseInt(versionOutput.replace(/^v/, "").split(".")[0], 10);

  if (!Number.isFinite(majorVersion) || majorVersion < 20) {
    throw new Error(`Node.js 20+ wird benoetigt. Gefunden: ${versionOutput}`);
  }

  nodeRuntimePath = nodeExecutable;
  return nodeRuntimePath;
}

async function ensureYtDlpBinary() {
  if (ytDlpBinaryPath && fsSync.existsSync(ytDlpBinaryPath)) {
    return ytDlpBinaryPath;
  }

  const binaryDirectory = path.join(app.getPath("userData"), "bin");
  const binaryName = process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp";
  const candidatePath = path.join(binaryDirectory, binaryName);

  await fs.mkdir(binaryDirectory, { recursive: true });

  if (!fsSync.existsSync(candidatePath)) {
    sendToRenderer("download:progress", {
      phase: "tooling",
      status: "running",
      message: "yt-dlp wird erstmals heruntergeladen ..."
    });
    await YTDlpWrap.downloadFromGithub(candidatePath);
    if (process.platform !== "win32") {
      await fs.chmod(candidatePath, 0o755);
    }
  }

  ytDlpBinaryPath = candidatePath;
  return ytDlpBinaryPath;
}

async function fetchVideoInfo(url) {
  const normalizedUrl = ensureValidUrl(url);
  const binaryPath = await ensureYtDlpBinary();
  const ytDlp = new YTDlpWrap(binaryPath);
  const output = await ytDlp.execPromise([
    "--js-runtimes",
    "node",
    "--dump-single-json",
    "--no-playlist",
    "--skip-download",
    normalizedUrl
  ], {
    env: getYtDlpEnvironment()
  });
  const history = await readHistory();
  const firstBraceIndex = output.indexOf("{");

  if (firstBraceIndex === -1) {
    throw new Error("Die Videoinformationen konnten nicht gelesen werden.");
  }

  const rawInfo = JSON.parse(output.slice(firstBraceIndex).trim());
  return mapVideoInfo(rawInfo, normalizedUrl, history);
}

function buildVideoSelector(quality) {
  if (!quality || quality === "best") {
    return "bestvideo+bestaudio/best";
  }

  return `bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]`;
}

function buildAudioSelector(quality) {
  if (!quality || quality === "best") {
    return "bestaudio/best";
  }

  return `bestaudio[abr<=${quality}]/bestaudio/best`;
}

function buildDownloadArguments({ url, directory, mediaType, format, quality }) {
  const outputTemplate = path.join(directory, "%(title)s [%(id)s].%(ext)s");
  const args = [
    "--js-runtimes",
    "node",
    "--no-playlist",
    "--newline",
    "--ffmpeg-location",
    ffmpegPath,
    "--print",
    "after_move:%(filepath)s",
    "-o",
    outputTemplate
  ];

  if (mediaType === "audio") {
    args.push("-f", buildAudioSelector(quality));
    args.push("-x");
    args.push("--audio-format", format);
    if (quality && quality !== "best") {
      args.push("--audio-quality", `${quality}K`);
    }
  } else {
    args.push("-f", buildVideoSelector(quality));
    args.push("--merge-output-format", format);
  }

  args.push(url);
  return args;
}

function translateEventToMessage(eventType, eventData) {
  const normalizedEventData = eventData.trimStart();

  if (eventType === "download" && normalizedEventData.startsWith("Destination:")) {
    return "Download gestartet.";
  }

  if (eventType === "Merger") {
    return "Audio und Video werden zusammengefuehrt ...";
  }

  if (eventType === "ExtractAudio") {
    return "Audio wird konvertiert ...";
  }

  if (eventType === "VideoRemuxer") {
    return "Container wird angepasst ...";
  }

  if (eventType === "VideoConvertor") {
    return "Video wird konvertiert ...";
  }

  return null;
}

function getYtDlpEnvironment() {
  const runtimeEnvironment = buildNodeRuntimeEnvironment();
  const pathEntries = [
    path.dirname(ffmpegPath),
    path.dirname(ffprobe.path),
    path.dirname(ensureNodeRuntimePath()),
    process.env.PATH || ""
  ].filter(Boolean);

  return {
    ...runtimeEnvironment,
    PATH: pathEntries.join(path.delimiter)
  };
}

async function startDownload(options) {
  if (activeDownload) {
    throw new Error("Es laeuft bereits ein Download.");
  }

  if (!ffmpegPath) {
    throw new Error("ffmpeg-static wurde nicht gefunden.");
  }

  const normalizedUrl = ensureValidUrl(options.url);
  const targetDirectory = path.resolve(options.directory || app.getPath("downloads"));

  await fs.mkdir(targetDirectory, { recursive: true });

  const binaryPath = await ensureYtDlpBinary();
  const ytDlp = new YTDlpWrap(binaryPath);
  const controller = new AbortController();
  const downloadArguments = buildDownloadArguments({
    url: normalizedUrl,
    directory: targetDirectory,
    mediaType: options.mediaType,
    format: options.format,
    quality: options.quality
  });

  return new Promise((resolve, reject) => {
    let settled = false;
    let stdoutBuffer = "";
    let finalOutputPath = "";

    const emitter = ytDlp.exec(
      downloadArguments,
      {
        env: getYtDlpEnvironment()
      },
      controller.signal
    );

    activeDownload = {
      controller,
      process: emitter.ytDlpProcess
    };

    sendToRenderer("download:progress", {
      phase: "download",
      status: "running",
      percent: 0,
      message: "Download wird vorbereitet ..."
    });

    emitter.ytDlpProcess.stdout.on("data", (chunk) => {
      stdoutBuffer += chunk.toString();
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() || "";

      for (const line of lines) {
        const trimmedLine = line.trim();
        if (trimmedLine && !trimmedLine.startsWith("[")) {
          finalOutputPath = trimmedLine;
        }
      }
    });

    emitter.on("progress", (progress) => {
      sendToRenderer("download:progress", {
        phase: "download",
        status: "running",
        percent: Number.isFinite(progress.percent) ? progress.percent : null,
        totalSize: progress.totalSize || null,
        currentSpeed: progress.currentSpeed || null,
        eta: progress.eta || null,
        message: "Download laeuft ..."
      });
    });

    emitter.on("ytDlpEvent", (eventType, eventData) => {
      const message = translateEventToMessage(eventType, eventData);
      if (!message) {
        return;
      }

      sendToRenderer("download:progress", {
        phase: "processing",
        status: "running",
        message
      });
    });

    emitter.on("error", (error) => {
      if (settled) {
        return;
      }

      settled = true;
      activeDownload = null;
      sendToRenderer("download:progress", {
        phase: "error",
        status: "error",
        message: error.message
      });
      reject(error);
    });

    emitter.ytDlpProcess.on("close", async (exitCode) => {
      if (settled) {
        return;
      }

      activeDownload = null;

      if (exitCode !== 0) {
        settled = true;
        const error = new Error(`Der Download wurde mit Exit-Code ${exitCode} beendet.`);
        sendToRenderer("download:progress", {
          phase: "error",
          status: "error",
          message: error.message
        });
        reject(error);
        return;
      }

      try {
        const trailingLine = stdoutBuffer.trim();
        if (trailingLine && !trailingLine.startsWith("[")) {
          finalOutputPath = trailingLine;
        }

        const history = await upsertHistory({
          title: options.title || "Unbekannter Titel",
          url: normalizedUrl,
          outputPath: finalOutputPath || null,
          mediaType: options.mediaType,
          format: options.format,
          quality: options.quality,
          downloadedAt: new Date().toISOString()
        });

        settled = true;
        sendToRenderer("download:progress", {
          phase: "complete",
          status: "complete",
          percent: 100,
          outputPath: finalOutputPath || null,
          message: "Download abgeschlossen."
        });
        resolve({
          outputPath: finalOutputPath || null,
          history
        });
      } catch (error) {
        settled = true;
        reject(error);
      }
    });
  });
}

ipcMain.handle("app:get-default-download-directory", async () => app.getPath("downloads"));

ipcMain.handle("dialog:pick-directory", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Speicherort waehlen",
    properties: ["openDirectory", "createDirectory"]
  });

  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle("history:get", async () => readHistory());

ipcMain.handle("video:fetch-info", async (_event, url) => fetchVideoInfo(url));

ipcMain.handle("download:start", async (_event, options) => startDownload(options));

ipcMain.handle("file:show-in-folder", async (_event, filePath) => {
  if (!filePath) {
    return false;
  }

  const normalizedPath = path.resolve(filePath);
  await fs.access(normalizedPath);
  shell.showItemInFolder(normalizedPath);
  return true;
});

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
