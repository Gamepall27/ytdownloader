# YT Downloader

Electron-App zum Herunterladen von Videos und Audio ueber `yt-dlp`.

## Funktionen

- URL einfuegen und Metadaten laden
- Speicherort auswaehlen
- Video- oder Audio-Download
- Formatwahl fuer Video und Audio
- Qualitaetswahl anhand verfuegbarer Aufloesungen bzw. Bitraten
- Statusanzeige mit Fortschritt und Ladebalken
- Datei direkt im Explorer anzeigen
- Lokale Historie mit Videotitel und Wiederverwendung der Links

## Start

```powershell
npm install
npm start
```

Beim ersten Abruf oder Download laedt die App `yt-dlp` automatisch in das lokale App-Datenverzeichnis.

## Build

```powershell
npm run build
```

Der Windows-Installer (`.exe`) wird danach im Ordner `dist/` erzeugt.

## Hinweise

- Fuer die Entwicklung wird `Node.js 20+` benoetigt.
- Die gebaute Windows-App nutzt die mit Electron gebuendelte Node-Runtime und braucht keine separate Node.js-Installation.
- `ffmpeg` und `ffprobe` werden ueber npm-Abhaengigkeiten bereitgestellt.
