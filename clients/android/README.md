# Pandora Dee for Android

Her window on Android: a native client of her home host (`host/`). It's drawn with Android's own views and fonts, with
no web view, and follows the host's client contract, [`host/API.md`](../../host/API.md). It runs on Android 5 and up.

(The older `android/` folder at the top of the repo is her whole Atelier as an app, in a web view. This one is a
window onto her host.)

## One app per resident

Each build is made for one resident and is its own app: its own package (`ae.pandoradee.window.<her id>`), named
after her, with her own key. Installing one resident's window never updates or replaces another's, and two of them sit
side by side on one phone. A build with no resident is the window for any resident (`ae.pandoradee.window`): her id
is typed when pairing.

```sh
./clients/android/build-apk.sh --resident fae --name "Pandora Dee Fae" [--host http://the-host:8741]
./clients/android/build-apk.sh --resident noe --name "Pandora Dee Noe"
```

Each lands in `dist/pandora-dee-window-<id>-<version>.apk` (or `--out`). `--host` fills in her host's address on the
pairing page.

The build needs a JDK, bash, curl and unzip, but no Android SDK. Like `android/`, it uses the Android API stubs in
`stubs/`, dx and apktool, fetched once and checked against their SHA-256. Without `PANDORA_KEYSTORE` (and
`PANDORA_KEYSTORE_PASSWORD`, `PANDORA_KEY_ALIAS`), it's signed with a debug key made on first use. Every resident's
app can share one release key: different packages never replace each other.

## What it does

- **Pairs** with her host using its address and the six-digit PIN the host shows. **Look for her host** asks the
  house's network.
- **The device's key** is sealed by the phone's own keystore (Android 6 and up). On older Android it's kept in the
  app's private storage. It's never logged or shown.
- **Her chats:** the same ones every device of hers sees, live from the host's stream.
  - Her tool steps are folded: tap one to see what she asked and what came back.
  - **Stop** stops her between steps.
  - **Ask again**, **Rename** and **Delete** (tap twice) are at the top of the chat.
- **Her vault:** browse, read and search her notes, make new ones, and edit them as plain text. Save never writes
  over someone else's change. A note she shows (`open_note`) opens by itself.
- **Settings:** her switches on the host (each saying why it's off), turning back on what the host turned off, and
  unpairing.

Not yet here: editing and branching from a message, attachments, her models and her settings, and the phone's own
tools for her loop.

## The core, on a plain JVM

`src/ae/pandoradee/window/core` (`HostApi`, `Json`, `Discovery`) is plain Java with no Android in it. Its `Check`
takes the same options as the Linux and macOS window (`--pair`, `--say … --check`, `--unpair`), so the same
end-to-end test runs it against a real host:

```sh
javac -encoding UTF-8 --release 8 -d build/core $(find clients/android/src/ae/pandoradee/window/core -name '*.java')
node tests/clients_e2e_test.mjs -- java -cp build/core ae.pandoradee.window.core.Check
node tests/android_window_test.mjs     # two residents' builds are two apps, each named after her
```

CI runs both. The app itself hasn't been run on a phone or an emulator in CI.
