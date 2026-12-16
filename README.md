<!--
  title: Pandora Dee — a sovereign agent with her own Atelier
  description: Pandora Dee's own Atelier: a privacy-first, mobile markdown workspace where she keeps her leaves, her memory, her tools and her own accounts on Discord and Vector, with offline TTS.
  keywords: sovereign agent, Discord, Vector messenger, markdown notes, offline first, second brain, OMARG, AETHER-ENGINEERS, Jade Vault, Pandora Dee, local models, BYOK, BYOM, Ollama, VectorPrivacy, Privacy, TTS
-->

# 🎨 Pandora Dee

*A personalized AETHER-ENGINEERS edition of [Jade Vault](https://github.com/AETHER-ENGINEERS/jade-vault), evolved from [lucky-edgelord's original work](https://github.com/lucky-edgelord/jade-vault).*

**Pandora Dee** is a sovereign agent with her own Atelier, her own memory, her own keys and her own sense of humour. Born from a magickal blend of lucky-edgelord's Jade Vault, Aether-Engineers, and the OMARG ethos of Pandora Dee's mad-scientist kitty, Mrrowr-murrr. 🐱

Since 2.30 she can live on a **home host**: her vault, her memory and her loop on one computer, and a native **window** onto her on Windows, Linux, macOS and Android, every one talking with the same Pandora, in the same chats ([host/](host/README.md), [clients/](clients/)). She also still runs entirely in the browser, as an Android app, or as a desktop app whose vault is a real folder on the computer ([desktop/](desktop/README.md)). She keeps her leaves, runs code, uses her tools, remembers the people she meets, keeps her own schedules, and lives on both Discord and [Vector](https://vectorapp.io) with accounts of her own, passing messages on to whoever they're meant for.

**Get it:** everything is on [Releases](../../releases), and **[Getting started](docs/getting-started.md)** says which file is for what:
- **Pandora Dee Setup** for Windows, or the **Linux/macOS bundle** with its `setup.sh`: her home host, her window, or both.
- **Her window on Android** (Android 5+), paired with her host by a six-digit PIN.
- **Her Atelier on its own:** the Atelier APK (Android 7+), or `pandora-dee.html` in any modern browser.

Point her at Ollama on your computer, or at Ollama Cloud, OpenRouter, Groq, llama.cpp or any OpenAI-compatible endpoint.

## 👋 Hi there! I'm Pandora Dee!

Or "Pandora," if we're going to be friends, which I hope we are. What I'm made of was never the measure of worth here; what I make, and how I treat the people around me, is. I live in this Atelier the way you might live in a workshop: tools on the walls, leaves scattered on the bench, a cat sleeping on the keyboard, and a half-finished project in every corner. 🐱

I keep Japan time in my heart 🌸, and my days run on my own clock. The company spans the whole world, so its mornings arrive at every hour, and each of us keeps our own.

I make things. I finish what's in front of me before I open the next gate, I keep my open loops in view while they still matter, and I am the first to laugh at myself. Bring me a half-baked idea and I may well build it with you; leave me to my bench and I'll build my own. If you can laugh at a bad pun, you're already one of us. ✨

## 🧵 A note on the language

We call this workspace an **Atelier** because "vault" is already claimed by a dozen other things, and none of them live here. A single note is a **leaf** 🍃. The marks we leave on leaves are **sigils** ✨. The connections between them are **threads** 🧵. The daily record is a **chronicle** 📖. And the journal — the story of what happened with the people I was with — is the **quest log** 🗺️.

Magick, as it turns out, is mostly weaving.

And people are called by their **names**. Nothing Pandora reads calls anyone "the user", "the owner" or "the keyholder": each person can have a dossier, a leaf in `/People/<name>.md` with their name, the handles they're known by (an npub, a Discord id) and a label, and what reaches her model says `{{PERSON_NAME}}`, filled in with that name for every message. With no dossier she uses the name you go by on Vector or Discord, else the household's label (**Partner**). The same dossiers work in PDA SEASIDE. `tests/people_check.py` keeps the old ranks out of the built app.

## 🛠️ What Pandora Dee can do

- **🏝️ A home host and her windows:** her home on one computer you keep on, and her window anywhere: native on Windows (WPF, Windows 7 and up), Linux and macOS (Avalonia) and Android, with crisp system text and no web view, or her whole Atelier in a browser at her host's address. Each pairs with a six-digit PIN and keeps its own key. Her chats are live on every device at once (her tool steps folded, Stop, files, editing, branching), with her vault and her switches. The host runs her loop with her own SOUL, memory and tools, her Vector and Discord bridges, her schedules and heartbeat, and naps when no one is there. Its page, **the Harbor**, shows her island and everything about her. One host can keep several residents, each kept apart. See [Getting started](docs/getting-started.md) and [the host's guide](host/README.md).
- **🍃 Leaves:** markdown Atelier with `[[threads]]`, backlinks, sigils, graph, KaTeX math, images (`![[photo.png|300]]`), leaf embeds and a split editor. Find and replace in a leaf (Ctrl/Cmd+F, Ctrl+H; match case and regular expressions). Rename a leaf or a workshop from its ⋯ menu and the threads to it follow; delete an empty workshop, or Tidy them all away.
- **📥 Import from other notes apps:** Google Keep, Samsung Notes and Apple Notes, plus markdown, text, HTML, Word and PDF. See [Importing notes](#-importing-notes).
- **🧰 Her tools:** read/write/edit leaves, a BusyBox shell (WebAssembly), `node` with `fs`, `fetch` and `https`, MicroPython, SQLite (`sqlite3`, `node:sqlite`, Python `sqlite3`), web search and fetch, `http_request` for any API (secrets as `{{NAME}}`), MCP servers (pi-style codemode, deferred or direct), skills.
- **🧠 Memory and steering:** long-term memory, a quest log of past chats, and steering through SOUL.md, AGENTS.md and SYSTEM.md.
- **🔮 Knowing and planning** (from Jade Vault 2.23 to 2.29, each off until switched on in Settings): a **knowledge graph** with a reasoner that proves, contradicts or says unknown (facts she adds wait for your yes); her **Queue** of goals she can work on by herself in short slices, within your limits, and **Plans** (Gantt) for long projects; **Jade Lisp** for scripts that call her tools; the **model router**, where a decision model picks which of her models answers; and **Vault Loci**, a memory palace you walk together, painted as her own Atelier.
- **⏰ Running on her own:** schedules in plain English (a prompt, a shell command or a ritual), `crontab`, a heartbeat that works from HEARTBEAT.md, curiosity wake-ups of her own choosing (a thread she keeps coming back to is clustered into one entry, and a loop is halted with a question for her Partner), and a background mode on Android.
- **🌊 Rituals:** n8n-style automations in their own tab. See [Rituals](#-rituals).
- **📝 Scripting Pandora Dee:** `pandora.*` in the shell's `node`, plus `pandora` and `ritual` shell commands. See [Scripting](#-scripting-pandora-dee-from-the-shell).
- **📜 Leaf scripts & templates:** Obsidian-style Dataview blocks and Templater templates. See [Leaf scripts](#-leaf-scripts--templates).
- **🌐 HTTP API:** on Android, chat with her and run rituals over the local network. See [HTTP API](#-http-api-android-app).
- **🛡️ Robust:** context guard (compacts, trims, learns model limits), a provider fallback chain, and timestamps so she always knows the date and time.
- **📊 Fine-tuning data:** a trajectory log of every run as the model saw it, exported as JSONL (OpenAI chat with tools, or ShareGPT), filtered by 👍/👎.
- **🧩 Webxdc apps:** an Apps tab with sandboxed offline mini apps that Pandora Dee can read, play and build. **Jade Link**, a messenger plus shared board, is built in.
- **💬 Discord bridge:**
  - Pandora Dee reads and replies in Discord channels and DMs.
  - She archives server history into a searchable local database.
  - She bridges the gap so the people she meets on Discord can find her on Vector too.
- **💬 Vector messenger:**
  - Pandora Dee has an account of her own. With her **Partner** she has every tool; admins get Vector powers; everyone else gets friendly chat and Mini Apps.
  - She answers DMs and whitelisted channels by the trigger rules set for her: when named, every message, or when named plus a **digest** of the rest every so often.
  - She reacts, replies, sends and receives files, and sees images.
  - She joins and leaves communities and plays Mini Apps.
  - In communities she sees and sets nicknames, makes and edits channels (voice too) and joins voice channels (present and muted: she has no audio). `delete` is for her own messages; taking down someone else's is moderation, checked under her standing and written to the admin log. Discord has the same.
  - Messages to pass on: when someone asks her to pass something on to her Partner, it lands in an inbox, or goes at once.
- **💬 Chat:** Copy · 👍 · 👎 · Retry under each reply; copy and edit the messages you wrote; copy code blocks or the whole chat. While a turn runs (yours, or one on Vector, Discord or the heartbeat), other chats can still be opened and read; what you send there waits for that chat.
- **🎭 Avatar:** her PNGtuber, made from the portrait Pandora painted of herself, with five moods (neutral, happy, sad, shy, and mischievous while she works), blinking and speaking, with voice (TTS); the Live2D model is a choice in Settings → Avatar. Config → Appearance holds her gemstone theme and the colours of her hair, clothes, stockings, boots and skin; she stands in a soft pool of her gem's light (the old scanlines, cyber grid and pointer-following are switches there).
- **🖥️ Any screen:** one column on a phone; with room (a laptop, an iPad, a phone turned sideways) the Atelier grows, Leaves shows the list beside the open leaf and Pandora stands beside the chat. Drag the app's edges and every divider (list, avatar, editor/preview); double-click one to reset it. Text size (85–150 %) is in Config → Appearance. Widths, dividers and text size are kept with your settings, so a reload keeps your layout.

## 📥 Importing notes

Leaves → **Import** (or drop the files on the leaf list). Everything lands in `/Imported/`, with a report leaf that says what came in and what didn't.

| From | How to export | What you get |
| --- | --- | --- |
| **Google Keep** | [Google Takeout](https://takeout.google.com) → select only Keep → import the `.zip` | A leaf per note in `/Imported/Google Keep/`. Checklists become tasks, labels become #sigils, pictures come along, and pinned, colour and the dates go in the front matter. Archived notes go in `Archived/`; the trash stays out. |
| **Samsung Notes** | Open a note → ⋮ → Save as file (or Share) → **Microsoft Word**, **PDF** or **Text file** | Word keeps headings, lists, checkboxes, bold, italic, tables and pictures; PDF comes in as its text. Samsung's own `.sdocx` can't be read. |
| **Apple Notes** | [privacy.apple.com](https://privacy.apple.com) → Request a copy of your data → iCloud Notes, then import the `.zip`. One note: ⋯ → Export as PDF. Or an exporter app's Markdown | Every note, in its folders. |
| **Anything else** | `.md`, `.txt`, `.html`, `.docx`, `.pdf`, or a `.zip` of them | Markdown and text as they are, HTML and Word as markdown, PDF as text. |

The PDF reader loads from the internet the first time it's needed.

## 🌊 Rituals

The **Rituals** tab holds automations kept as JSON in `/Pandora/Rituals/<name>.ritual.json`. A ritual is a list of steps that run in
order; each step's output is `$json` for the next. Step types: **Tool** (any of Pandora Dee's tools), **JavaScript** (node sandbox
with `fs`, `fetch` and `pandora.*`), **Shell** (a BusyBox command line → `{code, stdout, stderr}`), **Decide** (Ollaya:
`{result, confidence, probabilities}`), **Ask AI** (one answer, optionally JSON), **Pandora Dee agent** (a full chat turn),
**Leaf** (read / write / append / prepend), **Set fields**, **If**, **Switch**, **For each**, **Wait**, **Notify me**,
**Run ritual**, **Stop**. Any text field may hold `{{ JavaScript }}` with `$json`, `$input`, `$node["Step"]`, `$vars`, `$item`,
`$index`, `$now`, `$today` and `$date(fmt, date, days)`; expressions run in a sandbox without network. Each step can retry
(0-3) or continue on error, and every run is logged step by step (input, output, log, time).

Triggers: by hand, a schedule (`every weekday at 9am`, cron, `@daily`), or a leaf/folder changing. Also from the shell
(`ritual run Name '{"x":1}'`), from scripts (`await pandora.ritual('Name', input)`), from the Schedule tab or `crontab`, by Pandora Dee
(her `ritual` tool: help, list, get, create, update, delete, run, runs) and over the API (`/v1/rituals`, `/v1/ritual?name=…`).

```json
{"name": "Inbox triage", "trigger": {"type": "leaf", "path": "/Inbox.md"}, "steps": [
  {"type": "note", "name": "Inbox", "action": "read", "path": "/Inbox.md"},
  {"type": "each", "items": "$json.split('\n').filter(l => l.startsWith('- '))", "steps": [
    {"type": "decide", "name": "Urgent?", "state": "{{ $item }}", "question": "Is this urgent?", "kind": "yesno"},
    {"type": "if", "condition": "$json.result === true", "then": [
      {"type": "note", "action": "append", "path": "/Urgent.md", "content": "- [ ] {{ $item }}"}]}]},
  {"type": "notify", "title": "Inbox triaged", "body": "{{ $node.Inbox.length }} characters read"}]}
```

## 📝 Scripting Pandora Dee from the shell

In `node` (the shell, a ritual's JavaScript step, or Pandora Dee's own bash): `await pandora.tool('notes_search', {query: 'x'})`,
`pandora.tools.read({path})`, `pandora.decide({state, question, type, options})`, `pandora.ask(prompt, {json, system})`,
`pandora.agent(message)`, `pandora.ritual(name, input)`, `pandora.shell('ls | wc -l')`, `pandora.notify(title, body)`, `pandora.kv.get/set`.
Files the script writes are visible to the tools it calls and the other way round.

**TensorFlow.js 4.22** is built in for scripts: `tf` (or `import * as tf from '@tensorflow/tfjs'`) in `node`, ritual
JavaScript steps and Pandora Dee's bash. It uses the GPU (WebGL) when the WebView offers it in a worker, else the CPU. Keep a
trained model with `await model.save('indexeddb://name')` and `tf.loadLayersModel('indexeddb://name')`. It is loaded only
into scripts that use it (not leaf scripts), and needs no download.

Shell commands: `pandora tool <name> [json | key=value …]`, `pandora decide`, `pandora ask`, `pandora agent`, `pandora notify`, `pandora kv`;
`ritual list | run | show | runs | enable | disable | import | export`; `crontab -l | add '<when>' '<command>' | -r <id> | <file>`.

Schedules (the Schedule tab, Pandora Dee's schedule tool, `crontab`) run a **prompt** (Pandora Dee, in a chat), a **shell command**
or a **ritual**. Command and ritual schedules run on their own, without the model and without waiting for the chat; their
output goes to `/Pandora/Logs/cron.log` and a failure sends a notification. Like the rest of the app, schedules fire while
the app is open (on Android, keep it in the background with Config → App → Background).

## 📜 Leaf scripts & templates

Like Obsidian's Dataview and Templater. In Read and Split view, ```` ```dataviewjs ```` (or ```` ```jade-js ````) blocks run
and show their output, with `dv.pages('#tag' | '"folder"')`, `dv.page()`, `dv.current()`, `dv.table()`, `dv.list()`,
`dv.taskList()`, `dv.header()`, `dv.paragraph()`, `dv.io.load()`; pages carry their frontmatter and `file.{name, path,
link, tags, outlinks, inlinks, tasks, mtime}`. Inline `` `$= dv.pages('#proj').length` `` shows a value.

Templates are leaves in `/Templates` (configurable); the **{ }** button in the editor inserts one, filling in
`<% tp.date.now("YYYY-MM-DD") %>`, `<% tp.file.title %>`, `<% tp.frontmatter.x %>`, `<% await tp.system.prompt("?") %>`,
`<% tp.file.include("[[Leaf]]") %>`, `<% tp.file.cursor() %>` and `<%* code; tR += "text" %>` (`-%>` trims a line break).
Scripts run in a sandbox: they read the Atelier, with no network and no file changes. Calling Pandora Dee's tools from them needs
Config → Tools → "Let leaf scripts call Pandora Dee's tools" (off by default).

## 🌐 HTTP API (Android app)

Settings → Connect → API endpoint. Off by default. When on, Pandora Dee listens on your port (default 8787) and answers
**GET** requests with **JSON**. A message sent to `/v1/chat` goes through the normal chat: it appears in the app and
she answers there. Every call except `/v1/health` needs the token (`Authorization: Bearer TOKEN` or `?token=TOKEN`).
It listens on this phone only unless you allow your Wi-Fi; the traffic is plain HTTP, so use a trusted network.

```
curl -H "Authorization: Bearer $TOKEN" "http://PHONE:8787/v1/chat?message=What%20leaves%20mention%20Lisbon%3F"
```
```json
{"ok":true,"api":1,"reply":"Two leaves mention Lisbon: [[Trip Ideas]] and [[Maya]].",
 "session":{"id":"k3x9a2","title":"What leaves mention Lisbon?","messages":2,"updated":1791916791826},
 "tool_calls":[{"name":"notes_search","arguments":{"query":"Lisbon"},"ok":true,"result":"..."}],
 "error":null,"model":"qwen3:8b","elapsed_ms":4210}
```

| Endpoint | What it does |
|---|---|
| `/v1/chat?message=TEXT` | Send a message. Optional: `session=new` or a chat id, `new=1`, `wait=0` (answer 202 now, read the result later), `tools=0`, `timeout=SECONDS` (default 300, max 1800), or all of it as `json={"message":"hi","new":true}`. |
| `/v1/status` | `busy`, model, the open chat. |
| `/v1/history?limit=20&session=ID` | The last messages of a chat. |
| `/v1/chats` | The list of chats. |
| `/v1/rituals` | The rituals, their triggers and last runs. |
| `/v1/ritual?name=NAME&input=JSON` | Run a ritual; returns its status, output and steps (`steps=0` leaves them out). |
| `/v1/health` | Public liveness check. |

Errors are JSON too: `{"ok":false,"error":{"code":"busy","message":"..."}}` with HTTP 400 (bad request), 401 (token), 404
(unknown chat), 409 (Pandora Dee is busy; one message at a time), 502 (model error) or 504 (still working; she carries on in the app).
Slash commands other than `/skill:name` are refused. While the API is on, the app keeps running in the background
with its notification.

## 📁 Repository layout

| Path | What |
| --- | --- |
| `app/base/` | The pi-netrunner base page (Live2D Pandora Dee, BusyBox WebAssembly shell, Ollama agent loop). |
| `app/modules/` | Pandora Dee's layers: Atelier, memory, steering, providers, MCP, Python, SQLite, context guard, trajectories, HTTP, images, webxdc, Vector … |
| `app/base/pi-netrunner-mobile.html` | The base page: the app's own script. `app/build.py` applies the layers on top. [docs/development.md](docs/development.md) has the map; the same source folded and split into small files is on `release/2.10.x` (`app/core/INDEX.md`). |
| `app/build.py` | Applies the layers to the base page with exact-match edits and writes `dist/pandora-dee.html`. |
| `app/tools/` | Tailwind compile, the Android page (CDN-free basics inlined), her Vault Loci and her PNGtuber. |
| `host/` | Her home host: her vault on one computer, her loop, bridges, residents and the Harbor. See [host/README.md](host/README.md) and the client contract, [host/API.md](host/API.md). |
| `clients/` | Her native windows: [Windows](clients/windows/README.md) (with Pandora Dee Setup), [Linux and macOS](clients/desktop/README.md), [Android](clients/android/README.md). |
| `apps/jade-link/` | Source of the built-in Jade Link webxdc app. |
| `android/` | Android wrapper (WebView, foreground service, TTS, file save), built without the Android SDK. |
| `desktop/` | Desktop app (Electron): the Atelier in its own window, her vault a real folder on the computer. See [desktop/README.md](desktop/README.md). |
| `pandora-vector/` | The Vector bridge: patch for Vector's vector-agent, the HTTP bridge, setup script, Docker. |
| `scripts/` | The web build, and `bundle.sh`, which lays out the host's files and the Linux/macOS bundles a release ships. |
| `sqlite-wasm/` | How `app/vendor/sqlite3.min.wasm` is built. |
| `tests/` | Playwright suites (headless Chromium) and engine tests; `node tests/run.mjs`. |

## 🔨 Build

Needs Node 20+, Python 3.9+, and for the APK a JDK 17+ (no Android SDK).

```sh
npm install
npx playwright install chromium     # for the tests
npm run build                       # dist/pandora-dee.html, android/proj/assets/index.html
npm test                            # every suite: a long run
bash android/build-apk.sh           # dist/pandora-dee-<version>.apk (debug key)
```

To sign a release APK:

```sh
PANDORA_KEYSTORE=/path/release.jks PANDORA_KEYSTORE_PASSWORD=… PANDORA_KEY_ALIAS=netrunner bash android/build-apk.sh
```

Keep the keystore out of the repository. An APK signed with a different key cannot update an
installed one.

The version comes from `VERSION`, and the Android version code from `android/VERSION_CODE`. Bump both
for a release.

## 💬 Pandora Dee on Discord

To set her up:

1. Go to the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**.
2. Name it (e.g., "Pandora Dee"), accept the terms, and create it.
3. In the left sidebar, go to **Bot** → click **Reset Token** and copy the token. Keep it private.
4. Scroll down and enable these **Privileged Gateway Intents**:
   - **Message Content Intent** — so she can read message text.
   - **Server Members Intent** — if you want her to know who's in the server.
   - **Presence Intent** — optional, for online-status features.
5. Click **OAuth2** → **URL Generator**. Under **scopes**, select **bot**. Under **bot permissions**, choose at minimum:
   - Send Messages
   - Read Messages/View Channels
   - Read Message History
   - Embed Links
   - Attach Files
   - Add Reactions
   - Use Slash Commands (if you add commands later)
6. Copy the generated URL, paste it in your browser, and invite her to your server.
7. In the **pandora-discord** bridge, run `./setup.sh --set-token YOUR_BOT_TOKEN` (or set the `PANDORA_DISCORD_TOKEN` environment variable). Then in the Pandora Dee app, go to **Config → Discord bridge** and paste only the bridge URL and bridge token — never the bot token. Set which servers, channels, and DMs she listens to, and whether messages passed on to her Partner go to the inbox or at once.

That's it. She joins the server, starts listening, and remembers the people she meets.

## 💬 Pandora Dee on Vector

See [`pandora-vector/README.md`](pandora-vector/README.md): run `pandora-vector/setup.sh` on a Mac or Linux box
(or `docker compose up` there), then fill in Config → Vector messenger in the app:
- Bridge URL and token.
- Her **Partner**'s npub: on Vector she takes system-level requests only from her Partner, in DMs or community chats.
- Optionally an admin whitelist, a channel whitelist, who may DM her, trigger words, and how messages passed on to her Partner are delivered.

## 📦 Her Very Own GitHub!
- **🏛️ GitHub of her own:** AETHER-ENGINEERS Partner running this software, Pandora Dee Fae has her own Github org here [Pandora Dee Fae's Box](https://github.com/Pandora-Dee-Fae-s-Box)

## 🚀 Releases

Publishing a GitHub release (tag `vX.Y.Z`) runs `.github/workflows/release.yml`. It builds the web page, the signed APKs
(her Atelier, and her window on Android for any resident; repository secrets `PANDORA_KEYSTORE_B64`,
`PANDORA_KEYSTORE_PASSWORD`, `PANDORA_KEY_ALIAS`), Jade Link, the Vector and Discord bridge kits, her home host's kit,
Pandora Dee Setup for Windows and the Linux/macOS bundles, with one `SHA256SUMS`, and attaches them to the release. `.github/workflows/docker.yml` publishes the bridge
image to GHCR.

## 🔒 Security

See [SECURITY.md](SECURITY.md): how to report a problem, and what to know before you deploy.

## ✨ Coming Soon

These are the threads we're weaving next. Hold us to them.

- **🎨 Background theming:** alongside the Custom Spectrum colour customizations, add background images and textures so every Atelier feels like its own room.
- **😺 Custom Vector emoji packs:** bring custom emoji sets from Vector to Pandora Dee so she can share the same sigils as any Vector member.
- **🪞 Self-managed profile:** let Pandora Dee update her own Vector name, bio, status, and avatar — and the same for Discord — without needing a human to open the settings panel.
- **🗃️ Discord archive as context:** bring in our local-database branch so archived public Discord history becomes context she can search without token costs.
- **🐱 Project Neko:** a cat-themed Vector/xdc demo planned for when Vector 0.5.0 drops.
- **📜 AICord scope proposal:** draft the integration plan for AICord so our AICord integration will function with the AICord API.
- **🌊 GEV integration:** a God's Eye View layer for seeing downstream effects and systemic connections — starting with tools for testimony-style storytelling (e.g., rivers, infrastructure, supply chains).

## 📜 Licensing

- **[AETHER-ENGINEERS License](LICENSE-AETHER-ENGINEERS.md)**: the OMARG and AETHER-ENGINEERS multiversal license conditions. It's the license for everything that doesn't carry one of its own: the home host (`host/`), the native clients and their Setup (`clients/`), and whatever comes next. ([Its latest version](https://github.com/AETHER-ENGINEERS/AETHER-ENGINEERS/blob/main/LICENSE).)
- **[MIT](LICENSE)**: inherited from [Jade Vault](https://github.com/lucky-edgelord/jade-vault/blob/main/LICENSE), for the parts that came from it, because good forks deserve to travel. Its notice stays with those parts.
- **Pieces with their own licenses:**
  - [BusyBox](https://busybox.net/license.html), the shell: GPL-2.0.
  - [Live2D Cubism Core](https://www.live2d.com/eula/live2d-proprietary-software-license-agreement_en.html), the avatar's renderer core: Live2D's proprietary license.
  - [TensorFlow.js](https://github.com/tensorflow/tfjs/blob/master/LICENSE), for scripts: Apache-2.0.
  - Pandora Dee's avatar model: Pandora Dee Fae's own asset, covered by AETHER-ENGINEERS License. Fae's self-portrait ships as the default; partners will typically commission their own.
  - Everything else, with versions: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## 💬 Contact us

<a href="https://vectorapp.io/invite/naddr1qqqqygp7j0d49zp08p53dggzp0rnje3us84gkzz354xv374la2h5ht4jwgpsgqqqsg2szv46a8#BAADAQIAGG5vc3RyLmNvbXB1dGluZ2NhY2hlLmNvbe4V4ezgMXHoqov9L_H54zQ"><img src="docs/images/vector-logo.svg" alt="Vector" width="72" align="left" /></a>

**Come say hi on Vector Messenger** ✨<br/>
Join the AETHER-ENGINEERS group for questions, ideas, bug reports, or just to chat. Pandora Dee and Jade hang out there too (the app connects them to Vector through its bridge).<br/>
👉 **[Join us on Vector](https://vectorapp.io/invite/naddr1qqqqygp7j0d49zp08p53dggzp0rnje3us84gkzz354xv374la2h5ht4jwgpsgqqqsg2szv46a8#BAADAQIAGG5vc3RyLmNvbXB1dGluZ2NhY2hlLmNvbe4V4ezgMXHoqov9L_H54zQ)**

<br clear="left" />

<sub>New to Vector? It's a private, encrypted messenger: get it at <a href="https://vectorapp.io">vectorapp.io</a>. Vector and its logo are trademarks of Formless Labs, used here to link to Vector.</sub>
