# The home host's client API

Every client talks to the home host the same way: the browser Atelier, the Windows window, the Android app, and
whatever comes next. This is the contract. It is plain on purpose, so old devices can take part:

- **HTTP/1.1 and JSON.** No WebSockets are needed. HTTPS is optional (Tailscale's own HTTPS, `tailscale serve`, is
  the easy way), so an old client without modern TLS can still talk on the home network or the tailnet.
- **Live updates are a stream of JSON lines** on an ordinary long response. A client that can't hold one open asks
  again instead (a long poll, or a plain poll).
- **Errors** are a status code and `{ "error": "plain words" }`. The words are written for the person, and never
  carry a provider's or model's own error text.

## Where

A host holds one or more residents, each her own person, with her own home, chats, keys and devices.

- **Each resident** is reached at `/r/<id>/…` on any of the host's addresses, and at her own port
  (`http://<host>:<her port>/…`). Below, paths are written without the `/r/<id>` prefix.
- **The first resident** is also reached at the host's main address with no prefix.

## Pairing: a device becomes one of hers

| | |
|---|---|
| `GET /host/hello` | Who she is, and whether this device is paired: `{ ok, app: "pandora-dee-host", version, resident: { id, name }, paired, device, brain?, hostShell?, addresses? }`. To a paired device, `addresses`: `[{ url, kind }]`, every address her host can be reached at, in the order to try them (`kind`: `home`, then `tailnet`, then `named`; `this machine` only to a device on this computer). Never an outside address. A window keeps them, uses the first that answers, moves on when it stops answering, and goes back to an earlier one once it answers again; the same key works at each. |
| `DELETE /host/pair` | This device unpairs itself: its key stops working (a client's "forget this device"). |
| `GET /host/approvals` | Her requests for her person's go-ahead (a ban, deleting a channel…): `{ approvals: [{ id, at, state, bridge, action, summary, from, answered, result }] }`, newest first. `state`: `waiting`, `done`, `declined`, `failed`, `expired`. |
| `POST /host/approvals/<id>` | `{ answer: "yes" \| "no" }`: answer one. On yes, the host runs the stored request itself. From home or the tailnet only. |
| `POST /host/pair` `{ pin, name }` | With the six-digit PIN the host shows (good once, for ten minutes): `{ token, id, name }`. Five wrong PINs and pairing rests for a while (429). |

The Harbor's lighthouse (the keeper's key, from home or the tailnet): `GET /host/harbor/away` → `{ addresses, named,
tailnet: { installed, up, addresses, name, listensThere, serve: { on, url }, steps: { serve, listen }, note } }`, and
`POST /host/harbor/away/address` `{ url }` (or `{ url, remove: true }`) for the keeper's own named addresses.

Every other call carries the device's key: `Authorization: Bearer <token>`. The host keeps only a SHA-256 of it.
Without it, or once the device is released at her jetty: 401. A client that gets 401 should pair again.

`X-Page: <any random id per window>` tells the host which window of the device is speaking: a window's own changes
don't come back to it on the stream.

**Settings change only from the house's own network or the tailnet.** From elsewhere a device can read, talk and
watch, but not change her settings (403, with `where`).

## Her chats

Her chats are kept on the host, one copy for every device, in her Atelier's own shape.

| | |
|---|---|
| `GET /host/state/db/sessions` | Her chat list: `{ value: [{ id, title, updated }], rev, exists }`, newest first |
| `GET /host/state/db/session:<id>` | One chat: `{ value: { id, title, messages: [...], created, updated }, rev, exists }` |
| `POST /host/chat` `{ text, chat?, title?, files? }` | Say something to her, in a chat or a new one (`title` names a new one; else its first words). → `202 { turn, chat, state: "running", steps: 0 }`. `files`: `[{ name, type, data (base64) }]`, 10 at most, 25 MB each, 64 MB in all: see **Attachments** below. |
| `GET /host/chat/turn/<turn>?wait=<ms>&steps=<n>` | The turn as it stands: `{ turn, chat, state, steps, reply?, error? }`. With `wait` (up to 30000), it answers once something changes: a new step (more than `steps`), or the turn's end. A turn is kept for an hour after it ends. |
| `POST /host/chat/turn/<turn>/stop` | Stop it. She stops between steps, and the chat says so. |
| `POST /host/chat/<chat>/edit` `{ at, text }` | Change one of the person's messages (`at`: its place in the chat) and go on from there, as her Atelier's edit does: what came after it is gone from this chat (branch first to keep it), and her turn starts → `202` as `POST /host/chat`. Her journal reads that part again. |
| `POST /host/chat/<chat>/retry` | Ask her again: the last of the person's messages, said anew → `202` |
| `POST /host/chat/<chat>/branch` `{ upto }` | A new chat with this one's first `upto` messages (a step's call is never parted from its results), to go on another way: `{ chat, title, messages }`. The chat it came from is as it was. |
| `PUT /host/chat/<chat>` `{ title }` | Rename it. |
| `DELETE /host/chat/<chat>` | Delete it, from every device. |

- **`state`** is one of these:
  - `running`;
  - `done` (`reply` holds her answer);
  - `stopped`;
  - `failed` (`error` says why in plain words: she's resting, or she can't answer right now).
- **One turn at a time in a chat.** Another message to a chat she's still answering in is 409, and so is an edit,
  a retry or a delete. Different chats can
  each have a turn, and they're answered in order.
- **Her loop must be on the host.** While it runs in her Atelier (her `brain` is `client`), a chat turn is 409, saying
  so; the keeper moves it at her well in the Harbor.

**Attachments.** Files sent with a message are saved in her vault under `/attachments/YYYY-MM-DD/` (never over a file
that's there; a name like one of her key files is refused). As in her Atelier, the message tells her what came: a text
file's words are in it (8000 characters each, 16000 in all), a picture (PNG, JPEG, GIF or WebP up to 5 MB) is shown to
her model with it, and a PDF or anything else is named, with where it was saved. Editing or retrying a message keeps its
files.

**Messages** in a chat, in order:

- `{ role: "user", content, t, via?, display?, attachments? }`: what someone said (`via`: the device it came from).
  With files, `content` is what she reads (their words included), `display` what the person said, and `attachments`
  `[{ name, type, size, path, kind }]` (kind: `image`, `text`, `pdf` or `file`).
- `{ role: "assistant", content, model?, t, tool_calls?: [{ function: { name, arguments }, _id }], thinking? }`: what
  she said, and the tools she reached for in that step.
- `{ role: "tool", tool_name, content, _for, _err? }`: what a tool gave back. `_for` is the `_id` of the call it
  answers.
- `{ role: "assistant", content: "", _error }`: a turn that didn't finish (stopped, or she couldn't answer).

Show a tool's result as what it is: text from her tools, which may quote web pages and other untrusted things.

## Watching: the live stream

`GET /host/state/stream` (with the device's key and `X-Page`) is a long response of JSON lines:

- `{ "hello": true }` first;
- `{}` every 25 s or so (a heartbeat: ignore it);
- `{ kind, key, rev, page?, deleted?, merged? }` whenever something of hers changes:
  - `kind: "db", key: "sessions"`: her chat list;
  - `kind: "db", key: "session:<id>"`: a chat (a turn's every step arrives this way);
  - `kind: "ls"`: her settings or small things;
  - `kind: "xdc"`: her apps on the table;
  - `kind: "show", path, mode`: a note she shows (`open_note`): open it (`mode` is `read`, `edit` or `split`). It goes
    to every window of hers that's watching; she's told whether any was.

On a change, fetch what changed again (`GET /host/state/db/<key>`). If the stream drops, open it again after a
moment, then fetch the chat list and the open chat once, in case something was missed.

**Without a stream**, ask `GET /host/chat/turn/<turn>?wait=25000&steps=<n>` while a turn runs, and
`GET /host/state/db/sessions` now and then for the rest. `rev` only grows: an unchanged `rev` means unchanged.

## Her vault

Her notes and files, the real ones in her home on the host. Her key files are never listed, read or written, nor is
anything hidden (a name starting with a dot), nor anything through a link or outside her home.

| | |
|---|---|
| `GET /host/vault/list?path=/folder` | `{ path, items: [{ name, path, dir, size, mtime }] }`, folders first |
| `GET /host/vault/file?path=/a/note.md` | `{ path, text, mtime, size }`. Text files up to 2 MB (413 if bigger, 415 if not text). |
| `PUT /host/vault/file` `{ path, text, mtime? }` | Save it: `{ path, mtime, size }`. `mtime` is the note's time when it was read: if someone changed it since, 409 with its `mtime` now, and nothing is written. Without `mtime` it's a new note, and 409 if one is there already. Folders are made as needed. |
| `GET /host/vault/search?q=words&limit=20` | `{ results: [{ path, link, snippet }] }`: her notes, ranked as her `notes_search` ranks them (words, or a `#tag`). |

| `GET /host/vault/shown?path=/a/note.md` | `{ path, markdown, scripts, off?, mtime }`: the note as Read view shows it, its live scripts (```dataviewjs, ```jade-js, inline `` `$= expr` ``) run on the host and replaced by what they gave, as Markdown. With her `tplOn` setting off, the note as it is (`off: true`). |
| `GET /host/vault/templates` | `{ on, dir, templates: [{ path, name }] }`: her templates folder (`/Templates` unless she set another). |
| `POST /host/vault/template` `{ path, template }` or `{ path, text }` or `{ example: true }` | A template of hers rendered for the note at `path`, or the `<% %>` tags in `text` run for it: `{ text, cursor }` (`cursor`: where `tp.file.cursor()` was, or -1). Nothing is written. `example` puts her Atelier's example template in her folder: `{ path }`. A broken template is 422 with its error. |
| `POST /host/vault/import` `{ files: [{ name, data }] }` | Notes from other apps (`data`: base64; 32 MB in all) into `/Imported`, beside a report: `{ leaves, trashed, skipped, into, apps, report }`. PDFs are left out on the host for now. |

A save waits (409, saying why) while her things are being brought in, or while an Atelier window is writing her vault.
Scripts and templates run in her shell's sandbox: read-only, no network, her tools only with her own setting (`tplTools`).

## Her settings

Read from anywhere; changed only from the house's own network or the tailnet (403 from elsewhere, saying so).

| | |
|---|---|
| `GET /host/status` | How she is: `switches` (each `{ name, wanted, on, offBy, why: [...] }`, `why` in the host's words: "off since the nap", "napping", "no model"), `napping`, `model: { attached, kind }`, `models` (`roles`, `providers`, `roleNames`; keys are never in it), `brain`, and `you: { place, mayChange }` |
| `PATCH /host/settings` `{ switches: { <switch>: true \| false } }` | Turn one of her switches on or off: `loop`, `heartbeat`, `schedules`, `sparks`, `receive`, `send` |
| `POST /host/switches/resume` | Turn back on every switch the host turned off (after a nap, or her model going away) |
| `POST /host/model/check` | Try her model again: `{ ok }` |
| `GET /host/sparks` | Her curiosity threads: `{ thread: { subject, inARow, cluster, last, tag } or null, resting: [{ subject, since }] }`. Wake-ups on one subject within two hours are one thread (one cluster entry under `/Pandora/Sparks/clusters/`); a third in a row halts it and the subject rests 12 hours. |
| `POST /host/sparks` `{ action: same \| new \| go_on, subject? }` | The person’s say (from home): her latest wake-up continued the thread before it (`same`) or began a new one (`new`), and the engine learns the boundary; or `go_on` with a subject resting after a halt (all of them if none is named). |
| `GET /host/her/settings` | The settings of hers that the host uses, with her Atelier's defaults where she hasn't set one: `{ settings: { journalOn, storyOn, toolRouter, embedOn, embedModel, embedHost, compactAuto, compactPct, engine, knowledgeOn, lispOn, autonomyOn, vaultLociOn, routerOn, routerModels, routerDecider, routerMin, ollayaModel, ollayaHost }, mayChange }`. The last four are her Atelier's switches for her newest tools (each off until switched on): the knowledge graph, Jade Lisp, the Queue and Plans, and Vault Loci |
| `PATCH /host/her/settings` `{ <key>: <value>, … }` | Change some of those. Each is checked (`toolRouter`: off, auto or on; the switches: true or false; `compactPct`: 50 to 95; `engine`: auto, js or wasm; `embedHost` and `ollayaHost`: an http or https address, or empty; `routerModels`: up to 20 `{ prov, model, note }`; `routerMin`: 0 to 1); one bad value and nothing in that change is kept. The rest of her settings are left as they are. |
| `GET /host/her/router` | Her model router: `{ ready, options: [{ prov, model, note }], from }` (`ready`: on, a decision model, two models or more; `from`: `page` or `module`). |
| `POST /host/her/router` `{ message }` | Test routing: which of her models her decision model would pick for that message, `{ provider, model, note, conf, ms }` or `{ error }`. No model is asked to answer. |

Her models, their providers and their keys are changed in the Harbor, at the host.

## The rest of her things

| | |
|---|---|
| `GET /host/state` | Her settings and small things: `{ values, revs }`. Her keys are never here: they stay on each device. |
| `PUT /host/state/ls/<key>` `{ value }` | Change one (settings: from home or the tailnet only). The host never keeps her keys in what every device shares, whoever sends them. |
| `PUT /host/state/db/<key>` `{ value, base? }` | Write one (a chat, a schedule). With `base` (the `rev` you read), a list two devices changed at once is merged: `{ rev, merged: true, value }`. |
| `GET /host/state/runs` | Her run history. |
| `GET /host/presence/stream` | Holding this open keeps the host awake (it naps a minute after the last client goes). Lines: `{ awake, waiting, model, switches, accent, … }` every 3 s. |
| `GET /host/waiting` | What came on her bridges while she napped (counts; choices in `POST /host/waiting/<what>`). |
| `GET /host/residents` | Who lives on this host: `[{ id, name, port, run, first, you }]`. |

## A device's own tools

A client that has device tools (a phone's calls and texts, its screen, sensors, camera, USB, models on its own chip)
can offer them to her loop on the host. See `host/devices.cjs`:

- `PUT /host/devices/offer` `{ tools: [definitions] }`;
- `GET /host/devices/next?wait=25000` (a long poll for her next call);
- `POST /host/devices/result` `{ id, ok, out, images?, imageTypes?, files? }`: `images` (base64, PNG, JPEG, GIF or WebP, 4 at
  most) are shown to her model in the next message, as `look` shows pictures; `files` (`[{ name, type, data }]`, as with
  a message's attachments) are kept in her vault under `/attachments/<day>/`, and she's told where.

Only device tools travel this way: her Atelier's (`phone`, `screen`, `senses`, `sentry`, `usb`, `browser`, `ssh`,
`litert`, `onnx`) and a computer's `desktop` (the Windows window's). The client runs each call itself, with its own
checks and the person's own yes.

## Not for clients

- `/host/harbor/…` is the keeper's: tending the residents, at the host itself.
- `/host/front/…` is between the host and a resident running on her own, on this machine only.
- `/mcp` is the host's own tool server, for her Atelier.
