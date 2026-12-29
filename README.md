# 🎬 MovieBox VIP Unlocker

> Watch MovieBox in 1080p. No paywall. No trial lock. No ads. No DevTools.

A tiny Chrome extension that handles the premium unlock automatically so you can just hit play.

## ✨ Features

- **🚀 Stream unlock** — play requests get the VIP restriction removed at the network level
- **🔓 Paywall kill** — premium modal and 5-minute trial bar removed instantly
- **📺 1080p upgrade** — every stream auto-switches to the best available quality
- **🚫 Ad blocking** — verified ad networks, popunders, and trackers blocked at the network level; fake notification overlays removed from the DOM. Scoped to MovieBox mirrors only.

## 🌐 Works On

All MovieBox mirrors in one install:

`themoviebox.xyz` · `netfilm.world` · `123movienow.cc` · `themoviebox.app` · `movieboxonline.net` · `moviebox.co` · `downloadmoviebox.com` · `moviebox01.com`

## 📥 Install (2 minutes, one command)

Pick your OS, run ONE line, then load the extension once. That's it.

### 🪟 Windows

Open **PowerShell**, paste this, hit Enter — it downloads everything and opens the extensions page:

```powershell
Invoke-Expression (Invoke-RestMethod 'https://raw.githubusercontent.com/Radit-lab/moviebox-vip-unlocker/main/scripts/install-windows.ps1')
```

### 🍎 macOS

Open **Terminal**, paste this, hit Enter — same deal:

```bash
curl -fsSL https://raw.githubusercontent.com/Radit-lab/moviebox-vip-unlocker/main/scripts/install-macos.sh | bash
```

### 🧩 Last 2 steps (the script can't click for you)

1. On the extensions page it opened, toggle **Developer mode** ON (top-right)
2. Click **Load unpacked** → pick the folder the script printed (it's also copied to your clipboard)

Then open MovieBox and hit play — the unlock is automatic. ✅

> 💡 The folder lives in `%APPDATA%\moviebox-vip-unlocker` (Windows) or `~/Library/Application Support/moviebox-vip-unlocker` (macOS). Keep it — updates just re-run the same command and reload the extension.

### 📦 Manual install (no scripts)

1. Grab the latest zip from **[Releases](https://github.com/Radit-lab/moviebox-vip-unlocker/releases)** and extract it
2. Open `chrome://extensions` (or `edge://extensions`)
3. Enable **Developer mode** (top-right)
4. Click **Load unpacked** → select the extracted folder
5. Play anything — done ✅

## 🎛️ Usage

Click the extension icon to open the popup. One toggle controls everything — flip it off anytime to disable all features.

## 🛠️ How It Works

| File | Job |
|---|---|
| `manifest.json` | Extension setup + permissions |
| `rules.json` | Rewrites the VIP-restrict header on play requests |
| `adblock.json` | Blocks verified ad/popunder/tracker domains (scoped to MovieBox mirrors) |
| `inject.js` | Kills the trial lock before the site starts it + blocks popup/popunder windows |
| `content.js` | Removes paywall UI, ad overlays + upgrades to 1080p |
| `background.js` | Enables/disables everything from the toggle |
| `popup.*` | The little popup UI |
| `scripts/` | One-line installers + the release zip builder |
| `.github/` | GitHub Action that builds the release zip on every tag |

## 🔄 Updating (automatic)

**You don't have to do anything anymore.** The extension checks the GitHub Releases page every 4 hours. When you (the owner) push a new tagged release, the GitHub Action builds the zip automatically — and the extension on every user's browser downloads it and swaps its own files in place, then reloads itself. Your toggle setting survives the swap.

Two small fallbacks:

- On the very first run after a fresh install, the updater needs a browser wake-up (open Chrome) to start checking
- If Chrome blocks the file swap (rare), the zip lands in your **Downloads** folder instead and the popup shows a one-line note — just re-run the install command for your OS and it applies in seconds

If you ever want to force it: re-run the one-line install command for your OS and click the reload icon on the extension card in `chrome://extensions`.

## 📦 Tech

Manifest V3 · JavaScript · Chrome / Edge / Brave

## 📄 Changelog

**v1.8.2** — Added `moviebox01.com` to the supported mirrors (host permissions, both content-script match lists, adblock initiator scoping, docs). Verified live on that domain: unlock headers go out as `X-Vip-Restrict: 0` / `X-Source: hola`, all resolutions return unlocked with URLs, playback reaches 1920×1080, zero `[data-vip-locked]` badges.
**v1.8.1** — 1080p actually plays now. v1.8.0 unlocked every resolution server-side but the player still auto-picked the cheapest tier (480p) from its own bandwidth heuristic, and nothing in the payload forces it higher. The swap now lives in `inject.js` (MAIN world, where the stashed stream and the player share a context): once metadata is there it points `<video>` at the best unlocked MP4, skipping trailers/ads and retrying up to 3× per element if the player resets `src`. DASH/HLS entries are left to the site's player since a bare `src` swap can't drive them without MSE. The duplicate upgrade path in `content.js` was removed so the two swappers can't fight; it keeps only the no-player mount fallback. Verified live: playback reaches 1920×800 on the "1080" entry and keeps running.
**v1.8.0** — Rebuilt against the site's current gate. The old flag-flipping alone stopped working: the server now withholds the 1080p URL entirely (`url:""`), caps `playConfig.maxResolution` at 480, and adds `adUnlockRequired`/`unlockEpisodeCount`/`requiredVipLevel`. Root cause found in the site's own bundle: it checks for a native-app bridge (`window.hola_navigator` / `window.lookr_navigator`) and, when present, sends `X-Vip-Restrict: 0` + `X-Source: hola` and unlocks every resolution server-side. This version defines a no-op bridge stub at `document_start`, so the site takes its own app code path — verified live: all resolutions returned unlocked with URLs, playback runs past the 360s preview mark, zero `[data-vip-locked]` badges. Also: response rewrites now cover `playConfig.maxResolution`, per-stream/dash/hls `vipLocked`, `adUnlockRequired`, `unlockEpisodeCount`, `requiredVipLevel`, and `subject.accessStrategy`; the unlocked best stream is stashed for `content.js` (its isolated-world re-fetch comes back stripped); 1080p swap retries up to 3× per title because the player can reset `src`.
**v1.7.1** — Playback fix. The site now renders a "Premium Content" gate inside the player instead of a video, and gates the stream response itself. Added: removal of the new premium-content-gate section, rewriting of the /subject/play response (vipLocked, limited, freeNum), injecting a free accessStrategy when the detail API returns null, and a direct-stream fallback that mounts a native player if no video element appears after the gate is removed.
**v1.7.0** — Automatic updates. The extension now checks GitHub Releases every 4 hours and applies new versions itself (file swap + self-reload), so users never have to re-install. Release builds are now automatic via GitHub Actions. Toggle setting survives every update.
**v1.6.1** — Easy install. One-line installers for Windows (PowerShell) and macOS that download the latest release, extract it, and open the extensions page with the folder path on your clipboard. Added the release zip builder and an MIT license. Premium badge cleanup: the embedded crown/lock badge icons (base64 SVG images rendered on premium thumbnails) are now removed from the DOM along with any empty wrapper left behind.
**v1.6.0** — Consolidated the adblock ruleset from 17 rules down to a single regex rule (smaller, faster, easier to keep in sync). Synced the popup/popunder blocker domain list with the DNR blocklist (covers all `show-sb.com` / `redgarto.com` subdomains and toast CDN origins). Tightened the `/detail` response rewrite so already-unlocked responses are passed through untouched. Popup version string now reads dynamically from the manifest instead of being hardcoded.
**v1.5.0** — Ad blocking layer. Verified ad/popunder/tracker domains blocked via DNR (scoped to MovieBox mirrors only), popup/popunder windows blocked in the page, fake "New Message!" notification overlays removed. Everything follows the master toggle.
**v1.4.0** — Fixed the toggle so OFF actually disables everything. Added service worker control.
**v1.3.0** — Popup UI + master toggle + multi-mirror support.
**v1.2.0** — Trial lock killed at the source. Renamed to MovieBox VIP Unlocker.
**v1.1** — Fixed 1080p on fresh visits (empty history fallback).
**v1.0** — Initial release.

---

*Personal-use project. For educational purposes only.*
