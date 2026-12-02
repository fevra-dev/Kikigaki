# Privacy — 聞き書き Kikigaki

*Effective [EFFECTIVE DATE] · version 1*

Kikigaki is made by Fev ([fevra.dev](https://fevra.dev)) and collects nothing: there are no accounts, servers, analytics, advertising or crash reports, and on Android the app does not even have permission to use the Internet, so nothing it records can leave your phone through the app. What it keeps stays on your device, in the app's own storage or in a folder you choose: your recordings; when, and in which time zone, each was made; a loudness outline used to draw its stroke; your settings; and, only if you press the seal after a take, the place, rounded to the city, neighbourhood or exact precision you pick. The microphone is used only for a take you start (with the record button or the Quick Settings tile), and location only when you press the seal. Android's cloud backup is turned off for the app's storage; on iPhone, takes live in the Files app and are part of your own device backups; in a web browser they stay in that browser's storage. Nothing is shared unless you export it yourself, and exports leave places out unless you choose to include them. You can erase any take, or uninstall the app, at any time; because the developer never receives any of your data, nothing is held anywhere else to access, correct or delete. If you record other people, you are responsible for following the recording laws where you are. Questions: [CONTACT EMAIL].

---

*施行日 [EFFECTIVE DATE] · 第1版*

聞き書きは Fev([fevra.dev](https://fevra.dev))が作っています。このアプリは何も収集しません。アカウント、サーバー、解析、広告、クラッシュ報告はなく、Android 版にはインターネットを使う権限そのものがないため、録ったものがアプリを通じて端末の外へ出ることはありません。保存されるのは、アプリ内の領域またはあなたが選んだフォルダにある、端末の中のものだけです。録音、それぞれを録った日時とタイムゾーン、線を描くための音量の輪郭、設定、そして録音のあとに印を押した場合に限り、あなたが選んだ精度(市・町・所)に丸めた場所。マイクはあなたが始めた録音(録音ボタンまたはクイック設定タイル)にだけ、位置情報は印を押したときにだけ使います。Android ではアプリ領域のクラウドバックアップを無効にしています。iPhone では録音は「ファイル」アプリにあり、あなた自身の端末バックアップに含まれます。ブラウザでは、そのブラウザの保存領域に残ります。あなたが自分で書き出さない限り何も共有されず、書き出しでも、含めると選ばない限り場所は除かれます。どの録音も、アプリそのものも、いつでも消せます。開発者はあなたのデータを一切受け取らないため、開示・訂正・削除の対象となるデータはほかのどこにもありません。他の人を録音する場合は、その場所の録音に関する法律を守る責任があなたにあります。お問い合わせ:[CONTACT EMAIL]。

---

## For reviewers: what the app holds, and where

Prepared with the Subrosa `consent-language` and `data-minimization` workflow (inventory first, then notice).

| Data | Where it lives | Leaves the device? | Why it is needed |
|---|---|---|---|
| Audio of each take | App storage, chosen folder (Android), Files app (iOS), browser storage (web) | Only in an export the person makes | It is the diary |
| Start time + time zone offset | Sidecar `.json` beside the audio | Same | To file the take on the right day where it was recorded |
| Loudness outline (`db`, 10 values/s) | Sidecar | Same | To draw the stroke |
| Place, rounded (city / neighbourhood / exact) | Sidecar, only after the seal is pressed | Only if "Include places" is chosen for an export | Yamabiko (echoes from the same place) |
| Settings (language, quality, sensitivity, duration, export choices) | App preferences | No | Preferences |
| Raw take awaiting encoding (Android) | Private app inbox, deleted once filed | No | Lets a take finish with the screen off or from the tile |

Not collected or stored anywhere: name, account, contact details, device identifiers, IP address, usage statistics, crash data, contacts, photos.
The developer operates no server and receives nothing.

**Permissions (Android):** `RECORD_AUDIO` (takes), `ACCESS_COARSE_LOCATION` / `ACCESS_FINE_LOCATION` (seal only; Android 12+ lets the person choose approximate), `FOREGROUND_SERVICE_MICROPHONE` (the ≤30 s take), `VIBRATE`. **Removed:** `INTERNET`. Folder access uses the Storage Access Framework (one folder the person picks; no storage permission).

**Checklist (consent-language, Step 4):** controller identity and contact ✓ (contact pending, below) · purposes ✓ · legal basis: none required for the developer, who processes no personal data; on-device use is at the person's direction · recipients: none ✓ · transfers: none ✓ · retention: until the person erases the take or removes the app ✓ · rights: no developer-held data to access/correct/delete; full control on device ✓ · children: not directed to children; no data collected ✓ · cookies/tracking: none ✓ · recording other people: responsibility stated ✓.
Canada (PIPEDA) and Japan (APPI): with no collection by the developer, the access, correction and breach-notice duties have nothing to attach to; the notice states this plainly rather than listing rights that cannot be exercised.

**Open before publishing:** `[CONTACT EMAIL]` and `[EFFECTIVE DATE]`.
