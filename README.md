# NetOut TV

An Android TV client for [netout.pages.dev](https://netout.pages.dev/), built as a
hardened WebView shell with a real D-pad navigation layer injected into the page.

- **Minimum Android version:** 11 (API 30)
- **Target:** Android 15 (API 35)
- **Form factors:** Android TV / Google TV (leanback launcher), plus phones and
  tablets if sideloaded

---

## Why a shell, and what the shell adds

NetOut is a mouse-and-touch web app: its posters are plain `<div class="tmdb-movie-card">`
elements with no tab order, and its layout branches on `window.innerWidth >= 1000`
and `matchMedia('(hover: hover)')`. Dropped into a stock WebView on a TV it renders
the phone layout and cannot be driven with a remote at all.

`app/src/main/assets/tv.js` is injected **before the page's own scripts run** and fixes
exactly those gaps:

| Problem on a TV | What the injected layer does |
|---|---|
| Panel density makes the CSS viewport ~960px → mobile layout | The **native** side lays the WebView out wider in device pixels and scales it down, giving a 1280 CSS-px canvas on any panel (see `MainActivity.applyTenFootViewport`) |
| Site asks for `(hover: hover)` / `(pointer: fine)` and gets "no" | Patches `window.matchMedia` to answer for a remote |
| Cards are unfocusable `<div>`s | Geometric spatial navigation over a curated selector set, weighted so "down" stays in the same column |
| No visible focus | A 4px red focus ring with scale-up, sized to be read from a sofa |
| Rows scroll horizontally on hover | `scrollIntoView({block:'center', inline:'center'})` on every focus move |
| Mouse-only scroll arrows | Hidden and excluded from the focus set |
| Enter does nothing on a `<div>` | Synthesises `mouseover`/`mousedown`/`mouseup` then `click()` |
| Navigation reaches through modals and the profile gate | Scopes focus to the topmost layer, found via the page's own full-screen scrim |
| The site's "Get the Netout app" prompt covers the app | Reports `display-mode: standalone`, plus a CSS hard block on `#phModal` |

The native side (`MainActivity`) adds what a page cannot do for itself: the
resolution-independent layout canvas, fullscreen video surfaces, BACK semantics,
media-remote keys, immersive mode, keep-screen-on, external-link routing and an
offline page.

### Why the layout width is fixed natively, not in JavaScript

A WebView's CSS width is `widthInPixels / displayDensity`. A 720p TV at 213dpi
reports **961 CSS px**, just under the site's own `innerWidth >= 1000` desktop
breakpoint, so it renders the compact layout. Overriding `<meta name="viewport">`
does not fix it: the site ships **three** viewport tags, and rewriting all of them
on a live device moved `documentElement.clientWidth` to 1280 while `innerWidth`
stayed at 961 — the value the site actually tests.

`applyTenFootViewport()` therefore sizes the WebView to `1280 x density` device
pixels and applies a uniform compositor downscale to fit the panel. The page
measures the larger canvas; the viewer sees it fill the screen. Panels that are
already wide enough (most 1080p and 4K boxes) are left at native resolution,
because upscaling would only cost sharpness.

---

## Project layout

```
app/src/main/
  AndroidManifest.xml            leanback + launcher intents, TV feature flags
  assets/tv.js                   injected D-pad navigation layer
  assets/error.html              offline screen (remote-operable)
  java/dev/netout/tv/
    NetOutApp.kt                 enables WebView debugging in debug builds
    Config.kt                    site URL, in-app host allowlist, tunables
    MainActivity.kt              WebView setup, BACK handling, media keys
    TvWebViewClient.kt           navigation routing, script injection, errors
    TvWebChromeClient.kt         fullscreen video, progress, popup windows
  res/drawable/tv_banner.xml     Android TV home-screen banner (320x180dp)
```

---

## Building

Requires JDK 17 and an Android SDK with platform 35.

This machine has a JDK at `%LOCALAPPDATA%\Programs\jdk-17.0.20.1+1` but no
`JAVA_HOME` and no `java` on `PATH`, so `gradlew.bat` fails with
*"JAVA_HOME is not set and no 'java' command could be found"*. `build.ps1`
sets it for the one command and forwards its arguments to Gradle:

```powershell
.\build.ps1 assembleDebug
```

```powershell
.\build.ps1 assembleRelease
```

To drop the wrapper, set `JAVA_HOME` permanently and open a new terminal:

```powershell
setx JAVA_HOME "$env:LOCALAPPDATA\Programs\jdk-17.0.20.1+1"
```

APKs land at `app/build/outputs/apk/debug/app-debug.apk` and
`app/build/outputs/apk/release/netout.apk`.

### Install on a TV

```powershell
adb connect <tv-ip>:5555
```

```powershell
adb install -r app\build\outputs\apk\release\netout.apk
```

The app then appears in the Android TV launcher's apps row using the banner from
`res/drawable/tv_banner.xml`.

### Debugging the page on a TV

Debug builds enable WebView contents debugging. With the device on adb, open
`chrome://inspect` on your desktop Chrome and the TV's WebView will be listed.

---

## Ad and redirect blocking

The streaming chain injects redirect advertising. Left alone this is worse on a
TV than in a browser: a redirect to an unrecognised host was handed to the
system, which launched the TV's own browser on a gambling page, with this app
pushed to the background and no way back using only a remote.

Requiring a user gesture is **not** enough — Blink keeps user activation alive
for seconds after a click, so a redirect fired shortly after the viewer presses
Play still arrives flagged as gesture-driven.

The shell therefore refuses by default:

- popups are off entirely (`setSupportMultipleWindows(false)`,
  `javaScriptCanOpenWindowsAutomatically = false`), so `window.open` ads cannot
  create a window and `target="_blank"` loads in place;
- a sub-frame may never navigate the viewer off the site;
- only `Config.EXTERNAL_ALLOWED_HOSTS` (currently `t.me`) may ever start
  another app, and only from a main-frame navigation with a gesture;
- everything else is dropped and logged in debug builds.

Verified on device: `blocked (not an allowed destination): hai8g.com/4/9119528`,
with the app still in the foreground.

## Remote control mapping

| Key | Behaviour |
|---|---|
| D-pad arrows | Move focus; inside a fullscreen video, seek ±10s |
| D-pad centre / Enter | Activate the focused element; in fullscreen video, play/pause |
| Back | Exit fullscreen → let the page close a dialog → `history.back()` → press twice to exit |
| D-pad centre on a player `<iframe>` | Hands the remote to the embedded player until Back |
| Play / Pause / Play-Pause | Controls the active `<video>` |
| Fast-forward / Rewind | ±10 seconds |
| Stop | Pause and seek to 0 |

An embedded player gets the remote only once the viewer deliberately enters it
with the centre key; Back hands control straight back. This distinction matters
because autoplaying trailers take DOM focus on their own, and without it the
remote appears dead while a trailer is running.

---

## Configuration

Everything site-specific is in two places:

- `app/build.gradle.kts` — `SITE_URL` and `SITE_HOST` build config fields.
- `app/src/main/java/dev/netout/tv/Config.kt` — the in-app host allowlist
  (`IN_APP_HOSTS`, which must include `vidout.pages.dev`, the player `/watch`
  embeds as `#movie-player-iframe`), the outbound allowlist
  (`EXTERNAL_ALLOWED_HOSTS`), the layout width (`TARGET_CSS_WIDTH`), and the
  user agent suffix.

Hosts **not** in `IN_APP_HOSTS` are handed to the system (so the footer's Telegram
link leaves the shell instead of trapping the viewer in a page with no browser chrome).

The app launches `https://netout.pages.dev/home?from=tv`. The site already recognises
a `?from=app` parameter, so `from=tv` gives you a hook to serve TV-specific markup
later without touching the APK.

---

## Before a Play Store release

These are deliberately **not** done yet:

1. **Banner artwork.** `tv_banner.xml` is a generated vector placeholder. Google Play
   wants a 320×180 PNG in `res/drawable-xhdpi/tv_banner.png` and a separate 1280×720
   banner on the store listing.
2. **TV-only listing.** Flip `android.software.leanback` to `required="true"` in the
   manifest if the app should only be installable on TVs.
3. **Content rights.** The shell renders third-party embed hosts (`db.hls.lol`,
   `api.cinewave.qzz.io`). Play's policies on streaming catalogues apply to the app,
   not just the website — confirm you hold distribution rights for everything the
   catalogue serves before submitting.

---

## Verified on device

Tested on a **HiSmart 2K ATV4** (Android 11 / API 30, `leanback_only`,
1280x720 @ 213dpi, WebView 142) over `adb connect`, driving it with real
`input keyevent` D-pad presses:

- installs to the Android TV launcher row with its banner;
- profile gate → home → row navigation → title modal → player, all by remote;
- exactly one focus ring at all times, correctly scoped to the active layer;
- CSS viewport 1280x720 on a panel that natively reports 961 CSS px;
- the site's install prompt never appears;
- the player chrome loads with quality, subtitle and transport controls.

That device reports exactly one display mode, `1280x720@60` (`type=INTERNAL`),
so it is a 720p panel; there is no FHD mode to select. The same APK renders
natively at 1080p or 4K on a higher-resolution box, and `applyTenFootViewport()`
leaves those panels untouched.

## Release signing

`assembleRelease` produces a **signed** `netout.apk`, ready to sideload.

The key lives in two gitignored files in the project root:

| File | What it is |
|---|---|
| `netout-release.jks` | PKCS#12 keystore, RSA 4096, alias `netout`, valid until 2054 |
| `keystore.properties` | store path, alias, and passwords read by `app/build.gradle.kts` |

Certificate SHA-256:
`98:E0:24:99:26:26:07:99:E6:03:E1:C2:BD:06:7F:59:85:09:5E:C5:75:A4:71:DB:6A:13:45:CE:5A:76:52:C2`

Verified with `apksigner verify`: signed under **APK Signature Scheme v3**.
v1 and v2 are absent by design — at `minSdk 30` AGP drops them as redundant,
and every Android 11+ device verifies v3.

> **Back both files up somewhere safe, outside this folder.**
> Android identifies an app by its signing key. Lose the keystore or its
> password and you cannot ship an update that upgrades an existing install;
> you would need a new `applicationId` and every user would have to reinstall.

If `keystore.properties` is missing the project still builds — `assembleRelease`
simply produces an unsigned APK instead.

## Known limitations

- Navigation quality depends on the site's DOM. If NetOut renames `.tmdb-movie-card`
  or restructures its rows, update the `FOCUSABLE` selector list in `tv.js`.
- Keys inside a cross-origin player `<iframe>` cannot be remapped from the shell;
  whatever that player supports is what the remote gets.
- `targetSdk 35` means Android 15's edge-to-edge enforcement applies; the app runs
  immersive so there is nothing to inset, but re-check if you add native chrome.
- **The stream source shows its own bot check.** On playback the upstream
  provider can present a "Confirm you're not a robot — scan the QR code with
  your phone" interstitial. That is the content provider's gate, not the shell;
  it appears in an ordinary browser too and is deliberately not worked around.
- Blocking is host-based, so a new ad domain is blocked automatically (it is not
  on the allowlist), but a legitimate new player host must be added to
  `IN_APP_HOSTS` or playback will fail.

## License

[MIT](LICENSE).

This covers the Android client in this repository only. It says nothing about
the media reachable through the app: that content is served by third parties
and is not distributed here. See *Content rights* above.
