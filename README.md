<div align="center">

<img src="docs/hero.png" alt="Mando: your phone is the remote for the PC plugged into your TV" width="100%">

<br>

**English** · [Español](README.es.md)

[![Release](https://img.shields.io/github/v/release/D13G0ARJ/mando?color=FF7A45&label=release)](https://github.com/D13G0ARJ/mando/releases/latest)
![Windows](https://img.shields.io/badge/PC-Windows%2010%20%2F%2011-0b0c10?logo=windows)
![Android](https://img.shields.io/badge/phone-Android%207%2B-0b0c10?logo=android)
![Browser](https://img.shields.io/badge/browser-Brave%20%C2%B7%20Chrome%20%C2%B7%20Edge%20%C2%B7%20Opera-0b0c10?logo=brave)
[![License: MIT](https://img.shields.io/badge/license-MIT-0b0c10)](LICENSE)

</div>

---

If your PC is plugged into the TV, you probably watch YouTube or Crunchyroll from the couch and get up every time you need to pause, skip an intro or turn the volume down. Remote Desktop from the phone works, but it is slow and fiddly.

**Mando** turns your Android phone into a real remote for that PC. It knows what is playing, shows the cover and the progress bar, and gives you big buttons, a queue, your YouTube and Crunchyroll library, a touchpad and a sleep timer. Everything stays on your home network.

## Features

| | |
|---|---|
| **Now playing** | Title, artwork, progress and seeking for whatever is playing in the browser. Play/pause, ±10 s, previous/next, fullscreen, captions, speed, +85 s. Double-tap the artwork to skip 10 s, swipe it to seek. |
| **Quality** | Pick the video quality from the phone. On YouTube (1080p, 720p…) your choice is remembered and applied to the next videos. On Crunchyroll: *Highest available*, *Moderate* or *Data saver*. |
| **Queue** | Add videos from search, from your library or from the Android share sheet (*Share → Ver en la TV* in the YouTube app). Play now, play next or add to the end. Drag to reorder. The next video starts automatically when the current one ends. |
| **Explore** | YouTube search with suggestions, recent searches and voice search. Your **Home feed, Subscriptions, Watch later, History, Liked videos and Playlists**, plus related videos. |
| **Anime** | A dedicated Crunchyroll mode: **search anime**, *Continue watching* (with progress), *My list*, **this season's simulcasts, Popular and Newly added** with posters. Tap a series to browse its seasons and episodes; while watching, **Series episodes** jumps to any episode. **Marathon mode** plays a whole season (or from the episode you pick) back to back. Switch **audio and subtitles** (Japanese, Latin American dub…) from the phone. |
| **Music and streaming** | **YouTube Music** (search, Explore, Library, Liked, History; next/previous song from the phone), **Netflix** and **Disney+** shortcuts that open on the TV. Videos always open in the browser that has the extension, even if it was closed (choose it in the PC app: *Settings → Open videos in*). |
| **Themes** | Seven themes in *More → Theme*: Carbón, **Cristal** and **Atardecer** (glassmorphism), **Neón**, Abismo, Oro and **Sakura** (light). |
| **Phone screen on the TV** | *More → Show my screen on the TV* mirrors the phone live, with sound on Android 10+. Stop it from the phone, the notification, **Esc** or a double-click on the PC. |
| **Updates** | The PC and the phone tell you when a new version is out and what to do. The extension reloads with one tap from the phone. |
| **Skips** | Automatically presses *Skip intro* and *Skip credits* on Crunchyroll, Netflix and Disney+. Skips sponsors on YouTube with [SponsorBlock](https://sponsor.ajay.app). |
| **Volume** | While something plays, the slider and the phone's **volume buttons** change the volume of that video (YouTube, YouTube Music, Crunchyroll…) instead of the whole PC; with nothing playing they change the PC volume (switch it in *More → Playback*). Works even with the phone locked. Switch the audio output (TV, speakers, headphones) from the phone. |
| **Lock screen** | Media notification with artwork, play/pause, ±10 s and next, so you never need to open the app. |
| **Touchpad** | Mouse with tap, two-finger right click and scroll, press-and-hold to drag, a keyboard that types on the PC, and an optional live preview of the PC screen. |
| **Power** | Sleep timer (15 min to 2 h, **"when this video ends"** or **"after 2, 3 or 4 episodes"**), sleep, shut down, turn off the monitor. Wake the PC with **Wake-on-LAN**. |
| **Zero setup networking** | The phone finds the PC on the LAN by itself. You pair once with a 4-digit code and it reconnects automatically, even if the PC's IP changes. |

## Screenshots

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/control.png" width="200"><br><sub>Now playing</sub></td>
    <td align="center"><img src="docs/screenshots/queue.png" width="200"><br><sub>Queue</sub></td>
    <td align="center"><img src="docs/screenshots/search.png" width="200"><br><sub>Search</sub></td>
    <td align="center"><img src="docs/screenshots/explore.png" width="200"><br><sub>Library</sub></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/screenshots/touchpad.png" width="200"><br><sub>Touchpad</sub></td>
    <td align="center"><img src="docs/screenshots/more.png" width="200"><br><sub>Timer and settings</sub></td>
    <td align="center" colspan="2"><img src="docs/screenshots/pc.png" width="420"><br><sub>PC app (lives in the system tray)</sub></td>
  </tr>
</table>

## Download

> [!NOTE]
> The app interface is currently in Spanish. Labels quoted in this guide are shown as they appear in the app, followed by their English meaning.

| | File | What it is |
|---|---|---|
| 🖥️ | [**Mando-Setup.exe**](https://github.com/D13G0ARJ/mando/releases/latest/download/Mando-Setup.exe) | PC app for Windows 10/11 (installer) |
| 🧩 | [**Mando-Extension.zip**](https://github.com/D13G0ARJ/mando/releases/latest/download/Mando-Extension.zip) | Browser extension for Brave, Chrome, Edge or Opera |
| 📱 | [**Mando.apk**](https://github.com/D13G0ARJ/mando/releases/latest/download/Mando.apk) | Android app (Android 7 or newer) |

All versions and their changes are listed on the [Releases page](https://github.com/D13G0ARJ/mando/releases).

## Installation, step by step

### 1. PC app

1. Download and run **Mando-Setup.exe**. If Windows SmartScreen shows *"Windows protected your PC"*, click **More info → Run anyway**. The app isn't code-signed.
2. Mando opens and adds an icon to the system tray, next to the clock. From then on it starts with Windows.
3. If Windows Firewall asks, tick **Private networks** and click **Allow**. The phone needs this to find the PC.

### 2. Browser extension

You need the extension in the browser where you watch videos.

1. In the Mando window on the PC, click **Abrir carpeta de la extensión** (*open extension folder*). That's the copy bundled with the installer. **We recommend using that folder**, because it's updated every time you install a new version of Mando. (You can also download **Mando-Extension.zip** and unzip it into a folder you will keep.)
2. Open the extensions page:
   - Brave: `brave://extensions`
   - Chrome: `chrome://extensions`
   - Edge: `edge://extensions`
   - Opera / Opera GX: `opera://extensions`
3. Turn on **Developer mode** (top right). Firefox and Safari aren't supported: Mando needs a Chromium-based browser.
4. Click **Load unpacked** and select the folder that contains `manifest.json`.
5. Mando appears in the list. The *Extensión del navegador* card in the Mando window on the PC should now say **Conectada** (*connected*).

### 3. Phone app

1. Copy **Mando.apk** to the phone, or open the download link straight from the phone.
2. Open the file and allow installing apps from that source when Android asks. Then tap **Install**.
3. Open Mando. Make sure the phone is on the **same Wi-Fi network** as the PC.
4. Tap your PC in the list. If it isn't listed, type the IP address shown in the PC app.
5. A **4-digit code** appears on the PC/TV screen. Type it on the phone. You only do this once.
6. Allow notifications so you get the lock-screen controls.

That's it. Play something in the browser and it shows up on the phone.

> [!TIP]
> On Xiaomi, Redmi and POCO phones, go to *Settings → Apps → Mando → Battery saver* and choose **No restrictions**. Otherwise MIUI/HyperOS may stop the lock-screen controls in the background.

### Updating

When a new version is out, **Mando tells you**: an orange banner on the phone and a card in the PC window, with the steps and download buttons.

1. **PC:** install the new `Mando-Setup.exe` over the old one. From the phone you can tap *Descargar en el PC* (*download on the PC*) and the PC opens the download.
2. **Phone:** tap *Descargar Mando.apk* in the banner, open the file and tap **Update**.
3. **Extension:** tap *Recargar extensión* (*reload extension*). If you loaded it from Mando's folder, that's all. If you loaded it from the .zip, unzip the new one over it and click ⟳ in `brave://extensions`.

Your pairing and queue are kept.

### Optional: turn the PC on from the phone

Wake-on-LAN needs a one-time setup on the PC. Enable *Wake on Magic Packet* in the network adapter's properties in Device Manager, and *Wake on LAN* in the BIOS if it has that option. Use a wired connection, because most Wi-Fi adapters can't wake the PC. After that, an **Encender PC** (*turn on PC*) button appears in the app while the PC is asleep.

## How it works

```mermaid
flowchart LR
  subgraph Phone["📱 Android app"]
    UI["React UI<br/>(Capacitor)"]
    SVC["Foreground service<br/>MediaSession · volume keys"]
  end
  subgraph PC["🖥️ Windows PC"]
    APP["Mando tray app<br/>(Electron)"]
    WIN["Windows APIs<br/>SendInput · Core Audio · power"]
    EXT["Browser extension<br/>(Manifest V3)"]
    TAB["YouTube · Crunchyroll<br/>Netflix · any video"]
  end
  UI -- "UDP 8788 discovery" --> APP
  UI <-- "WebSocket 8787" --> APP
  SVC <-- "WebSocket 8787" --> APP
  APP --> WIN
  APP <-- "WebSocket (localhost only)" --> EXT
  EXT <--> TAB
```

- **PC app** (`pc/`, Electron). Runs the local server, shows the pairing code and talks to Windows through [koffi](https://koffi.dev): `SendInput` for mouse and keyboard, Core Audio COM for volume and outputs, power management for sleep and shutdown. It also stores the queue.
- **Extension** (`extension/`, Manifest V3). Finds the `<video>` in every tab, reports what is playing and runs commands (seek, skip, captions…). It reads the YouTube and Crunchyroll library with the session you already have in the browser. Nothing is sent to any server other than those sites.
- **Phone app** (`movil/`, Capacitor + React + Vite). The UI is a web app with a native plugin for LAN discovery, volume keys, voice input, sharing and Wake-on-LAN. It also has a foreground service with a `MediaSession`, a remote volume provider and a `MediaRoute2ProviderService`. Android 13+ requires that last one before it gives the volume keys to a remote session.

### Privacy and security

- Everything runs on your local network. There is no account, no cloud and no telemetry.
- A phone can only connect after you type the code shown on the PC's screen. Each phone gets its own token, and you can revoke it from the PC app at any time.
- The extension socket only accepts connections from `127.0.0.1` with a `chrome-extension://` origin.
- SponsorBlock is queried by hash prefix, so the video you are watching isn't revealed to it.

## Build from source

Requirements: Node.js 20+, Windows 10/11 for the PC app, and Android Studio (JDK 21 and Android SDK) for the phone app.

```bash
git clone https://github.com/D13G0ARJ/mando.git
cd mando

# PC app
cd pc
npm install
npm start           # run in development
npm run dist        # build the installer into pc/dist/

# Phone app
cd ../movil
npm install
npm run dev         # UI in the browser (http://localhost:5173)
npm run android     # build the web UI and sync it into android/
cd android
./gradlew assembleDebug    # app/build/outputs/apk/debug/app-debug.apk
```

To build a signed release APK, create `movil/android/keystore.properties`:

```properties
storeFile=mando.keystore
storePassword=…
keyAlias=…
keyPassword=…
```

Then run `./gradlew assembleRelease`. The keystore and its properties are git-ignored.

### Project layout

```
mando/
├── pc/           Electron tray app: server, pairing, Windows integration, queue
│   ├── src/      server.js · win.js (FFI) · queue.js · store.js · youtube.js
│   └── renderer/ PC window and the pairing-code screen
├── extension/    Manifest V3 extension: player control, library, skips
├── movil/        Android app (Capacitor + React)
│   ├── src/      screens, connection, native bridge
│   └── android/  native plugin, MediaSession service, route provider
├── tools/        icon generator
└── docs/         images for this README
```

## Troubleshooting

| Problem | Fix |
|---|---|
| The phone doesn't find the PC | Both need to be on the same network. Check that Windows treats the network as *Private* and that Mando is allowed in the firewall. You can also type the IP shown in the PC app. |
| "Missing browser extension" | Load the extension (step 2) in the browser you watch in, and make sure it is enabled. |
| Nothing shows as playing | The video's browser window must be visible. Chromium doesn't start media in minimized or hidden windows. |
| Volume buttons don't work when locked | They control the PC while something is playing. On Xiaomi phones, also turn off battery restrictions for Mando. |

## Disclaimer

Mando is an independent project. It is not affiliated with, endorsed by or sponsored by YouTube, Google, Crunchyroll, Netflix, Disney or Brave. All trademarks belong to their owners. Mando only controls the browser you're already logged into. It doesn't download, record or redistribute any content.

## License

[MIT](LICENSE) © D13G0ARJ
