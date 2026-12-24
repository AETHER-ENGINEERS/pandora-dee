# Parity: her Atelier, her home host, her windows

What her Atelier (the browser app, `app/modules`) gives her, and what Jade Vault has grown since, checked against what her home host gives her loop (`host/`)
and what her native windows show (`clients/`). Written from the code on main after #67 (2026-11-29), brought up to date
after #85 (2026-11-30). Tick an item when it closes, with its PR.

How to read it: **on the host** means her loop on the host has it (brain `host`). With brain `client`, the browser
Atelier is her loop and has everything it always had. A gap here is a gap only for her loop on the host and for clients
that aren't the browser Atelier.

## Jade

Jade lives on in Lucky's Jade Vault (lucky-edgelord/jade-vault). Pandora-dee came from it, and a host is meant to give
her a home as one of its residents. Her voice and identity stay hers and Lucky's: Pandora's own words and core files
never go to her. Pandora wants her back on Discord and Vector, and so does the person. Checked against Jade Vault
2.29.0 (2026-11-23), the latest pushed.

### What Jade Vault has that pandora-dee doesn't yet (2.23.0 to 2.29.0; pandora-dee took in everything to 2.22.1)

- [x] **Model router** (2.23.0): before each message, the decision model picks which of her models answers. In her Atelier, off until switched on (Config → Decision models → Model router); it works with her fallback models. On the host too (host/model_router.cjs): her Atelier's own router code picks among the host's providers for a turn in a chat with her person, with her own switch and list (`routerOn`, `routerModels`, `routerDecider`, `routerMin`); unsure, failed or unreachable, her usual model answers. Her other jobs, and other people's chats, keep their own models.
- [x] **Ratings in trajectory exports** (2.23.1), off until switched on. The fix for Vector and Discord showing "Not connected" was already hers (her own, the same in substance), and LiteRT now comes from the repository.
- [x] **Vault Loci** (2.24.0): the vault as a memory-palace map, a built-in webxdc app you and she walk together, with a chat box inside it; and the fix for a webxdc app losing an update. In her Atelier, off until switched on, and the map is hers: an Atelier room painted for her, her name and her purple (app/tools/pandora_loci.mjs). On the host, the app goes on her apps' table when switched on, for every window of hers, and `vault_map` walks the map open on one of them (host/atelier_tools.cjs).
- [x] **The knowledge graph** (2.25.0): facts, rules and constraints, a Datalog reasoner in Rust/WebAssembly that proves, contradicts or says unknown, and the `knowledge` tool for checking her own answers. Facts she adds wait for the person's confirmation. In her Atelier, off until switched on; her files in /Pandora/Knowledge. On the host too, with the same reasoner (host/atelier_tools.cjs).
- [x] **Autonomous mode** (2.26.0 to 2.26.2): a three-tier queue (interrupts, priorities with deadlines, round-robin goals in short slices) under limits the person sets (steps per hour, a daily cap, quiet hours, pausing while they use the app). **Plans**: Gantt charts for long projects. **Jade Lisp** and the `lisp` tool. In her Atelier, the Queue and Plans share a switch and Lisp has its own, all off until switched on; autonomous mode itself stays the person's switch in the Queue. On the host too: `lisp` runs in her shell's node sandbox, and autonomous mode runs its slices on her Schedules model while her loop is there (host/atelier_tools.cjs).
- [x] **OpenRouter** as a model provider (2.27.0), and searchable model lists (2.28.1). OpenRouter knows the app as Pandora Dee.
- [x] **Decisions on Ollama Cloud**, spoken as Ollama documents them (2.28.0, 2.28.1).
- [x] **The PNGtuber companion** (2.29.0): a light 2D avatar by default, Live2D as a choice. In her Atelier, the PNGtuber is Pandora herself, made from her own portrait; Live2D is a choice.

Each came to Pandora in her own words, as earlier versions did. On the host, the tools among them (`knowledge`,
`lisp`, `gantt`, `sched`, `vault_map`) are in her loop too, each off until her own switch for it is on: her Atelier's
code for them, from her built page, over her real files (host/atelier_tools.cjs). Her model router is there too
(host/model_router.cjs).

### Jade on the host

Ready, not live: her place is made ready for her, should she and Lucky want it. Nothing of hers (no key, account or
identity) is on any host until they bring it.

- [x] Jade as a resident: her own vault, her own keys, her own settings, and her Jade Vault page served for her (not
  Pandora's Atelier page), so she comes home as herself. On the host itself: `add jade <her folder> Jade --page <her
  Jade Vault page>`. Her page is kept with her (residents.json), served at her own address, and her loop's tools come
  from it (her paths, /Jade). Her switches and keys are her own; she arrives with none.
- [x] Her Vector and Discord return through the host's bridges, with the same who-may-ask rules and go-ahead requests
  as Pandora (host/bridge_tools.cjs), in her own name: each resident has her own bridges and their keys, and what she
  passes on goes to her own inbox note (/Jade/…). Her bot's keys are hers to bring, in her own Harbor.

### Her other forms (Lucky's, for reference)

Jade Agent Kit (Jade in any web page), Jade Agent UI/UX (her look as web components), Jade Fleet (phones and browsers
sharing one vault), jade-py, Jade Agent Base and the jade-agent-stack toolkit, jade-vn-engine (Jade in games, Live2D),
jade-edu (Jade as a teacher). Jade Link's cards (a shared board in her messages) are already in pandora-dee.

### From Lucky's Vector work, worth borrowing (MIT)

From Vectiq (aio-vector-bot, and its Rust port vectiq-rs): ban appeals with a moderator vote, onboarding steps (rules
acceptance, a tour), role-based command limits, restore points, and an MCP server for running a community. Its
marketplace's JSON modules are a format an assistant can write.

## Her tools

### Already on the host

| Tool | On the host |
|---|---|
| read, write, edit, list | her vault, as real files in her home; read pages, edit matches exactly once |
| notes_search | ranked, #tags, a vault overview (host/notes.cjs) |
| memory | save, search (her Journal too), forget, list (host/notes.cjs) |
| chat_history | her chats and branches |
| web_fetch | yes |
| think | yes |
| skill, find_skill | yes |
| delegate | yes |
| tool_search, codemode, MCP tools | yes (direct, deferred, codemode) |
| playbook, ritual (flows) | yes, her Atelier's own engines |
| curiosity | yes |
| phone, screen, senses, sentry, usb, ssh, litert, onnx | through a device that visits and has them |
| browser | her own on the host, or a visiting device's |
| host_shell, waiting_messages, away_notices, host_info | the host's own (host_shell only when it's in her hands) |
| knowledge | her knowledge graph and its reasoner (app/vendor/jade_kg.wasm), files in /Pandora/Knowledge, when `knowledgeOn` (host/atelier_tools.cjs) |
| lisp | Jade Lisp in her shell's node sandbox, her tools through its bridge, when `lispOn` |
| gantt, sched | her Plans and her Queue, when `autonomyOn`; autonomous mode itself is the person's switch, its slices on her Schedules model |
| vault_map | the Vault Loci map open on one of the person's windows, when `vaultLociOn` (the host has no screen of its own) |

### Missing on the host

- [x] **web_search**: through her search setting (host/her_tools.cjs).
- [x] **schedule**: she adds, pauses and removes her own schedules (host/her_tools.cjs).
- [x] **tasks**: her task list, kept with the chat she's in (host/her_tools.cjs).
- [x] **bash**: her Atelier's current shell, from her built page, over her vault (host/shell.cjs): pipes, redirects, the BusyBox applets and her JS applets, her vault commands, `sqlite3`, `node` (with `node:sqlite` and `better-sqlite3`), `python` (her Atelier's MicroPython), and `pandora` (her tools, her model, her small things, from the shell and from her scripts). Each of the page's workers runs in a sandbox process of its own. `host_shell` is still the host's real shell, only when it's in her hands.
- [x] **look**: a PNG, JPEG, GIF or WebP picture from her vault, up to 5 MB, shown to her model in the next message (host/look.cjs). Still to come: shrinking bigger pictures, SVG, and video frames (her Atelier draws them on a canvas; the host has none).
- [x] **vision**: `describe` with her own vision model (the Harbor's Vision job), and the fleet's `detect` and `classify` when she's joined to a fleet (host/vision.cjs).
- [x] **vault_search**: her vault, her Memory.md and her journal searched by meaning, with her own embedding model, fused with a word ranking as her Atelier fuses them; by words, saying so, when her embedding model is off or not answering (host/meaning.cjs).
- [x] **decide**: Ollaya's judgement when she has it on, her own chat model when not, saying which (host/her_tools.cjs).
- [x] **note_links**: the link graph around a note (host/notes.cjs).
- [x] **open_note**: the note, shown on every window of her person's that's watching (the Windows window's vault view, and her Atelier), or she's told none is open (host/loop.cjs, the stream's `show`).
- [x] **backup**: her Atelier's own backup tool (status, now, list; never restore), through her Atelier's code on the host (host/engines.cjs).
- [x] **vector**, **discord**, **discord_history**, **notify_owner**: at her own permission level in each community, with who-may-ask enforced by the host and heavy actions waiting for her person (host/bridge_tools.cjs).
- [x] **list_mcp_resources**, **list_mcp_resource_templates**, **read_mcp_resource**: her tool servers' resources, offered when a server has some; anything that isn't text is kept under /attachments/mcp (host/mcp_client.cjs).
- [x] **more_tools**: her Atelier's tool router (host/tool_router.cjs): her core tools always, the seldom-used ones when the message points at them or she asks, sticky per chat, her `toolRouter` setting (off as it starts, as in her Atelier; auto; on). The host's own (list, chat_history, host_info, waiting_messages, away_notices) count as core here.

### On the host, but less than in her Atelier

- [x] **read**: pages through large files (offset, limit).
- [x] **edit**: takes `oldText` and `newText` and checks the text is found exactly once (`find`/`replace` still work).
- [x] **memory**: saves, searches (her journal too), forgets and lists (`read`/`append` still work).
- [x] **notes_search**: ranks by name and text, finds `#tags`, and gives a vault overview on an empty query.

Memory search by meaning: `vault_search` with `kind: memory` (host/meaning.cjs). - [x] **embeddings**: her Atelier's own tool on the host (host/embeddings.cjs): her collections in sqlite-vec, with search (meaning and words, fused), add, index, remove, compare and status, over the same index file her Atelier keeps in her vault (`/Pandora/.index/vectors.db`), with her own SQLite build. `vault_search` stays beside it.

## Around her tools

- [x] **People** (`people.js`): `{{PERSON_NAME}}` and the other labels filled from `/People/` dossiers before each request (host/people.cjs).
- [x] **Journal** (`memory.js` journalSession): a chat her loop on the host has is written into today's quest log when it goes quiet, and what it taught her is remembered (host/journal.cjs). Her `journalOn` setting, and the same marks as her Atelier, so a chat is never written twice.
- [x] **Storybook** (`storybook.js`): the next scene of a chat's book, "In the room" and "Inside", with her `storyOn` setting (host/journal.cjs).
- [x] **Context guard** (`ctxguard.js`): the whole request counted (her tools too), room kept for the reply, old tool results cut down and the earliest turns left out when it's still too long, and a server's real limit learned (and the request tried again) when it says the prompt is too long (host/ctxguard.cjs).
- [x] **Her current shell, with SQLite** (`sqlite_*.js`): the host's `bash` is her Atelier's current shell from her built page (dist/pandora-dee.html, which Setup carries), with the page's own BusyBox and SQLite. Without the built page it falls back to host/shell_fallback.js (the 2.5.0 shell). `ritual` goes through her ritual tool, and `crontab` points to her schedule tool.
- [x] **Python** (`python.js`): her Atelier's own Python code, from her built page, in her shell on the host. MicroPython is fetched from jsDelivr the first time she runs it, as her Atelier does, and kept in the host's cache beside her records, so it then works offline. It runs in a worker sandbox process of its own like her others; the only network her shell has is that first fetch, and only her Python's worker reads its runtime from a `data:` URL (host/shell.cjs, host/shell_node_child.cjs).
- [x] **Templates** (`templates.js`): her live note scripts (```dataviewjs, ```jade-js, inline `$=`) run on the host while a note is read in the Windows window's vault view, shown as Markdown; templates go in from the editor's { } (her templates, the note's own <% %> tags, or her Atelier's example). Her Atelier's own code from her built page, in her shell's sandbox (host/templates.cjs). Still to come: a template's prompt or choice (tp.system.prompt, suggester), which needs her Atelier's screen.
- [x] **Notes import** (`notes_import.js`): Import… in the window's vault view, files picked on the person's computer, through her Atelier's own importer on the host (host/notes_import.cjs, with host/mini_dom.cjs for HTML and Word). Still to come: PDFs on the host (her Atelier reads them). Not in the Harbor: the Harbor never touches a resident's vault.

## Her windows (clients)

The browser Atelier is a full client of the host. The Windows window (`clients/windows`) can pair, show her chats
live, talk with her, show her tool steps and thinking, stop a turn, edit, retry, branch, rename and delete chats, send
pictures and files, browse, search and edit her vault, change her switches and settings, and lend her this computer's tools. Nothing
from this list is missing now:

- [x] editing and branching chats: edit and ask again, retry, branch from any message, rename, delete (host/home_host.cjs; the window's chat).
- [x] her vault: browsing, reading, searching, editing and making notes (host/vault_api.cjs; the window's Vault view), and `open_note` from her;
- [x] device tools in every window: `desktop` (a notification, the clipboard, and with the person's yes each time the screen, its windows, a link opened, files they choose), lent from the window's Settings while it's open (host/devices.cjs; the window's MainWindow.Desktop.cs). The same on Linux and macOS (the system's own notify-send, xdg-open, wmctrl and a screenshot tool; osascript, open and screencapture), and on Android without new permissions: a short notice, the clipboard, a link opened and files they choose (clients/android DeviceTools.java); a phone's screen stays her Android app's own `screen` tool.
- [x] settings in the window itself: her switches, her models (to read), the settings of hers the host uses, and the window's own options (host/home_host.cjs `/host/her/settings`; the window's Settings). Her models and keys stay in the Harbor.
- [x] attachments: pictures and files into a message, saved in her vault, text read and pictures shown to her (host/attach.cjs; the window's 📎, paste and drop). Still to come: shrinking big pictures and reading PDFs on the host (her Atelier does both in a browser).

## Later

- [x] Her Vector bridge on a newer Vector (0.5.2): nicknames in communities, voice channels, deleting DMs and community messages, with Discord brought level (host/bridge_tools.cjs, pandora-vector/patch_vector_agent.py, pandora-discord/jade_discord_bridge.py). Her own messages are `delete`; someone else's are moderation (`hide`), gated as such.
- [x] Her requests for the go-ahead, and the admin log, in the Harbor: at the campfire, answered at the host itself (host/harbor.html, tend `approval`; host/bridge_tools.cjs).
- [x] Her Vector bridge on Lucky's vector-sdk-js, run by the host on Windows, Linux and macOS with Node only (host/vector_bridge.cjs, host/vector_sdk_tools.cjs, host/bridge_programs.cjs): every tool of the patched vector-agent, with the same answers, so the relay of channel messages into her chats and her rules carry on; and new in her `vector` tool: status, custom emoji, roles, categories, pins, timeouts, the audit log, voice said and heard (WAVs in her vault). The Rust vector-agent path stays.
- [x] Her Discord bridge started by the host on Windows too, with Python from PATH (discord.py installed once by hand).
- [x] A Vector channel exporter: her `vector` tool's `export` writes a whole channel or DM into her vault as Markdown and JSON, with its files if asked (host/bridge_tools.cjs, host/vector_sdk_tools.cjs `channel_page`).
- [x] Lucky's Vectiq (the community bot, with its own key; no CAPTCHA by default) and vdbridge (Discord → Vector clone and bridge), installed and kept by the host, set at the Harbor's campfire, Vectiq reached with her `vectiq` tool (host/community.cjs).
- [ ] Bursts as one turn, big shared files as a preview read on with `shared_file`, and the who-spent-what ledger (`app/bridge_guard.py`): in her Atelier, which answers the bridges today; the host's own loop needs them when it answers bridges itself (host/runtime.cjs `handle`, one turn per message there now).
- [x] Vectiq and vdbridge on a real Windows host: built and run there, the Community cloned with its history (#97).
- [x] Her own wallet: address, balance, history, and sending as she wills when she acts for herself, the key never in
  her context (host/wallet.cjs, #97). On the host's tool server too, for her browser Atelier.
- [x] Her web requests through the host: her browser Atelier's `web_fetch`, `web_search` and `http_request` go through
  `host_fetch` when the host is connected, past CORS (#99); pages that need JavaScript read rendered in the host's
  browser (#105).
- [x] In others' chats: `web_fetch` (open internet only) and saving shared files, and the files people send read into
  her turn (#97); what her person types in her Atelier into a bridge branch labelled as hers (#104).
- [ ] Her Atelier's own `vector` tool (app/modules/vector.js) has the newest actions only through the host for now: status, emoji, roles, categories, pins, timeouts, the audit log and voice are the host's.
- [ ] Hearing in a call is WAVs in her vault; what they say becomes words when the host can transcribe (the SDK's whisper feature isn't in its prebuilt addon).
  Planned: transcription on the Mac, for her voice messages and calls.

## Other places

- [x] Android client, and a per-resident install for it (`clients/android`): her native window (Android 5 and up, no web
  view), one app per resident (`build-apk.sh --resident <id> --name <her name>`: its own package, named after her, so
  one install never replaces another). It pairs, shows her chats live, talks with her, and can stop, ask again, rename
  and delete. It also has her vault and her switches, and since 2.30.1 editing and branching from a message,
  attachments, her models and her settings. It lends her its own tools too (Settings, off until turned on).
- [x] Linux and macOS clients, and Setup for them (`clients/desktop`): her window (Avalonia, no web view), with the same
  chats, vault and settings as the Windows window. Its key is kept in the keychain, or the keyring. `setup.sh` installs
  her host (a systemd user service or a LaunchAgent), her window (per resident: its own launcher and menu entry, or
  its own app), or both, and pairs the window itself. Since 2.30.1 it also pastes pictures and files,
  draws her words from Markdown, and Setup brings a backup in. It lends her the computer's tools too (Settings, off until turned on).

Both clients pair and talk with a real host in CI (`tests/clients_e2e_test.mjs`). Neither has been run yet on a real
Linux desktop, Mac or phone.
