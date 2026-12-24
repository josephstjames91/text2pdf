# Text2PDF

Text2PDF is a standalone, mobile-first iOS app that turns text, photos, files, and templates into branded PDFs entirely on the device. No account or external server is required.

## Features

- **Create:** name the document, then paste a text-message thread, upload screenshots, import a `.txt`/`.csv`/`.html` export, or type directly.
- **Import:** combine PNG/JPG photos with `.txt` and `.md` files, reorder or remove items, add captions or page breaks, and export one multi-page PDF.
- **Templates:** business letter, notes/memo, and invoice with live subtotal, tax, and total.
- **Brand:** save a reusable header, logo, and drawn signature on the device.
- **Messages:** turn iMessage/SMS threads, screenshots, and export files into clean multi-page PDFs.
- **Library:** keep drafts locally, then reopen, duplicate, delete, or re-export them offline.

PDF generation uses `pdf-lib` in the app. Sharing uses the Web Share API when the iOS WebView supports files, with a download/preview fallback.

## Web development

```bash
npm ci
npm test
npm run build
npm run dev
```

## iOS project

Capacitor is pinned to **8.7.2** so the Swift package matches `ionic-team/capacitor-swift-pm` `8.7.2`.

```bash
npm run build
npx cap sync ios
```

The GitHub Actions workflow `.github/workflows/ios-ipa.yml` builds an unsigned `Text2PDF.ipa` on `macos-15-intel`.

## Install with Sideloadly

1. Download the latest `Text2PDF.ipa` artifact from the GitHub Actions run for this repository.
2. Install [Sideloadly](https://sideloadly.io/) on a Mac or Windows PC.
3. Connect the iPhone with a cable and trust the computer if prompted.
4. Open Sideloadly, drag `Text2PDF.ipa` into the IPA field, and enter the Apple ID used for sideloading.
5. Click **Start**. Keep the phone unlocked until the install finishes.
6. On the iPhone, open **Settings → General → VPN & Device Management**, trust the developer certificate, then launch **Text2PDF**.

A free Apple ID sideload typically lasts 7 days. Reinstall with Sideloadly when the certificate expires.

The app stores brand details, signatures, and the document library on the device. Nothing is uploaded to a Text2PDF server.
