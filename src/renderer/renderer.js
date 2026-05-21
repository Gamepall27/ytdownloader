const state = {
  info: null,
  history: [],
  lastOutputPath: null,
  downloadRunning: false
};

const elements = {
  urlInput: document.getElementById("urlInput"),
  analyzeButton: document.getElementById("analyzeButton"),
  directoryInput: document.getElementById("directoryInput"),
  browseButton: document.getElementById("browseButton"),
  formatSelect: document.getElementById("formatSelect"),
  qualitySelect: document.getElementById("qualitySelect"),
  downloadButton: document.getElementById("downloadButton"),
  revealButton: document.getElementById("revealButton"),
  statusHeadline: document.getElementById("statusHeadline"),
  statusDetails: document.getElementById("statusDetails"),
  progressFill: document.getElementById("progressFill"),
  progressPercent: document.getElementById("progressPercent"),
  progressExtra: document.getElementById("progressExtra"),
  historyList: document.getElementById("historyList"),
  videoInfoCard: document.getElementById("videoInfoCard"),
  videoTitle: document.getElementById("videoTitle"),
  videoMeta: document.getElementById("videoMeta"),
  videoSourceFormats: document.getElementById("videoSourceFormats"),
  thumbnail: document.getElementById("thumbnail")
};

function getSelectedMediaType() {
  return document.querySelector('input[name="mediaType"]:checked').value;
}

function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    return "Unbekannte Dauer";
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
}

function formatDate(isoString) {
  if (!isoString) {
    return "Kein Zeitstempel";
  }

  return new Intl.DateTimeFormat("de-DE", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(isoString));
}

function setBusy(isBusy) {
  state.downloadRunning = isBusy;
  elements.analyzeButton.disabled = isBusy;
  elements.downloadButton.disabled = isBusy || !state.info;
  elements.browseButton.disabled = isBusy;
  elements.urlInput.disabled = isBusy;
  elements.formatSelect.disabled = isBusy || !state.info;
  elements.qualitySelect.disabled = isBusy || !state.info;

  for (const radioButton of document.querySelectorAll('input[name="mediaType"]')) {
    radioButton.disabled = isBusy;
  }
}

function setStatus(headline, details, percent = null, extra = null) {
  elements.statusHeadline.textContent = headline;
  elements.statusDetails.textContent = details;

  const safePercent = Number.isFinite(percent)
    ? Math.max(0, Math.min(100, percent))
    : 0;

  elements.progressFill.style.width = `${safePercent}%`;
  elements.progressPercent.textContent = `${Math.round(safePercent)}%`;
  elements.progressExtra.textContent = extra || "Bereit";
}

function populateSelect(selectElement, options) {
  selectElement.innerHTML = "";

  for (const option of options) {
    const optionElement = document.createElement("option");
    optionElement.value = option.value;
    optionElement.textContent = option.label;
    selectElement.appendChild(optionElement);
  }
}

function refreshSelectors() {
  const selectors = state.info ? state.info.selectors : null;
  const mediaType = getSelectedMediaType();

  if (!selectors) {
    populateSelect(elements.formatSelect, []);
    populateSelect(elements.qualitySelect, []);
    return;
  }

  const formatOptions = mediaType === "video" ? selectors.videoFormats : selectors.audioFormats;
  const qualityOptions = mediaType === "video" ? selectors.videoQualities : selectors.audioQualities;

  populateSelect(elements.formatSelect, formatOptions);
  populateSelect(elements.qualitySelect, qualityOptions);
}

function renderVideoInfo(info) {
  elements.videoInfoCard.classList.remove("hidden");
  elements.videoTitle.textContent = info.title;
  elements.videoMeta.textContent = `${info.uploader} / ${formatDuration(info.durationSeconds)}`;
  elements.videoSourceFormats.textContent = `Erkannte Formate: ${info.sourceFormats.total} Quellformate verfuegbar`;
  elements.thumbnail.src = info.thumbnail || "";
  elements.thumbnail.alt = info.title;
}

function formatHistoryQuality(entry) {
  if (entry.quality === "best") {
    return "Beste Qualitaet";
  }

  if (entry.mediaType === "audio") {
    return `${entry.quality} kbps`;
  }

  return `${entry.quality}p`;
}

async function analyzeCurrentUrl() {
  const url = elements.urlInput.value.trim();

  if (!url) {
    setStatus("URL fehlt", "Bitte zuerst einen Link einfuegen.", 0, "Eingabe erforderlich");
    return;
  }

  setBusy(true);
  setStatus("Analysiere Video", "Metadaten und Formatoptionen werden geladen ...", 8, "yt-dlp fragt Daten ab");

  try {
    const info = await window.ytDownloader.fetchVideoInfo(url);
    state.info = info;
    state.lastOutputPath = info.lastOutputPath || null;
    renderVideoInfo(info);
    refreshSelectors();
    elements.downloadButton.disabled = false;
    elements.revealButton.disabled = !state.lastOutputPath;
    elements.formatSelect.disabled = false;
    elements.qualitySelect.disabled = false;
    setStatus("Video geladen", info.title, 0, "Bereit zum Download");
  } catch (error) {
    state.info = null;
    elements.videoInfoCard.classList.add("hidden");
    elements.downloadButton.disabled = true;
    elements.revealButton.disabled = true;
    elements.formatSelect.disabled = true;
    elements.qualitySelect.disabled = true;
    setStatus("Analyse fehlgeschlagen", error.message, 0, "Bitte Link pruefen");
  } finally {
    setBusy(false);
  }
}

function renderHistory(historyEntries) {
  state.history = historyEntries;

  if (!historyEntries.length) {
    elements.historyList.className = "history-list empty-state";
    elements.historyList.textContent = "Noch keine Historie vorhanden.";
    return;
  }

  elements.historyList.className = "history-list";
  elements.historyList.innerHTML = "";

  for (const entry of historyEntries) {
    const card = document.createElement("article");
    card.className = "history-item";

    const title = document.createElement("h3");
    title.textContent = entry.title;

    const meta = document.createElement("p");
    meta.textContent = `${entry.mediaType === "audio" ? "Audio" : "Video"} / ${entry.format.toUpperCase()} / ${formatHistoryQuality(entry)}`;

    const date = document.createElement("p");
    date.textContent = `Zuletzt: ${formatDate(entry.downloadedAt)}`;

    const actions = document.createElement("div");
    actions.className = "history-actions";

    const reuseButton = document.createElement("button");
    reuseButton.type = "button";
    reuseButton.className = "button ghost";
    reuseButton.textContent = "Erneut laden";
    reuseButton.addEventListener("click", async () => {
      elements.urlInput.value = entry.url;
      await analyzeCurrentUrl();
    });

    actions.appendChild(reuseButton);

    if (entry.outputPath) {
      const revealButton = document.createElement("button");
      revealButton.type = "button";
      revealButton.className = "button ghost";
      revealButton.textContent = "Explorer";
      revealButton.addEventListener("click", async () => {
        try {
          await window.ytDownloader.showInFolder(entry.outputPath);
        } catch (error) {
          setStatus("Datei nicht gefunden", error.message, 0, "Pfad ungueltig");
        }
      });
      actions.appendChild(revealButton);
    }

    card.appendChild(title);
    card.appendChild(meta);
    card.appendChild(date);
    card.appendChild(actions);
    elements.historyList.appendChild(card);
  }
}

async function startDownload() {
  if (!state.info) {
    setStatus("Kein Video geladen", "Bitte zuerst einen Link analysieren.", 0, "Vorbereitung erforderlich");
    return;
  }

  setBusy(true);
  elements.revealButton.disabled = true;

  try {
    const result = await window.ytDownloader.startDownload({
      url: elements.urlInput.value.trim(),
      directory: elements.directoryInput.value.trim(),
      mediaType: getSelectedMediaType(),
      format: elements.formatSelect.value,
      quality: elements.qualitySelect.value,
      title: state.info.title
    });

    state.lastOutputPath = result.outputPath || null;
    elements.revealButton.disabled = !state.lastOutputPath;
    if (Array.isArray(result.history)) {
      renderHistory(result.history);
    }
  } catch (error) {
    setStatus("Download fehlgeschlagen", error.message, 0, "Fehler");
  } finally {
    setBusy(false);
  }
}

async function chooseDirectory() {
  const selectedPath = await window.ytDownloader.pickDirectory();
  if (selectedPath) {
    elements.directoryInput.value = selectedPath;
  }
}

async function revealLastDownload() {
  if (!state.lastOutputPath) {
    return;
  }

  try {
    await window.ytDownloader.showInFolder(state.lastOutputPath);
  } catch (error) {
    setStatus("Datei nicht gefunden", error.message, 0, "Explorer konnte nichts oeffnen");
  }
}

function handleDownloadProgress(payload) {
  const headlineMap = {
    tooling: "Werkzeuge werden vorbereitet",
    download: "Download aktiv",
    processing: "Nachbearbeitung",
    complete: "Abgeschlossen",
    error: "Fehler"
  };

  const detailParts = [];

  if (payload.currentSpeed) {
    detailParts.push(`Speed: ${payload.currentSpeed}`);
  }

  if (payload.totalSize) {
    detailParts.push(`Groesse: ${payload.totalSize}`);
  }

  if (payload.eta) {
    detailParts.push(`ETA: ${payload.eta}`);
  }

  setStatus(
    headlineMap[payload.phase] || "Status",
    payload.message || "Bitte warten ...",
    payload.percent,
    detailParts.join(" / ") || "Arbeite ..."
  );

  if (payload.status === "complete") {
    elements.revealButton.disabled = !payload.outputPath;
    if (payload.outputPath) {
      state.lastOutputPath = payload.outputPath;
    }
  }
}

async function bootstrap() {
  const [defaultDirectory, historyEntries] = await Promise.all([
    window.ytDownloader.getDefaultDownloadDirectory(),
    window.ytDownloader.getHistory()
  ]);

  elements.directoryInput.value = defaultDirectory;
  renderHistory(historyEntries);
  refreshSelectors();
  elements.formatSelect.disabled = true;
  elements.qualitySelect.disabled = true;
  setStatus("Bereit", "Link einfuegen und Video laden.", 0, "Noch kein aktiver Download");
}

for (const radioButton of document.querySelectorAll('input[name="mediaType"]')) {
  radioButton.addEventListener("change", refreshSelectors);
}

elements.analyzeButton.addEventListener("click", analyzeCurrentUrl);
elements.browseButton.addEventListener("click", chooseDirectory);
elements.downloadButton.addEventListener("click", startDownload);
elements.revealButton.addEventListener("click", revealLastDownload);
elements.urlInput.addEventListener("keydown", async (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    await analyzeCurrentUrl();
  }
});

window.ytDownloader.onDownloadProgress(handleDownloadProgress);
window.ytDownloader.onHistoryUpdated(renderHistory);

bootstrap().catch((error) => {
  setStatus("Initialisierung fehlgeschlagen", error.message, 0, "App konnte nicht starten");
});
