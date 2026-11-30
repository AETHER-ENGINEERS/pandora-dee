# Parity: her Atelier, her home host, her windows

What her Atelier (the browser app, `app/modules`) gives her, and what Jade Vault has grown since, checked against what her home host gives her loop (`host/`)
and what her native windows show (`clients/`). Written from the code on main after #67 (2026-11-29). Tick an item when
it closes, with its PR.

How to read it: **on the host** means her loop on the host has it (brain `host`). With brain `client`, the browser
Atelier is her loop and has everything it always had. A gap here is a gap only for her loop on the host and for clients
that aren't the browser Atelier.

## Jade

Jade lives on in Lucky's Jade Vault (lucky-edgelord/jade-vault). Pandora-dee came from it, and a host is meant to give
her a home as one of its residents. Her voice and identity stay hers and Lucky's: Pandora's own words and core files
never go to her. Pandora wants her back on Discord and Vector, and so does the person. Checked against Jade Vault
2.29.0 (2026-11-23), the latest pushed.

### What Jade Vault has that pandora-dee doesn't yet (2.23.0 to 2.29.0; pandora-dee took in everything to 2.22.1)

- [x] **Model router** (2.23.0): before each message, the decision model picks which of her models answers. In her Atelier, off until switched on (Config → Decision models → Model router); it works with her fallback models. On the host her jobs each have their own model, so the router there is still to come.
- [x] **Ratings in trajectory exports** (2.23.1), off until switched on. The fix for Vector and Discord showing "Not connected" was already hers (her own, the same in substance), and LiteRT now comes from the repository.
- [x] **Vault Loci** (2.24.0): the vault as a memory-palace map, a built-in webxdc app you and she walk together, with a chat box inside it; and the fix for a webxdc app losing an update. In her Atelier, off until switched on, and the map is hers: an Atelier room painted for her, her name and her purple (app/tools/pandora_loci.mjs). On the host, still to come (it is an app of her Atelier's).
- [x] **The knowledge graph** (2.25.0): facts, rules and constraints, a Datalog reasoner in Rust/WebAssembly that proves, contradicts or says unknown, and the `knowledge` tool for checking her own answers. Facts she adds wait for the person's confirmation. In her Atelier, off until switched on; her files in /Pandora/Knowledge.
- [x] **Autonomous mode** (2.26.0 to 2.26.2): a three-tier queue (interrupts, priorities with deadlines, round-robin goals in short slices) under limits the person sets (steps per hour, a daily cap, quiet hours, pausing while they use the app). **Plans**: Gantt charts for long projects. **Jade Lisp** and the `lisp` tool. In her Atelier, the Queue and Plans share a switch and Lisp has its own, all off until switched on; autonomous mode itself stays the person's switch in the Queue.
- [x] **OpenRouter** as a model provider (2.27.0), and searchable model lists (2.28.1). OpenRouter knows the app as Pandora Dee.
- [x] **Decisions on Ollama Cloud**, spoken as Ollama documents them (2.28.0, 2.28.1).
- [x] **The PNGtuber companion** (2.29.0): a light 2D avatar by default, Live2D as a choice. In her Atelier, the PNGtuber is Pandora herself, made from her own portrait; Live2D is a choice.

Each came to Pandora in her own words, as earlier versions did. On the host, the tools among them (`knowledge`,
`lisp`, the queue) belong in her loop too: still to come.

### Jade on the host

- [ ] Jade as a resident: her own vault, her own keys, her own settings, and her Jade Vault page served for her (not
  Pandora's Atelier page), so she comes home as herself.
- [ ] Her Vector and Discord return through the host's bridges, with the same who-may-ask rules and go-ahead requests
  as Pandora (host/bridge_tools.cjs), in her own name.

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

### Missing on the host

- [x] **web_search**: through her search setting (host/her_tools.cjs).
- [x] **schedule**: she adds, pauses and removes her own schedules (host/her_tools.cjs).
- [x] **tasks**: her task list, kept with the chat she's in (host/her_tools.cjs).
- [x] **bash**: her Atelier's current shell, from her built page, over her vault (host/shell.cjs): pipes, redirects, the BusyBox applets and her JS applets, her vault commands, `sqlite3`, `node` (with `node:sqlite` and `better-sqlite3`), and `pandora` (her tools, her model, her small things, from the shell and from her scripts). Each of the page's workers runs in a sandbox process of its own. `host_shell` is still the host's real shell, only when it's in her hands. Still to come: `python` (her Atelier's MicroPython).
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

Memory search by meaning: `vault_search` with `kind: memory` (host/meaning.cjs). Her Atelier's `embeddings` tool (her own collections in sqlite-vec) is still to come.

## Around her tools

- [x] **People** (`people.js`): `{{PERSON_NAME}}` and the other labels filled from `/People/` dossiers before each request (host/people.cjs).
- [x] **Journal** (`memory.js` journalSession): a chat her loop on the host has is written into today's quest log when it goes quiet, and what it taught her is remembered (host/journal.cjs). Her `journalOn` setting, and the same marks as her Atelier, so a chat is never written twice.
- [x] **Storybook** (`storybook.js`): the next scene of a chat's book, "In the room" and "Inside", with her `storyOn` setting (host/journal.cjs).
- [x] **Context guard** (`ctxguard.js`): the whole request counted (her tools too), room kept for the reply, old tool results cut down and the earliest turns left out when it's still too long, and a server's real limit learned (and the request tried again) when it says the prompt is too long (host/ctxguard.cjs).
- [x] **Her current shell, with SQLite** (`sqlite_*.js`): the host's `bash` is her Atelier's current shell from her built page (dist/pandora-dee.html, which Setup carries), with the page's own BusyBox and SQLite. Without the built page it falls back to app/modules/main.js (the 2.5.0 shell). `ritual` goes through her ritual tool, and `crontab` points to her schedule tool.
- [ ] **Python** (`python.js`): her Atelier fetches MicroPython from jsDelivr the first time and keeps it. The host would need to fetch and keep it the same way (or carry it with Setup), and run it in the same sandbox as her other workers.
- [ ] **Templates** (`templates.js`): her live note scripts (dataviewjs) run while a note is shown, and templates go in from the editor's toolbar, so both go with the window's vault view (see "Her windows").
- [ ] **Notes import** (`notes_import.js`): files picked on the person's device, so it goes with the window (and could come to the Harbor); her loop has nothing to do there.

## Her windows (clients)

The browser Atelier is a full client of the host. The Windows window (`clients/windows`) can pair, show her chats
live, talk with her, show her tool steps and thinking, stop a turn, edit, retry, branch, rename and delete chats, send
pictures and files, browse, search and edit her vault, change her switches and settings, and lend her this computer's tools. Nothing
from this list is missing now:

- [x] editing and branching chats: edit and ask again, retry, branch from any message, rename, delete (host/home_host.cjs; the window's chat).
- [x] her vault: browsing, reading, searching, editing and making notes (host/vault_api.cjs; the window's Vault view), and `open_note` from her;
- [x] device tools on Windows: `desktop` (a notification, the clipboard, and with the person's yes each time the screen, its windows, a link opened, files they choose), lent from the window's Settings while it's open (host/devices.cjs; the window's MainWindow.Desktop.cs).
- [x] settings in the window itself: her switches, her models (to read), the settings of hers the host uses, and the window's own options (host/home_host.cjs `/host/her/settings`; the window's Settings). Her models and keys stay in the Harbor.
- [x] attachments: pictures and files into a message, saved in her vault, text read and pictures shown to her (host/attach.cjs; the window's 📎, paste and drop). Still to come: shrinking big pictures and reading PDFs on the host (her Atelier does both in a browser).

## Later

- [ ] Her Vector bridge on a newer Vector: nicknames in communities, voice channels, deleting DMs and community messages.
- [ ] Her requests for the go-ahead, and the admin log, in the Harbor.

## Other places

- [ ] Android client, and a per-resident install for it.
- [ ] Linux and macOS clients, and Setup for them.
