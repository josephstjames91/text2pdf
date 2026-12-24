# Text2PDF Desktop for Windows

Offline Windows app that reads a local iPhone backup, lists every text conversation, and exports a selected thread to a print-ready PDF.

## What it does

1. Finds backups from Microsoft Store **Apple Devices** or classic **iTunes**.
2. Reads `sms.db` and Address Book contacts from an unencrypted backup.
3. Lets you search threads, set a title/subtitle and optional date range, then export a multi-page PDF.

If no backup is available yet, use **Demo Mode** to try PDF export immediately.

## Run from source

```bat
cd desktop
python -m pip install -r requirements.txt
python app.py
```

## Tests

```bat
pytest desktop/tests -q
```

## Windows executable

GitHub Actions workflow `.github/workflows/windows-desktop.yml` builds `Text2PDF-Desktop.exe` on `windows-latest` and uploads it as a workflow artifact.

Local one-file build:

```bat
pyinstaller --onefile --windowed --name Text2PDF-Desktop --icon=desktop/assets/text2pdf.ico --add-data "desktop/assets;assets" --paths desktop desktop/app.py
```

## Backup locations

- `%USERPROFILE%\Apple\MobileSync\Backup` — Apple Devices / Microsoft Store
- `%APPDATA%\Apple Computer\MobileSync\Backup` — classic iTunes

Encrypted backups cannot be read. Uncheck **Encrypt local backup** in Apple Devices or iTunes, create a new backup, then click **Refresh**.
