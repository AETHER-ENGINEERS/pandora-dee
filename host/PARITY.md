# Parity: her Atelier, her home host, her windows

What her Atelier (the browser app, `app/modules`) gives her, checked against what her home host gives her loop (`host/`)
and what her native windows show (`clients/`). Written from the code on main after #67 (2026-11-29). Tick an item when
it closes, with its PR.

How to read it: **on the host** means her loop on the host has it (brain `host`). With brain `client`, the browser
Atelier is her loop and has everything it always had. A gap here is a gap only for her loop on the host and for clients
that aren't the browser Atelier.

## Her tools

### Already on the host

| Tool | On the host |
|---|---|
| read, write, edit, list | her vault, as real files in her home |
| notes_search | words in her notes |
| memory | read, append |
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
- [ ] **bash**: her BusyBox shell over the vault (search, tags, links, backlinks, `node`/`python` on vault files). `host_shell` is the host's real shell, only when it's in her hands; it isn't the same thing.
- [ ] **look**: seeing an image or video frames from her vault (the host has a vision role for models, but no tool).
- [ ] **vision**, **vault_search** (fleet): image description and meaning-based vault search.
- [ ] **decide**: the decision model as a tool (scripts can call it; her loop can't).
- [ ] **note_links**: the link graph around a note.
- [ ] **open_note**: show a note on the person's screen. Needs a client to show it in, so it goes with the client work.
- [ ] **backup**: her own backups (the host imports and exports, but she has no tool for it).
- [x] **vector**, **discord**, **discord_history**, **notify_owner**: at her own permission level in each community, with who-may-ask enforced by the host and heavy actions waiting for her person (host/bridge_tools.cjs).
- [ ] **list_mcp_resources**, **list_mcp_resource_templates**, **read_mcp_resource**: MCP resources.
- [ ] **more_tools**: her Atelier loads seldom-used tools on demand to save context; the host sends every tool every time.

### On the host, but less than in her Atelier

- [ ] **read**: no paging (offset, limit) for large files.
- [ ] **edit**: the host's takes `find`/`replace`; her Atelier's takes `oldText` and checks that it matches exactly once.
- [ ] **memory**: the host's reads and appends; her Atelier's saves, searches (her journal too), forgets and lists.
- [ ] **notes_search**: the host's finds words; her Atelier's ranks by name and text, finds `#tags`, and gives a vault overview on an empty query.

## Around her tools

- [x] **People** (`people.js`): `{{PERSON_NAME}}` and the other labels filled from `/People/` dossiers before each request (host/people.cjs).
- [ ] **Templates, storybook** (`templates.js`, `storybook.js`): not on the host.
- [ ] **Python, SQLite** (`python.js`, `sqlite_*.js`): in-browser runtimes with nothing on the host.
- [ ] **Notes import** (`notes_import.js`): bringing notes in from other apps; the host has backup import only.
- [ ] **Context guard** (`ctxguard.js`): check the host's compaction covers what it does.

These need a closer look before they count as gaps. Some may belong to clients, not the host.

## Her windows (clients)

The browser Atelier is a full client of the host. The Windows window (`clients/windows`) can pair, show her chats
live, talk with her, show her tool steps and thinking, and stop a turn. It still lacks:

- [ ] editing and branching chats;
- [ ] her vault: browsing and editing notes (and `open_note` from her);
- [ ] device tools on Windows (screen, files, notifications) that her loop can use while the window is open;
- [ ] settings in the window itself (today they're in the Harbor);
- [ ] attachments (images and files into a message).

## Later

- [ ] Her Vector bridge on a newer Vector: nicknames in communities, voice channels, deleting DMs and community messages.
- [ ] Her requests for the go-ahead, and the admin log, in the Harbor.

## Other places

- [ ] Android client, and a per-resident install for it.
- [ ] Linux and macOS clients, and Setup for them.
