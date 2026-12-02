# Getting started

**Pandora Dee 2.30.1** · [Documentation index](README-docs.md)

There are two ways to have Pandora:

- **A home host and her windows** (new in 2.30): her home, her memory and her loop live on one computer you keep
  on, and every device you open her from talks with the same Pandora, in the same chats. Phones and other computers
  get a native window onto her, with crisp system text and no web view.
- **Her Atelier on its own:** the page in a browser, or the Android app, with everything kept inside that one
  device, as before. [It's below](#her-atelier-on-its-own).

Everything here comes from the repository's [Releases](https://github.com/AETHER-ENGINEERS/pandora-dee/releases).
Only install from a source you trust, and check a download against the release's `SHA256SUMS` if you like:
`sha256sum -c SHA256SUMS --ignore-missing` (on Windows, `Get-FileHash <file>`).

## What to download

| You want | Download | Runs on |
| --- | --- | --- |
| Her home host and her window, on Windows | `PandoraDee-Setup-2.30.1.exe` | Windows 7 SP1 and up. No administrator needed |
| Her home host and her window, on Linux or macOS | `pandora-dee-2.30.1-<linux-x64 \| linux-arm64 \| osx-arm64 \| osx-x64>.tar.gz` | Self-contained: nothing else to install for the window |
| Her window on Android | `pandora-dee-window-2.30.1.apk` | Android 5 and up |
| Her home host by hand, on any computer | `pandora-dee-host-2.30.1.tar.gz` | Anything with Node.js |
| Her Atelier on its own | `pandora-dee-2.30.1.html`, or the Atelier APK (`pandora-dee-2.30.1.apk`) | Any modern browser, Android 7 and up |

Her home host needs **Node.js 22 or later** on the computer that keeps her home ([nodejs.org](https://nodejs.org)).
Her windows don't.

## A home host and her windows

### 1. The computer that keeps her home

Pick a computer that's on when you want to talk with her. Her work is meant to happen with someone there, so she is
awake while any of her windows (or her Atelier in a browser) is open, and naps a minute after the last one closes
([nap mode](../host/README.md#nap-mode-awake-only-while-a-client-is-connected)). While she naps, her work on her own
(answering on Vector and Discord, her heartbeat, schedules and curiosity) rests. Her bridges
keep reading messages into her queue while she naps, so nothing is lost. Napping turns those switches off, and they
stay off when she wakes until you turn them back on: at **the lighthouse** in the Harbor, or **Turn back on what the
host turned off** in a window's Settings.

- **Windows:** run `PandoraDee-Setup-2.30.1.exe` and choose **her home host and her window**. Setup goes page by page:
  her name and id, her home folder, how her host runs, and her window's options. Nothing changes until the last page,
  and Setup pairs this computer's window by itself.
- **Linux or macOS:** unpack the bundle for your machine and run its Setup:

  ```sh
  tar xzf pandora-dee-2.30.1-linux-x64.tar.gz
  ./pandora-dee-2.30.1-linux-x64/setup.sh
  ```

  It asks the same questions as the Windows Setup, and installs for you alone, with no root. On macOS, her window
  isn't signed by Apple, so Gatekeeper stops it the first time: right-click it and choose **Open**, or allow it under
  System Settings → Privacy & Security.
- **By hand, anywhere:** unpack `pandora-dee-host-2.30.1.tar.gz`, then

  ```sh
  node pandora-dee-host/host/main.cjs --root "<her home folder>" --lan
  ```

  Leave out `--lan` to keep her to this computer. [The host's guide](../host/README.md#run-it) lists every option.

**If her other windows will be on phones or other computers**, let her host listen on the house's network (Setup's
"How her host runs" page, or `--lan`). Plain HTTP can be read by others on the same network, so beyond your home,
reach her over a tailnet with HTTPS (`tailscale serve`).

Her host's own page is the **Harbor**, at `http://<her host>:8741/host/harbor` (Setup puts it in the Start Menu on
Windows, the menu on Linux, and Applications on macOS). From there you see her island and everything about her: her ferries (devices), her bridges, her model, her
tide (her switches), and her logbook.

### 2. Her model

Her loop answers with a model you choose: your own Ollama, Ollama Cloud, Groq, llama.cpp, any OpenAI-compatible
endpoint, or AICord. It needs a model that can call tools.

- In the Harbor, at **the springs** (the well of her voice): where her loop runs, the providers, and each job's model
  (her turns, the heartbeat, schedules, curiosity, compaction and journal, vision). The host's settings page
  (`/host/`) has the same.
- A key is **write-only**: it's kept on the host for that provider alone and never shown back.
- **Where her loop runs:** on the host, with these models (so every window, phones included, talks with the same
  loop), or in a connected Atelier with the Atelier's own models. It takes effect when the host restarts.

### 3. Her windows on other devices

Each window pairs with her host using **the host's address and a six-digit PIN**. The host shows a new PIN at her
jetty in the Harbor (or type `pin` in the host's window). A PIN works once, for ten minutes.

- **Another Windows computer:** Setup → **her window only**. It looks for her host on the network, or takes an
  address.
- **Linux or macOS:** the bundle's `setup.sh` → her window only.
- **Android:** install `pandora-dee-window-2.30.1.apk` (allow installs from your browser or file manager when asked).
  Enter her host's address, her id if she isn't the host's first resident, and the PIN.
- **A browser:** open her host's address. It asks for the PIN, then opens her whole Atelier, kept on the host.

Every window shows her chats live as she works, her tool steps (folded), her vault and her switches, and can Stop her
between steps, ask her again, and rename or delete a chat. On Windows, Linux and macOS a window also sends files, edits
a message and asks again from there, and branches a chat (on Android, long-press a message). The device keeps its key the
way the system keeps such things (the keychain, the keyring, Windows' DPAPI, Android's keystore), and the host keeps
only a hash of it. Removing a device is one click at her jetty, or `revoke <name>` in the host's window.

#### Her app away from home

Her windows talk with her the same way at home and away. Each keeps every address of her host's (home's, and the
tailnet's), uses the first that answers, moves to the next when you leave the house, and back to home's when you return.
Settings shows which one is in use, and takes another by hand.

For away from home, put her host on your tailnet: install [Tailscale](https://tailscale.com/download) (free for a
household) on her host's computer and on your phone or laptop, then on the host's computer run once:

```
tailscale serve --bg 8741
```

Add the https address it shows at the Harbor's lighthouse (on the cliffs). Her windows learn it the next time they say
hello at home. The lighthouse also shows whether Tailscale is running there and which addresses the host listens on.
Nothing here puts her on the open internet.

### 4. Bring her things in

Already have an Atelier? Export a **full backup** from its Config ([Backups](backup-and-storage.md#export)), then
bring the file in with Setup's **Her things** page (`--backup` for `setup.sh`), or from the Harbor's **sea chest** on her island (Undo
puts things back as they were). Her notes, chats, memory, schedules and settings come across. Provider and bridge keys
come only if you ticked **Include keys** when exporting, and go into the host's write-only key files. Her own keys
(her nsec, her wallets) are never in a backup: she holds those herself.

### 5. Her messengers

Her host runs her Vector and Discord bridges itself, so she keeps reading while she naps, and everything she sends
goes through the host's checks. At the Harbor's **campfire** (in her cove), **Light Vector** and **Light Discord**;
or on `/host/` → Bridges, choose "the host runs it itself". Then restart the host.

- **Vector** needs nothing more than Node: the host installs her bridge's SDK (vector-sdk-js) the first time it starts
  it. Her key: hang her nsec up in the write-only field, or name her own key file on `/host/`, or leave both empty and
  the bridge makes her a new Vector identity on its first run (kept in her bridge's folder in the host's records).
- **Discord** needs Python 3.9 or newer and discord.py, installed once:
  `python -m pip install -r pandora-discord/requirements.txt` (from the folder the host was installed in; on Windows
  `py -3 -m pip …` works too). Hang her bot token up in the write-only field.

**Community bots** (also at the campfire): Lucky's **Vectiq**, the all-in-one community bot with its own account
(she, you and your admins can all use it; new members are welcomed with a ✅ reaction, no CAPTCHA, unless you choose
one), and **vdbridge**, which copies a Discord server into Vector or keeps the two joined. The campfire says what this
computer needs first (Python, Git, CMake, Rust, and on Windows the C++ build tools, each with its install command),
then installs them. See host/README.md.

[Vector](vector.md) and [Discord](discord.md) explain each bridge. She has her own accounts on both: her Partner,
admins and everyone else each get what their standing allows.

### More than one resident

One host can keep several residents, each with her own home, her own key and her own windows, never sharing
anything: in the Harbor, **the shipyard** makes a new island (or type `new <id> [name]` in the host's window). Each
resident can also run in her own process, or as her own service under her own account. On Android, a resident can have
an app of her own, built with `clients/android/build-apk.sh --resident <id>`, so two residents' windows sit side by
side on one phone ([the Android window's guide](../clients/android/README.md)).

## Her Atelier on its own

| Platform | Install | Important differences |
| --- | --- | --- |
| Browser | Open `pandora-dee-2.30.1.html` from a release, or use a static-hosted copy | Browser storage is tied to the origin/profile; CORS and mixed-content rules apply |
| Android | Install the Atelier APK on Android 7+ | WebView storage, native file saving, TTS, background service, optional HTTP API |
| Desktop app (optional) | From a source checkout: `cd desktop`, `npm install`, `npm run page`, `npm start` ([desktop/README.md](../desktop/README.md)) | Its own window; the vault is a real folder you pick, so other programs see the same files. Chromium-based, so text can look soft at fractional display scaling |
| Build from source | Follow the [development guide](development.md) | Node and Python required; APK also requires Java |

A stable static URL is preferable to moving HTML files between locations. Changing protocol, hostname, port, or browser
profile can make your existing browser vault appear absent because it uses different storage. To build your own APK,
see [Build the Android APK](android-apk.md).

### First session

1. Open the app and explore the seeded Welcome, Inbox, Todo List, and guide notes.
2. Open **Config → Model** and choose a provider. Supply the endpoint and key where required.
3. Connect, select a model, and save the settings. See [configuration](configuration.md) for network requirements.
4. In Chat, try: `Read my Inbox and suggest a plan. Do not change any files yet.`
5. After reviewing the suggestion, ask Pandora to create a linked note. Check the result in Notes.
6. Export a full backup from Config before importing substantial data or changing installations.

A model that supports tool calling is needed for normal agent workflows. AICord is character chat without tool calling,
so it is not a substitute for a tool-capable agent model.

### Main work areas

- **Notes:** create, search, edit, read, and link Markdown files; inspect backlinks and the graph.
- **Chat:** ask Pandora to work with the vault; review tool activity and replies.
- **Shell:** operate on the app's virtual files with BusyBox and browser-based runtimes.
- **Schedule:** configure timed prompts, commands, or flows.
- **Rituals:** build and inspect multistep automations.
- **Apps:** use offline webxdc mini apps, including Jade Link and Vault Loci.
- **Config:** models, memory/steering, tools, integrations, backup, and platform settings.

### Optional messenger connections

Use [Discord](discord.md) or [Vector](vector.md) to reach Pandora from a messenger. Each needs a separately running
bridge, its own URL/token, and a configured Partner identity. Discord's bot token stays on the bridge host; do not paste
it into Pandora's chat.

### Local data does not mean all features work offline

Notes and stored data live on this device. Model requests still require access to the selected model server. Web
search, HTTP tools, MCP, Vector, and Discord need their respective services. Some runtime/UI assets are loaded
externally. The Android build inlines core rendering dependencies, SQLite, and other embedded assets, but is not a
promise that every optional feature is network-independent.

Schedules, heartbeat checks, and Vector/Discord replies need the app running. Both messengers can be enabled together,
but Pandora processes their agent turns one at a time. Android background mode helps keep the app alive; it is not an
always-on server guarantee (a home host is). See [automation](automation.md) and [troubleshooting](troubleshooting.md).
