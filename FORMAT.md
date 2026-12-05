# Kikigaki file format, version 1

This describes how 聞き書き keeps takes, so they can be read, synced, backed up and understood without the app,
today or in twenty years. It is the contract between the app and your files. Anything not written here is not promised.

The key words MUST, SHOULD and MAY are used as in RFC 2119.

## 1. A take is two files

A *take* is one recording: 10, 15 or 30 seconds (shorter if it was interrupted). On disk it is a pair of files
with the same name, side by side in one flat folder:

```
2026-11-07_080000_15s.opus    the sound
2026-11-07_080000_15s.json    the sidecar: everything else about the take
```

The folder MAY hold other files (`.stfolder`, notes, anything); readers MUST ignore files they do not understand.
There are no subfolders and no index file. **The folder is the database.**

## 2. Names

```
YYYY-MM-DD_HHMMSS_<seconds>s.<ext>
```

- The date and time are the **wall-clock time where the take was recorded** (its start), not UTC and not the
  reader's time zone. A take started at 08:00 in Tokyo is named `…_080000_…` wherever it is later opened.
- `<seconds>` is the duration rounded to a whole second.
- Names are for people and sorting. The identity of a take is `id` in the sidecar (section 4), never the name.
  Readers MUST NOT parse meaning out of names that the sidecar also states.

## 3. Sound

All audio is **mono, 48 000 Hz**, with **no tags or embedded metadata**: no titles, no dates, no locations,
no device names. The only text in any audio file is the Opus vendor string `kikigaki`.

| `.ext` | MIME (`type` in sidecar) | Content |
|---|---|---|
| `opus` | `audio/ogg; codecs=opus` | Ogg Opus (RFC 7845), 96 kbps. Standard pre-skip in `OpusHead`; final granule position trims to the exact length. |
| `flac` | `audio/flac` | FLAC, 16-bit (standard quality where Opus is unavailable) or 24-bit (lossless setting). STREAMINFO MD5 is left unset (all zero), which the FLAC spec allows. |
| `wav`  | `audio/wav` | PCM WAV, 24-bit. Appears only in exports, or in imported archives. |
| `mp3`  | `audio/mpeg` | Not written. Accepted on import from archives made by early test builds. |

The sound is recorded without echo cancellation, noise suppression or automatic gain, and is never normalised.
The first 15 ms fade in and the last 40 ms fade out, to soften the touch that starts a take and the cut that ends it.

## 4. Sidecar

UTF-8 JSON, one object:

```json
{
  "app": "kikigaki",
  "v": 1,
  "id": 1794006000000,
  "tz": 540,
  "dur": 15,
  "type": "audio/ogg; codecs=opus",
  "audio": "2026-11-07_080000_15s.opus",
  "place": { "lat": 35.32, "lon": 139.55, "p": 2 },
  "db": [-46, -44, -39, -41, "…"],
  "lk": [-49, -47, -41, -43, "…"],
  "sf": [-31, -28, -12, -9, "…"],
  "at": [0, 2, 17, 4, "…"],
  "bc": [4.6, 4.8, 6.1, 5.9, "…"]
}
```

| Field | Type | Meaning |
|---|---|---|
| `app` | string | Always `"kikigaki"`. Readers MUST ignore sidecars without it. |
| `v` | integer | Format version, `1`. |
| `id` | integer | Start of the take, milliseconds since 1970-01-01 UTC. Unique per take; it is the take's identity. |
| `tz` | integer | Offset of the recording place's clock from UTC at the start, in minutes east (Tokyo `540`, Toronto in winter `-300`). Local wall time = `id + tz × 60 000`. |
| `dur` | number | Duration in seconds, to 0.01 s. |
| `type` | string | MIME type of the audio file (section 3). |
| `audio` | string | File name of the sound, in the same folder. |
| `place` | object or `null` | `null` unless the person pressed the seal. See below. |
| `db` | array of integers | The loudness outline: RMS level in dBFS for each consecutive 100 ms of the take (so `10 × dur` values, floor `-90`). Every take has it. |
| `src` | string | *Optional.* Which microphone input recorded the take: `unprocessed` (the phone's raw input), `voice_recognition` (Android's fallback when raw input is not offered; some phones still process it) or `browser` (the web recorder, which asks for processing off but cannot verify it). Absent on imported files and older takes. |
| `lk` | array of integers | *Optional.* Loudness as the ear hears it: ITU-R BS.1770 K-weighted level, LKFS, per 100 ms. |
| `sf` | array of integers | *Optional.* Spectral flatness per 100 ms, `10·log10(SFM / 0.56)` dB over 0–12 kHz from one 2048-point Hann frame centred in the block: about `-60` for a pure tone, `0` for white noise. |
| `at` | array of integers | *Optional.* Attack per 100 ms: the largest rise, in dB, of 10 ms K-weighted energy over the preceding 30 ms, `0`–`40`. Claps, knocks, chirps and consonants are high; steady sound is near 0. |
| `bc` | array of numbers | *Optional.* Brightness per 100 ms: `log2(centroid / 50 Hz)` in octaves, one decimal, `0`–`8`, centroid of the power spectrum limited to 12 kHz. |

`lk`, `sf`, `at` and `bc` are raw measurements, not drawing instructions, so any future brush can reuse them.
They are present on takes recorded with version 1.0 and later, and travel with exports. Older takes have only `db`;
readers SHOULD fall back to it (the app estimates `lk` ≈ `db`, `at` from rises in `db`, and neutral `sf`/`bc`).

**`place`** is stored *only at the precision the person chose*. The finer digits were never written:

| `p` | Seal | Decimal places kept | Roughly |
|---|---|---|---|
| 1 | 市 city | 1 | ±5 km |
| 2 | 町 neighbourhood | 2 | ±500 m |
| 3 | 所 exact | 4 | ±5 m |

`lat` is degrees north (negative south); `lon` is degrees east (negative west), WGS 84.

Readers MUST ignore fields they do not know. Writers MAY add fields in version 1 if older readers can safely
ignore them; any change that would mislead an older reader MUST raise `v`.

## 5. Rules that keep the folder safe to sync

1. **A take exists only once its sidecar exists *and* names an audio file that is present.**
2. Writing: the audio is written first, the sidecar **last**. A crash or a half-finished sync leaves at most an
   orphan audio file, never a sidecar pointing at nothing.
3. Reading: a sidecar whose `audio` is missing is *not yet* a take (it may still be syncing). Show nothing; look again later.
   An audio file without a sidecar is ignored.
4. Deleting: the sidecar is removed **first**, then the audio.
5. Changing a take's place rewrites only the sidecar. The sound is never rewritten.
6. Two sidecars with the same `id` are the same take; keep one.

These rules make the folder safe for Syncthing, rsync, cloud folders or copying by hand, in any direction, at any time.

## 6. Days

A take belongs to the calendar day of its local wall time (`id + tz`), not the day in the reader's current time zone.
Days with no takes are simply empty: there is no record of absence.

## 7. Drawing (informative)

How the app's ink brush turns the measurements into a stroke (`www/brush.js`; the reasoning and sources are in the
calligraphy research report):

- **Pressure** is `lk` over a 400 ms window, mapped from the sensitivity floor (−50, −60 or −70) to −12 LKFS with a lean
  curve (`^1.4`), smoothed so it rises in ~40 ms and falls in ~250 ms, with a brief push after strong attacks (`at` > 15).
- **Every stroke has the same grammar**: an entry (rounded hidden-tip head, or a pointed exposed tip when the take opens on an attack),
  a steady shaft whose width is `36 % + 64 % × pressure`, and an ending chosen from the last second:
  a dewdrop stop (垂露) if the sound was cut off, a hanging needle (懸針) if it faded, a flick (はね) if it ended on a quick-dying sound.
- **Ink** is dipped once and only ever drains, faster under pressure and slow movement, so long takes run drier toward the foot.
- **Dry brush** (*kasure*, 飛白) comes from dryness and speed together, plus noisiness (`sf`): bristles drop out as white streaks
  along the stroke, the outer hairs first. Silence is a dry thread; the stroke never lifts.
- **Bleed** (*nijimi*) appears only where sound lingered with ink in the brush: dark core, slightly darker rim, grey fibrous halo.
- **Tone**: bright, tonal sound (`bc` high, `sf` low) dilutes the ink slightly.
- Each stroke's small irregularities come from a seed derived from `id`, so a take always draws the same way.
- Stroke length is proportional to `dur`; strokes run top to bottom, columns right to left. Empty days keep a full blank column,
  up to a week; longer absences are held to a week's width.

- **Quiet takes are lifted for drawing only**: unprocessed phone audio often sits near −45 dBFS, so each take's levels are raised
  three quarters of the way toward a common loudness (90th percentile to −22 dBFS, at most 20 dB) before any brush draws them.
- **The year view** draws every take as one smooth silhouette of its loudness, whatever the brush.

Sensitivity, the lift and the brush change only this drawing. They never change the files.

## 8. Export archive

Settings → Export writes one ZIP (stored, no compression, the audio is already compressed):

```
kikigaki.json
audio/2026-11-07_080000_15s.opus
audio/…
```

`kikigaki.json` is `{ "app": "kikigaki", "version": 1, "takes": [ … ] }`, where each entry holds `id`, `tz`,
`date` (ISO 8601 UTC, for people), `dur`, `db`, `place`, `file` (path inside the archive) and `type`.
**Places are left out (`null`) unless the person chose to include them** for that export. Each audio entry is
dated when it was recorded, in the wall-clock time where it was recorded (the same time its name carries);
`kikigaki.json` carries the newest recording's date. Nothing records when the export was made. No extra fields,
no comment. Import accepts the same archive and skips
takes whose `id` is already present.

## 9. Reading takes without the app

```python
import json, pathlib, datetime as dt

def takes(folder):
    folder = pathlib.Path(folder)
    for side in sorted(folder.glob("*.json")):
        try:
            m = json.loads(side.read_text("utf-8"))
        except ValueError:
            continue
        if m.get("app") != "kikigaki" or not (folder / m["audio"]).exists():
            continue                          # not ours, or its sound has not arrived yet
        local = dt.datetime.fromtimestamp((m["id"] + m["tz"] * 60000) / 1000, dt.timezone.utc).replace(tzinfo=None)
        yield local, m["dur"], folder / m["audio"], m.get("place")

for when, dur, audio, place in takes("Kikigaki"):
    print(when, f"{dur:.0f}s", audio.name, place or "")
```

Any audio player that plays Ogg Opus and FLAC (VLC, mpv, foobar2000, most phones) plays the sound directly.
