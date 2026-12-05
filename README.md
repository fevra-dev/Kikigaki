# 聞き書き Kikigaki

A sound diary. Each entry is one recording (a *take* in the code and file format): 10, 15 or 30 seconds, drawn as a single vertical ink stroke.
Loud moments bleed (nijimi), quiet ones go dry-brush (kasure). Strokes run right to left like vertical text.
Empty days stay blank. Nothing leaves the device.

Docs: [FORMAT.md](FORMAT.md) (how takes are stored, readable without the app) · [PRIVACY.md](PRIVACY.md) (privacy policy, EN/JA)

## Principles
- **One take.** No trim, no retake. Hold a stroke slowly to let it fade.
- **Listen along the stroke.** Tap to play, drag along a stroke to scrub; the playhead is a line, a dot, or a reveal. Takes are decoded whole and played through Web Audio, so length and seeking are exact and every stop fades.
- **Raw sound.** Echo cancellation, noise suppression and auto-gain are off. Sensitivity changes only the drawing.
- **Measured once, drawn many ways.** Each take stores, per 100 ms, its RMS level plus four measurements: K-weighted loudness (BS.1770), spectral flatness, attack and brightness (`www/features.js`, ~60–80 ms for a 30 s take). They are raw physics, not drawing choices, so brushes can change without touching recordings.
- **Ten brushes** (Settings → 描く → 筆, each shown live on your latest take): 運筆 Living (default), 墨 Ink, 骨 Bone, 飛白 Flying white, 糸 Thread, 砂紋 Raked sand, 点 Stipple, 竹 Bamboo, 煙 Smoke, 罫 Lines. Drawing only; recordings never change. The gallery that chose them is `design/waveforms.html` (a design tool, not part of the app).
- **Quiet sound still shows.** For drawing only, each take is lifted part of the way toward a common loudness, so unprocessed phone audio is not a hairline. The files are untouched.
- **A brush that behaves like a brush.** The Ink brush (`www/brush.js`) follows calligraphic stroke grammar: loudness is pressure inside a fixed entry–shaft–ending, the ink drains, dry brush opens as streaks along the stroke, and bleed appears only where sound lingered. Each stroke is drawn once to an image and cached. Research: `docs/Calligraphy brush stroke rendering.md`.
- **Import any audio.** Settings → 読み込む takes a Kikigaki export or ordinary audio files (m4a from a phone recorder, mp3, wav, flac, ogg…). Each file becomes one take at your Sound quality, up to its first 30 seconds, dated from when the file was made.
- **The year at a glance.** Pinch out (or touch a date) to see every day of the year as a narrow column, each take a plain silhouette whatever the brush; touch a stroke to return to that day.
- **Native takes on Android.** A short foreground service records 48 kHz float from the `UNPROCESSED` source where the phone supports it (else `VOICE_RECOGNITION`, with AGC/NS/AEC explicitly disabled). The take finishes even if the screen locks; the haptic fires only after the mic is closed. Takes land in a private inbox and the web layer encodes and files them. iOS and browsers use the Web Audio recorder.
- **Quick Settings tile (Android).** Add 聞き書き to Quick Settings: one touch records one take with the last chosen length, without opening the app. It is filed the next time the app opens (no seal: the place would be wrong by then). Android 14+ only lets a visible app start the mic, so the tile opens an invisible activity that starts the take and closes.
- **Place only by choice.** The seal cycles 印 → 市 city (~11 km) → 町 neighborhood (~1 km) → 所 exact → off. Only the chosen precision is stored. In English the seal shows a pin whose radius narrows instead (pin → pin in a circle → pin on a ripple → crosshair).
- **Yamabiko.** Never asks for location; shows echoes only if location is already allowed.
- **The files are the database.** Every take is an ordinary audio file plus a small `.json` sidecar. Audio is written first and the sidecar last, so a take exists only once it is whole, and a half-synced take stays invisible until its audio arrives.
- **Private by construction.** No `INTERNET` permission, no backups (`allowBackup=false`, extraction rules exclude everything), strict CSP, no analytics, no Google Play Services.

## Formats
| | Stored | Notes |
|---|---|---|
| 標準 Standard | Ogg Opus 96 kbps, 48 kHz mono | Falls back to FLAC 16-bit where WebCodecs Opus or Ogg playback is missing (some iOS versions) |
| 原音 Lossless | FLAC 24-bit, 48 kHz mono | Own encoder (`www/audio.js`), bit-exact, verified with ffmpeg |

Export (Settings → 書き出し): one ZIP with `kikigaki.json` + audio as is, Opus, FLAC 24 or WAV 24. Places are removed unless Locations → Keep is chosen; entries are dated when they were recorded (never when exported) and carry no extra fields or comments, and audio carries no tags (checked by `tests/export_metadata.py` with zipfile + ffprobe).
Import accepts the same ZIP and skips takes already present.

## Where takes live
| Platform | Location | Survives uninstall |
|---|---|---|
| Android | Private app storage until you choose a folder (Settings → 保存先), then that folder via the Storage Access Framework. No storage permission; access to that one folder only. Choosing a folder copies, verifies, then removes the private copies. | Yes, once in a folder |
| iOS | `Documents/Kikigaki`, shown in Files › On My iPhone › 聞き書き | No (iOS deletes app documents with the app) |
| Browser | IndexedDB | No; export to keep a copy |

```
2026-11-07_080000_15s.opus
2026-11-07_080000_15s.json   {"app":"kikigaki","v":1,"id":…,"tz":540,"dur":15,"type":"audio/ogg; codecs=opus","audio":"2026-11-07_080000_15s.opus","place":null,"db":[…]}
```
Names use the wall-clock time where the take was recorded. The folder syncs cleanly with Syncthing.
Moving between two folders moves nothing: they are your files, so move them yourself and choose the new folder.

## Layout
```
www/            the whole app (plain JS, no bundler)
  app.js        UI, playback, seal, yamabiko, export/import
  brush.js      the Ink brush (calligraphic stroke model)
  brushes.js    six more brushes: Bone, Living, Flying White, Thread, Raked Sand, Stipple
  features.js   the per-100 ms measurements
  store.js      where takes live: IndexedDB · app files · chosen folder
  audio.js      envelope, FLAC/WAV/Ogg-Opus/MP3 encoders, ZIP
  capture-worklet.js   raw PCM capture on the audio thread
  fonts/        Noto Serif JP subset (OFL) — scripts/font.sh rebuilds it
android/ ios/   Capacitor 8 projects
  android/app/src/main/java/dev/fevra/kikigaki/
    FolderPlugin.java     the chosen folder (SAF)
    RecorderService.java  native take (foreground service, raw source, inbox)
    RecorderPlugin.java   bridge to the service and inbox
    CaptureTile.java      Quick Settings tile
    CaptureActivity.java  invisible: starts a take from the tile
design/         brush-icon.py renders every app/store icon from logo/brush/source.jpg (the brush 聞); icon.html (the earlier typeset seal), logo/, logos.html, waveforms.html
tests/          headless Chrome tests; mock-capacitor.js stands in for the native bridge
fastlane/       F-Droid / store listing (en-US, ja-JP)
fdroid/         draft fdroiddata recipe
```

## Build
Web preview: `npm i && npm run serve` → http://localhost:8765
One-file build for a phone: `npm run single` → `dist/kikigaki.html` (the mic needs https or localhost)
Tests: `npm test` (Node, plus Python Playwright + Chrome)

Android (needs JDK 21 + Android SDK):
```
npm ci && sh scripts/prepare-android.sh
cd android && ./gradlew assembleRelease
```
`prepare-android.sh` does not need the Capacitor CLI, so it works on Debian's Node (as F-Droid uses).
After adding or removing a plugin, run `npx cap sync` (Node ≥ 22) and commit the regenerated
`android/capacitor.settings.gradle`, `android/app/capacitor.build.gradle` and `android/app/src/main/assets/capacitor.*.json`.

iOS (needs macOS + current Xcode): `npx cap sync ios && npx cap open ios`, then in Xcode add
`App/PrivacyInfo.xcprivacy` to the App target once (drag in, tick "App").

## F-Droid checklist
- [x] GPL-3.0-or-later, all dependencies FLOSS (Capacitor + plugins MIT, Noto Serif JP OFL); no third-party code runs in the web layer
- [x] No Play Services / Firebase; Capacitor's google-services hook removed; geolocation uses the WebView, not `@capacitor/geolocation`
- [x] `dependenciesInfo` disabled (no Google-encrypted metadata block)
- [x] fastlane metadata with icon and screenshots
- [ ] Note for reviewers: `FOREGROUND_SERVICE_MICROPHONE` is used only for the ≤30 s take started by the person (button or tile)
- [x] PRIVACY.md filled (contact, effective date); still to publish at fevra.dev
- [ ] Publish repo, tag `v1.0.0`, open a merge request to fdroiddata with `fdroid/dev.fevra.kikigaki.yml`
- [ ] Optional: reproducible builds (sign with your own key and add `AllowedAPKSigningKeys`)

## Licenses
Code: GPL-3.0-or-later (`LICENSE`). Font: SIL OFL 1.1 (`www/fonts/LICENSE.txt`).
