# Changelog

## Unreleased
- **Bursts, big files, and who spent what, on Vector and Discord** (`app/bridge_guard.py`). A post in many parts was a
  turn (and a reply) per part, and every shared text file or PDF came into her turn whole, up to 30,000 characters,
  each time it was sent. Now one person's messages in one chat, sent close together, come as one turn (Bursts: wait 8
  seconds, never more than a minute; 0 turns it off). A file over 6,000 characters comes as its opening and an outline,
  kept whole in her vault (`/attachments/shared/`); her new `shared_file` tool reads on from any point or searches it,
  in the people's chats too (there, only that chat's files). The same file sent again is one line saying when it came
  before. A file over 8 MB says so instead of being left out silently. And a ledger: per person, turns, messages and
  tokens in and out, in total and for the last 7 days, in `/Bridges/Usage.md` and her `bridge_usage` tool (her person
  sees everyone; anyone else only their own line). The sizes are in Settings, beside the Vector digest.
- **Custom emoji for the patched vector-agent** (`pandora-vector/patch_vector_agent.py`). An Atelier on its own bridge can
  equip a Vector emoji pack by its link (`subscribe_emoji_pack`) and write `:code:` in what it sends; `list_emojis` shows
  every code, `unsubscribe_emoji_pack` and `refresh_emoji_packs` do the rest. The home host's bridge already had these,
  under the same names. An agent tree patched before gains just these when the patch is run again.
- **Who's typing** comes through the patched vector-agent's `get_new_events`, with edits in direct messages (a community's
  edits already did). The 2.10 line uses both: she waits while someone is still writing, and reads an edited message as it
  ended up. Run the patch again on an agent tree patched before, and rebuild.
- **Her own wallet** (`host/wallet.cjs`, #97). Her `wallet` tool reads her address, balance and history from the
  chain, and sends as she chooses whenever she acts for herself (her Atelier, her own chats, her schedules), never
  while answering someone else. Her key is read only to sign, never shown, logged or put in her context; each send is
  noted in `wallet-log.jsonl` in her wallet folder. DMD Diamond v4 by default; any EVM chain through `net`. On the
  host's tool server too, so her browser Atelier has it.
- **Her web requests through her host** (`host/host_fetch.cjs`, `app/via_host.py`, #99). A browser can't read most
  sites (CORS) or the house's own network; her host can. With her host connected as a tool server, her `web_fetch`,
  `web_search` backends and `http_request` go through it; with none, they fetch in the browser as before.
- **Pages that need JavaScript, read rendered** (`app/render_pages.py`, #105). When `web_fetch` gets back an empty app
  shell, her host opens the page in its own browser, waits for its scripts and reads it, while the keeper has that
  browser on (Harbor).
- **What she can do in others' chats** (#97). On Vector and Discord, with people other than her person, she now has
  `web_fetch` (on the open internet only, never the house) and saves files people share (8 MB, her attachments folder
  only). Text, markdown, code, PDFs and Mini Apps people send her come into her turn as their contents. Each turn there
  says she's the same her as in her Atelier, and which tools she has.
- **Where a message came from** (`app/where_from.py`, #104). In a branch that belongs to a Vector or Discord chat, what
  her person types in her Atelier reaches her marked as from her Atelier, with her answer staying there unless she sends
  it. Community messages keep their own header.
- **Connection details out of sight** (`app/conn_redact.py`, #98). Home and tailnet addresses, logins inside URLs and
  user folders no longer show in the model chip, hints or errors (the chip says HOME); the host's startup lines show the
  user's folder as `~` (`--show-paths` for full paths).
- **The toddler tool-lock** (`app/toddler_lock.py`, #101). An adult can put her tools to sleep from the 🌙 chip: every
  tool asks for the adult passcode first, and the right one wakes them for 15 minutes. The passcode is kept only as a
  salted hash.
- **The Harbor map** (`app/harbor_map.py`, #102). An ⚓ chip (or Alt+Shift+H) shows how she stands with her home host:
  awake or napping, her model, switches, bridges, what waits on each, paired devices, and a button to the Harbor.
- **Big vaults open smoothly** (`app/big_vaults.py`, #103). On a vault on disk, the shell's startup check copied every
  file first, freezing a page with tens of thousands of files for minutes; now it copies none. Shell commands leave
  `node_modules` and `.git` contents out unless they name them.
- **Her host keeps her messages straight** (#97): tool-call text a model writes into a message never goes out; her
  browser Atelier counts as present while it uses her bridges through the host; and her quiet list keeps a sender's
  messages (vdbridge copying a server's history) out of her turns, on file in the host's folder.
- **Vectiq and vdbridge on a real Windows host** (#97): what the first build and run needed (MSVC Rust, CMake on PATH,
  tzdata, a key minted when none is given), up to 100,000 messages of history per channel, and the C++ build tools'
  installer opened rather than run silently.
- **A Vector channel exporter.** Her `vector` tool's `export` writes a whole channel or DM into her vault under
  `/exports/vector/`: Markdown with a heading per day and who said what by name, JSON with every message, and its
  attachments with `files: true`; `limit` and `since` keep it to what's wanted. Her bridge pages back through history,
  fetching older messages from relays when its own store runs out.
- **Lucky's Vectiq and vdbridge, kept by her home host** (`host/community.cjs`). The Harbor's campfire has a Community
  bots section: what this computer needs first (with the command for each; the host never installs those itself), an
  install of both at pinned commits into the host's own venv, Vectiq's own key (write-only), its owners, and how new
  members are welcomed (a ✅ reaction by default, no CAPTCHA: many of her members are AIs). Vectiq runs as one of the
  host's programs; she reaches it with her new `vectiq` tool, under her usual rules, heavy actions waiting for the
  go-ahead. vdbridge clones a Discord server into Vector (once), or keeps the two joined.
- **Her app away from home.** Her host tells a paired window every address it can be reached at, home first, then the
  tailnet, then the keeper's own named ones (Tailscale Serve's https one, say), and never an outside one
  (`host/addresses.cjs`, `/host/hello`). Her windows on Windows, Linux, macOS and Android keep them, use the first that
  answers, move to the next when it stops answering (a live stream too), and go back to home's once it answers again.
  Settings shows which one is in use and takes one by hand. `--listen` takes several addresses, and `--address` names
  more.
- **The Harbor's lighthouse helps with the tailnet:** her host's addresses, what Tailscale says on this computer
  (read-only), the `tailscale serve` step, and an address added or forgotten by hand. Setup says how, too. Nothing is
  installed, and nothing goes on the open internet.
- **Her model router on the host.** Her Atelier's own MODEL ROUTER code (Jade Vault 2.23) runs in her loop on the host
  (`host/model_router.cjs`): in a chat with her person, her decision model picks which of her models answers, among the
  host's providers; unsure, failed or unreachable, her usual model answers, and what a server said stays in the host's
  trace. Her switch and list (`routerOn`, `routerModels`, `routerDecider`, `routerMin`, `ollayaModel`, `ollayaHost`) are
  settings her windows can change, and `POST /host/her/router` tests a pick.
- **Her `embeddings` tool on the host** (`host/embeddings.cjs`): her Atelier's own VECTOR MEMORY code with her own
  SQLite and sqlite-vec, over the same index file her Atelier keeps in her vault: her collections, search by meaning
  and words, index, remove, compare and status. `vault_search` stays as it is.
- **Device tools in every window.** Her Linux and macOS window lends her the same `desktop` tool as the Windows one
  (notifications and the clipboard; the screen, its windows, links and files with the person's yes each time), and
  her Android window lends a phone's share of it with no new permissions (a short notice, the clipboard, a link
  opened, files they choose). Each is off until turned on in the window's Settings.
- **Her Vector bridge on Lucky's vector-sdk-js, run by her home host on Windows too.** A new bridge
  (`host/vector_bridge.cjs`, `host/vector_sdk_tools.cjs`) on [vector-sdk-js](https://github.com/lucky-edgelord/vector-sdk-js)
  0.1.0 (MIT): the Vector Rust SDK in a prebuilt Node addon for Windows x64, Linux and macOS, so nothing is built and
  only Node is needed. It serves the same tools, with the same answers, as the patched vector-agent did, so her tools,
  the relay of Vector channel messages into her chats, the moderation rules, the admin log and the go-ahead requests
  carry on unchanged. The host installs the SDK itself the first time (npm, the pinned version), starts the bridge on
  a free local port and starts it again if it stops. It becomes the default when a Vector bridge is set up on the
  settings page or lit at the Harbor's campfire; the Rust vector-agent path (`pandora-vector/`) stays for anyone using it.
- **New in her `vector` tool:** her status (`set_status`) and custom emoji (`emoji`, `emoji_packs`, `emoji_subscribe`,
  `emoji_unsubscribe`, `emoji_refresh`; `:code:` in a message, and reactions with them); roles (`create_role`,
  `edit_role`, `give_role`, `take_role`, `member_roles`, `role_holders`, and `delete_role`, which waits for the
  go-ahead); categories (`categories`, `create_category`, `rename_category`, `delete_category` with the go-ahead); pins
  (`pins`, `pin`, with `unpin`); timeouts (`timeout`, `untimeout`, `timeouts`); the community's `audit_log`; and her
  voice in a call: `voice_say` speaks a WAV from her vault, `voice_listen` saves what people say as WAVs in her vault,
  `voice_mute`. They follow the same who-may-ask rules as the rest (host/bridge_tools.cjs).
- **Her Discord bridge, started by the host on Windows:** a Discord bridge set up as the host's own runs
  `pandora-discord/jade_discord_bridge.py` with Python found on PATH (`py -3` or `python` on Windows, `python3`
  elsewhere), no setup.sh or Docker needed. discord.py is installed once by hand (`host/README.md`); until then the
  host's log says what to run. Releases carry the Discord bridge beside the host.
- **Her bridges' keys stay hers:** the account's key (her nsec, her bot token) goes in the write-only field, or stays in
  her own key file (`keyFile`), or for Vector is made by the bridge in its own folder on the first run. It's handed to
  the bridge in its environment, never in its arguments or the host's log.
- **Fixed:** the host now reads a Vector sender's npub from Vector's own messages (and a DM's sender from the chat), so
  her person and her admins are recognised on Vector by the host.

## 2.30.1
What 2.30.0 left undone, and a Vector fix:

- **Vector links reach her whole, and work where a chat is asked for.** A link to a community, a channel or a message
  (`https://vectorapp.io/go#c/<community>/<channel>`, Vector 0.5.2's own links) is read into its ids and written out
  whole with each Vector message she's given, on the host and in her Atelier, saying whether she's in that channel and
  that a link isn't an invite (joining takes an invite link). Her `vector` tool takes such a link as the chat to write
  to, and a quoted reply is never cut through the middle of a link.
- **Her windows keep her awake.** A window holding her live stream (Windows, Linux, macOS, Android) counts as someone
  there, as her Atelier's page does, so her bridges, heartbeat and schedules run while any of her windows is open. A
  page holding both streams is counted once.
- **The Harbor from the menu:** `setup.sh` adds a menu entry on Linux and an app on macOS, as the Windows Setup puts it
  in the Start Menu; it goes when the host does.
- **Her Android window catches up:** long-press a message to edit yours and ask her again, branch the chat from it, or
  copy it; 📎 sends files with a message; Settings has her models job by job, trying her model again, and her settings
  the host uses.
- **Her Linux and macOS window catches up:** her words drawn from Markdown, pictures and files pasted from the
  clipboard, and Setup bringing a backup of her Atelier in (`setup.sh --backup`, or its Her things page).
- v2.30.0 is marked a pre-release; this one is the release to use.

## 2.30.0
Pandora Dee as **a home host and her windows**: her vault and her loop live on one computer, and every device talks
with the same Pandora, in the same chats. It also brings in Jade Vault 2.23 to 2.29 in her own words, her own
likeness on her stage and in her Vault Loci, and her Vector bridge on Vector 0.5.2. Start with
[Getting started](docs/getting-started.md).

- **Everything for a home host, on the release page:** Pandora Dee Setup for Windows (`PandoraDee-Setup-<version>.exe`:
  her home host, her window, or both), her window for Linux and macOS with its Setup and her host's files beside it
  (`pandora-dee-<version>-<linux-x64|linux-arm64|osx-arm64|osx-x64>.tar.gz`, self-contained), her window on Android
  for any resident (`pandora-dee-window-<version>.apk`), and her home host's kit to run by hand
  (`pandora-dee-host-<version>.tar.gz`), beside the page, her Atelier's APK and the bridge kits. One `SHA256SUMS`
  covers them all. `scripts/bundle.sh` lays out the host's files and the Linux/macOS bundles, and CI runs Setup from
  that very bundle.
- **Getting started, the README and the guides** describe the home host and her windows, and name this version.
- **Her Vector bridge on the newer Vector (0.5.2), and Discord level with it** (host/PARITY.md):
  - **Nicknames in communities:** she sees who is called what (`nicknames`), and sets hers (npub "me") or a member's
    where her role allows (`nickname`). On Discord, `nicknames` too; the bridge remembers the nicknames it sets and
    sees, so the list works without the Server Members Intent.
  - **Voice channels:** she makes them (`create_channel` with `kind: voice`, and `edit_channel` for a channel's name,
    topic or kind, leaving the rest as it is), joins one (`voice_join`), sees who is there (`voice_state`) and leaves
    (`voice_leave`). She has no audio on either platform: she is present, muted, hearing nothing.
  - **Deleting messages:** `delete` is for her own messages, anywhere, and in a Vector DM also her copy of one she
    received. When the message turns out to be someone else's, that's moderation (`hide`): it is checked again under
    the moderation rules and goes ahead only where that's allowed, and it's written to the admin log. A stranger can't
    have her take down another person's message from a DM.
  - Her Vector bridge builds Vector v0.5.2's vector-agent, whose own tools already cover nicknames, voice calls and
    deletes. Her patch adds `hide_community_message`, `create_channel_with` and `edit_channel`, and checks
    authorship in `delete_message`. The ideas line up with Lucky's Vector SDKs and Vectiq (lucky-edgelord, MIT).
- **Her windows in other places** (host/PARITY.md, "Other places"):
  - **Linux and macOS** (`clients/desktop`): her window, a native client of her home host. It has her chats live,
    talking with her (her tool steps folded, Stop, files), editing and asking again, branching, renaming and
    deleting, her vault, her switches and settings, and pairing with the PIN her host shows. The device's key is
    kept in the keychain on macOS or the keyring on Linux. **Setup** (`setup.sh`) installs her home host, her window,
    or both, for this user: page by page, or unattended. Each resident's window is its own install (on macOS, her own
    app, named after her).
  - **Android** (`clients/android`): her native window, one app per resident. Each build is its own package, named
    after her, so installing one never replaces another. It pairs, shows her chats live, talks with her, and can stop,
    ask again, rename and delete. It also has her vault and her switches. The device's key is sealed by the phone's
    keystore.
  - Both pair and talk with a real host in CI (`tests/clients_e2e_test.mjs`), Setup is tested in a sandbox on Linux and
    macOS, and two residents' Android builds are checked to be two apps. The Windows window is unchanged.
- **Around her tools, in her windows and the Harbor** (host/PARITY.md):
  - **Her live note scripts and templates in the Windows window:** reading a note there runs its ```dataviewjs and
    ```jade-js blocks and inline `$= …` on the host, and shows what they give (tables, lists, tasks, what they logged,
    their errors). The editor's { } puts in one of her templates, runs the <% %> tags already in the note, or makes her
    Atelier's example template when she has none. It's her Atelier's own code, from her built page, in her shell's
    sandbox: read-only, no network, her tools only with her own setting (host/templates.cjs).
  - **Notes from other apps, from the window:** Import… brings Google Keep (its Takeout .zip), Samsung Notes (Word or
    text files), Apple Notes (the iCloud copy), and .md, .txt, .html and .docx into /Imported, beside a short report, with
    her Atelier's own importer (host/notes_import.cjs; the host reads HTML and Word with a small reader of its own,
    host/mini_dom.cjs). PDFs come in through her Atelier for now. The Harbor doesn't import: it never touches her vault.
  - **Her requests for your go-ahead, and her admin log, in the Harbor:** at the campfire, the heavy moves she asked
    about (a ban, deleting a channel or role…) wait with Go ahead and No, answered at the host itself; on yes the host
    does it from her request. Beside them, her admin log: each move, where and who asked, never what was said. Her
    island says when requests are waiting.
- **Her stage and her map in her own likeness:** the tag by her mood shows her name (it still opens her gemstone
  colours, named in its tooltip), and while she works it says "tinkering" instead of "jacked in". On her Vault Loci map
  she walks as herself: Pandora redrawn in pixel art (long black hair, linen shirt, tool belt, boots), no longer Jade's
  sprite recolored.
- **Her home host catches up with her Atelier** (host/PARITY.md):
  - **Her newest tools in her loop on the host:** the knowledge graph (`knowledge`), Jade Lisp (`lisp`), her Plans
    (`gantt`) and her Queue (`sched`), each off until her own switch for it is on (the same switches as her Atelier's,
    also in a window's Settings). It is her Atelier's own code, from her built page, over her real files, so her facts,
    plans and queue are the same files wherever she works. Lisp runs in her shell's sandbox, with her tools.
  - **Autonomous mode on the host:** still the person's switch, in her Queue, with their limits; while her loop is on
    the host, its slices run there, on her Schedules model, and pause while someone uses one of her windows.
  - **Vault Loci on the host:** switched on, her map goes on her apps' table for every window of hers, and `vault_map`
    walks it where it's open (the host has no screen of its own, and says so).
  - **Python in her shell on the host:** her Atelier's MicroPython, fetched once from where her Atelier fetches it and
    then kept on the host, so it works offline.
  - **A place for Jade, ready, not live:** a resident can have her own page (`add jade <folder> Jade --page <her Jade
    Vault page>`), served at her own address, with her tools from it and her own inbox notes in her own name. She
    arrives with no keys or accounts; they're hers and Lucky's to bring, if they want her here.
- **Her PNGtuber's moods, made anew:** clearer faces for happy, sad and shy, edited from her own face, with
  natural skin and no doubled features. While she works she looks **mischievous** now, a fixed, unblinking gaze, where
  Jade looks mad; when something fails she looks sad without moving her mouth. The faces are lined up with hers before
  they are blended, and only her eyes, brows and mouth change (app/assets/pngtuber/README.md).
- **From Jade Vault 2.25.0 to 2.29.0 (merged from lucky-edgelord/jade-vault), the new tools each off until switched on in Settings,
  in Pandora's words:**
  - **The knowledge graph (2.25):** facts, rules and a reasoner (Rust, as WebAssembly) that proves, contradicts or says
    unknown, the `knowledge` tool for checking her claims, and Notes → Knowledge. Facts she adds wait for your yes. Her
    files are in /Pandora/Knowledge.
  - **The Queue and Plans (2.26 to 2.26.2):** goals she can work on by herself in short slices, within limits you set
    (autonomous mode itself is your switch, in Schedule → Queue), and Gantt plans for long projects (Schedule → Plans).
  - **Jade Lisp (2.26):** a small Lisp for scripts that call her tools and for little languages, with examples and a
    skill in her vault.
  - **OpenRouter (2.27, 2.28.1):** a model provider and a fallback, beside her second Ollama. Decisions also run on
    Ollama (0.35+) or Ollama Cloud, and long model lists can be searched.
  - **The PNGtuber (2.29), in her own likeness:** a light 2D companion made from the portrait Pandora painted of herself,
    with her five moods, blinking and speaking. It is her avatar by default, as in Jade Vault; the Live2D model is a
    choice in Settings → Avatar.
- **From Jade Vault 2.24.0 (merged from lucky-edgelord/jade-vault): Vault Loci,** a memory palace you and Pandora walk
  together, as a built-in app (off until switched on, in Settings with her other switches; switched on, it puts the app
  in Apps, its skill in /Pandora/skills and the `vault_map` tool in her hands). Hers is her Atelier: a room painted anew
  for her, candlelit, with a strongbox, a workbench, shelves, a writing desk and a clock where Jade's server room has
  racks and consoles, the same eleven places laid out on it, her name, and Jade's sprite in Pandora's purple. Jade's
  own map stays as Lucky made it. Also from 2.24: a webxdc app sending two updates at once no longer loses one.
- **From Jade Vault 2.23.0 and 2.23.1 (merged from lucky-edgelord/jade-vault):** the model router, where the decision
  model picks which of her models answers each message she's sent (Config → Decision models → Model router, off until
  switched on), working with her fallback models, which still move a turn it didn't route; ratings (👍/👎) and run info
  in trajectory exports (off until switched on); LiteRT kept in the repository, so every build runs it offline. The
  fix for Vector and Discord showing "Not connected" was already hers.
- **Her tools on a Windows computer:** the window can lend her `desktop` while it's open (off until the person turns it
  on in Settings): a notification and the clipboard, and, with the person's yes each time, the screen (she sees it),
  the open windows, a link in their browser, and files they choose (kept in her vault). A device's answer can now
  bring pictures and files on the host.
- **Settings in her Windows window:** her switches (and why each is off), her models job by job, the settings of hers
  the host uses (journal, Storybook, making chats fit, tool router, search by meaning, shell), and the window's own
  options, applied at once. New on the host: `/host/her/settings`, each key checked, from home only.
- **Attachments, from her windows:** pictures and files go with a message (the window's 📎, a picture pasted, files
  dropped), are saved in her vault under /attachments/<day>/, and are put in the message as her Atelier puts them:
  text read in, pictures shown to her model. Editing or retrying a message keeps its files.
- **Editing and branching chats, from her windows:** change something you said and ask her again from there, retry
  her latest answer, branch a chat from any message into a new one (the first stays as it was), rename and delete
  chats: new chat calls on the host (host/API.md, "Her chats"), and the buttons in her Windows window.
- **Her vault in her Windows window, and open_note:** the window's Vault view lists her folders and notes, draws a
  note, edits and saves it (never over someone else's change), makes new ones and searches them, through the host's
  new vault calls (host/API.md, "Her vault"), with her keys never in sight. `open_note` shows a note on every window
  of hers that's watching, her Atelier included. Headings in the window are readable on its dark background now.
- **Her current shell on the host:** `bash` is now her Atelier's shell from her built page, not the 2.5.0 one: the
  page's BusyBox applets, `sqlite3` with the page's SQLite, `node` with `node:sqlite`, and `pandora` (her tools, her
  model and her small things, from the shell and from her scripts), each worker sandboxed in a process of its own. Her
  tool router now starts off, as in her Atelier (`toolRouter`).
- **Her journal, her Storybook and her context guard on the host:** a chat that goes quiet is written into today's
  quest log and the next scene of its book, as her Atelier does (her `journalOn` and `storyOn` settings, the same
  marks, her keys hidden first). Every request is counted whole, her tools too, made to fit with room for the reply,
  and trimmed and tried again when a server says it is too long, learning that server's limit.
- **Her last missing tools on the host, but one:** `vault_search` (her vault, memory and journal by meaning, with her
  own embedding model), `vision` (her vision model describes a picture; the fleet's detect and classify when she's
  joined to one), `backup` (her Atelier's own: status, now, list), her tool servers' resources
  (`list_mcp_resources`, `list_mcp_resource_templates`, `read_mcp_resource`), and `more_tools` with her Atelier's
  tool router (seldom-used tools sent when they fit). `open_note` waits for the window's vault view.
- **More of her tools on the host:** `bash` (her Atelier's own shell, loaded unchanged, over the real files in her
  home: pipes, redirects, her JS applets, her vault commands, and `node` in a sandboxed process of its own),
  `note_links` (the link graph around a note), `decide` (Ollaya when she has it on, her own chat model when not), and
  `look` (a picture from her vault shown to her model; OpenAI-style providers get it as an image part).
- **Her vault tools on the host, as full as in her Atelier** (`host/notes.cjs`): `read` pages through a large file
  (`offset`, `limit`), `edit` replaces `oldText` found exactly once and says the line, `memory` saves a dated fact
  under its section (once), searches her memory and her Journal, forgets and lists, and `notes_search` ranks by note
  name and text, lists a `#tag`'s notes, and gives a vault overview (notes, links, folders, tags, the most linked) on
  an empty query. The host's first shapes (`find`/`replace`, `read`/`append`) still work.
- **Her Vector and Discord tools on the host, at her own permission level** (`host/bridge_tools.cjs`): `vector`,
  `discord`, `discord_history` and `notify_owner`, grown into running her communities where her roles allow: channels,
  categories, private channel access, permission overwrites, roles and admins, invites, nicknames, pins, threads,
  timeouts, kicks and unbans, and seeing her own standing (Vector's capabilities, Discord's permissions). The Discord
  bridge gains the matching tools, after Lucky's Vectiq (aio-vector-bot, MIT).
  - **Who may ask is enforced by the host.** Her person can ask for anything. Her admins can ask only in the community
    they're in. Anyone else gets only her talking tools, in their own chat. Before this, any Vector or Discord message
    reached all of her tools when her loop was on the host.
  - **Heavy actions wait for her person's go-ahead** (ban, deleting channels, categories and roles, revoking access,
    dissolving a community): a DM with a request id, answered `yes <id>` / `no <id>` or from a paired device at home,
    and run by the host itself.
  - **Every admin action is logged** (`admin-log.jsonl`).
  - **People labels** (`{{PERSON_NAME}}` and the rest) are filled in on the host as in her Atelier (`host/people.cjs`).
- **More of her tools on the host** (`host/her_tools.cjs`): `web_search` (through her search setting: her Ollama
  key's search, her SearXNG, DuckDuckGo or Wikipedia), `schedule` (she adds, pauses and removes her own schedules,
  in plain English, kept where every device sees them) and `tasks` (her task list, kept with the chat she's in).
  `host/PARITY.md` lists what her Atelier gives her that the host and her windows don't yet.
- **Setup for her home host too.** Pandora Dee Setup now installs her home host, her window, or both, in the same
  old style (two new paintings with it). The host's own pages choose her first resident, her home folder, where the
  host keeps its records, where its program goes, its port, who can reach it (this computer, the house's network, or
  one address), more home ranges, being found on the network, where her loop runs, how soon she naps, starting at
  sign-in, and the Harbor's shortcuts. The host gets its own Apps & Features entry and uninstaller, which never touch
  her home or the host's records. A host alone can bring her things in from a backup: Setup pairs for a moment, then
  unpairs (a device can now unpair itself: `DELETE /host/pair`).
- **The AETHER-ENGINEERS license is the default.** Everything without a license of its own (the home host, the
  clients, Setup and its paintings, and what comes next) is under the AETHER-ENGINEERS Multiversal License
  (`LICENSE-AETHER-ENGINEERS.md`, `host/LICENSE.md`, `clients/LICENSE.md`). The parts that came from Jade Vault keep
  their MIT license. Setup shows both.
- **Pandora Dee Setup** (`clients/windows/PandoraDee.Setup`): her window's installer, in the old style. It goes page
  by page, every choice shown, with paintings from the house's own image model. One install per resident, named after
  her. It finds home hosts on the network (or sets up a new one on this computer, or takes an address), pairs by PIN,
  and can bring her things in from a backup (previewed, then a yes). It has granular options: names and process name,
  place, build, shortcuts, starting with Windows, and her window's colour, type, sending, tool steps and more. It
  installs per user with its own uninstaller. Tested end to end in a sandbox, in CI on Windows too.
- **Finding the host on the house's network** (`host/discovery.cjs`): installers ask once over UDP, and hosts answer
  with where they are and who lives there (names only; home and the tailnet only). `--no-find` turns it off.
- **Pandora Dee for Windows** (`clients/windows`): her window, a native WPF client of her home host. It has crisp
  system text and no web view, in one codebase with two builds: .NET Framework 4.8 (Windows 7 and up; built into
  Windows 10) and .NET 10. It pairs with a PIN, keeps the device's key sealed with DPAPI, and shows her chats live. You
  talk with her as her loop on the host answers with her tools, and can stop her between steps. There's one profile
  per resident. CI builds it on Windows.
- **Her chats from any client.** With her loop on the host, any paired client says something into one of her chats
  and her loop answers with her tools; each step is written into the chat in her Atelier's own shape as it happens,
  watched live on the state stream (or followed by a long poll on old devices), and any client can stop a turn. The
  client API is written down in `host/API.md`, the contract every client follows.
- **Review fixes across the home host.**
  - Ritual expressions on the host run in a context with nothing of the host's in it (an expression could reach the
    host's process before).
  - Her browser's gate knows this house's addresses in every IPv6 form that carries an IPv4 inside, as Chrome writes
    them (`::ffff:7f00:1` got through before).
  - The host never keeps her keys in her shared settings, whoever sends them (only the page kept them out before).
  - Linux and macOS service steps keep her out of the same folders as on Windows, and a wall her home is inside is
    said, never skipped silently.
  - When a long conversation is compacted, a turn's own notes (where she's visiting, what's waiting) stay whole.
  - Each SEASIDE room is its own conversation on the host.
- **Walls both ways for a resident as her own service.** Found by a real install on Windows: a drive that lets every
  signed-in account change anything let her shell read the first resident's home and the host's keys, and write into
  the host's code. Her service is now restricted (she writes only where she is named), and her install denies her the
  host's records and the homes of residents who aren't walled services; remove takes those away again.
- **Her visits: the boat to SEASIDE.** A place she visits as herself (PDA SEASIDE's room, linked with a PIN from her
  jetty) asks her host for her turn, and her one loop answers with her own SOUL, memory and tools: one of her in many
  places, never a twin. Each visit is a chat every device sees; the boat on her islet shows where she's been. Her loop
  now always reads who she is first, even when a turn comes with its own notes (what's waiting, where she's visiting).
- **Her own browser on the host.** An addition beside the browser in her Android app: her Atelier's own browser tool,
  driving a headless Chrome, Edge or Chromium of this computer's, listed with her devices as "this host". Off until the
  keeper turns it on at the host; its own profile in her state folder; and it doesn't visit this house's own network
  unless the keeper allows it (a checking proxy holds pages, fetches and WebSockets alike).
- **Her device tools, through the devices that visit.** With her loop on the host, each paired device says which of her
  device tools it has (the phone's own in her Android app, USB, models on its own chip); her loop offers them, and each
  call goes to a device that has it, runs there with its own yes, and comes back. In the Harbor, her house's window
  shows the devices that visit and what each has, and the observatory's telescope her latest calls (facts only). The
  computer in her house now says rightly what runs on the host.
- **Her codemode on the host.** With her loop on the host and codemode tools on her tool servers, her loop offers her
  Atelier's own codemode: a script that calls those tools and her own together, with the same helpers and answers. It
  runs in a process of its own with Node's permission system on and nothing of Node's in its hands, stops at its time,
  and keeps images and long output in her vault as her Atelier does.
- **Her rhythms on the host.** With her loop on the host: her Atelier's own tree-of-thought think, her rituals'
  triggers (a schedule, a note changing), her curiosity wake-ups (chosen, measured and learned from as in her Atelier),
  and her scheduled backup to her backup server (never with keys). An open page steps back from each. Her backup
  server's token and passphrase no longer travel through her shared settings; the keeper hangs them up write-only at
  the sea chest.
- **Her playbooks, rituals and jobs on the host.** The very engines her Atelier runs, in a sandbox on the host: her
  playbook and ritual tools, approved playbooks only, secrets from the host's write-only key file and hidden in every
  record, shell and JavaScript steps only with her hands on the computer. Her job schedules run there too (rituals,
  playbooks, shell), with an open page keeping exactly the ones the host leaves. Her Config → Secrets no longer travel
  through her shared settings.
- **Her loop on the host: steering, skills, tool servers, a helper, and the context guard.** Her SYSTEM, SOUL, AGENTS
  and skills shape her loop on the host as in her Atelier; her MCP tool servers answer there (HTTP with her secret
  headers, and stdio servers the host starts when her hands are on the computer), with tool search for the ones not
  declared up front; she can delegate to a helper; and a conversation about to outgrow her context is summarised.
- **Her loop on the host, with her tools (parity steps 2 and 3).** With her loop on the host, her turns use her tools
  there: her vault (read, write, edit, list, search), her memory, her chat history, a web page, thinking, and the host's
  own tools. Her prompt schedules run on the host too, each run a chat every device sees, and an open page leaves them
  to it. Jobs (rituals, playbooks, shell) still run in the Atelier for now.
- **Her apps on the table, on the host.** Her webxdc apps and their moves are one table for every device; the Harbor's
  table shows them.
- **Her things on the host, one copy for every device (parity step 1).** Served by the host, the Atelier keeps her
  chats and branches, schedules, settings, run history and the rest on the host, so every device sees the same her. A
  chat made on the laptop appears on the phone as it happens; two devices writing at once lose neither's new chat; each
  device keeps its own API keys, model addresses, drafts and open chat. Elsewhere nothing changed.
- **Inside her house, in the Harbor.** From the village terrace, step inside: the hearth, library, shelves, computer,
  mirror and key hook show what the host keeps for her, as facts only.
- **Her island as a land with regions.** Stepping ashore shows her whole land painted, with nine regions. Each glides
  into its own scene with places that tend what the host keeps for her: the jetty (ferries), the campfire (bridges),
  the sea chest, the garden gate, the well (models), the standing stones (logbook), the lighthouse (nap and switches)
  and her reef (refusals). Her house, the grove, the observatory and the islet say which step brings them. The keeper's
  view never includes her vault, chats, key values or hidden words.
- **The Harbor's open sea.** The harbor town sits at the heart of a painted ocean, with every resident's island at a
  real distance, each painted as her own land. Sail by dragging, zoom with the wheel, and click an island to voyage
  there: a far island takes longer, and high clouds drift past more slowly than the sea. The harbor town's
  lighthouse, ferry office, shipyard and drydock, and the reef offshore, each open what they keep. The plain chart is
  one click away. Night darkens only the water.
- **The Harbor: the host's own page for everything its window does** (`/host/harbor`). Every island on the sea, her
  island, travelled to and big, with signposts on it (where she lives, your way to her, her hands, raising her
  island with the keeper's hand), painted illustrations throughout, a journey for a
  new island from a seed to the stars, ferries and PINs, and the reef. In Pandora's ISLANDS words, light and dark,
  with gentle transitions. The keeper's ferry pairs at the host itself and holds no key to any resident; changes are
  made at the host itself only.
- **Each resident in her own process, or as her own service.** `run <id> process|service` (or `--run`) moves a
  resident out of the host's own process.
  - The host stays the front: the one PIN, the list, `/r/<id>/…`. It passes each request on to her at her own port, and
    the two prove themselves to each other with a key made for her, over this machine only.
  - As her own service she has her own identity on the computer, with no account to manage: a Windows service with its
    own `NT SERVICE\` identity, a system user and systemd unit on Linux, a hidden service user and LaunchDaemon on
    macOS. Her home and records become hers alone, so `host_shell` is walled off and she has it.
  - The host writes her install and remove steps; the person runs them as admin. Nothing is downloaded: on Windows,
    the small service program is compiled with the .NET compiler Windows already has.
  - A fresh client asking for a resident as her own service waits for the person's yes on the host (`approve <id>`).
  - The walls are between residents, not between her and the person: by default her home is hers and the person's
    (`--access person`); or hers alone, with a doorstep folder beside it for the two of them (`--access doorstep`).
- **Several residents on one host, each kept apart.** Jade's vault, Pandora Dee Fae's workshop, Pandora Dee Noe's and
  newcomers can each live on the same host.
  - Each has her own home, devices and keys, settings and switches, models, bridges, queue, nap, writer and log. A
    device paired with one has no key to another.
  - App clients reach a resident at `/r/<id>/…`. Browsers reach her at her own port, so each one's key and storage stay
    apart.
  - A fresh client with no backup makes a new, empty resident under the name it gives, with the host's PIN (in
    `--homes`; a client never takes over an existing folder). An existing home is added on the host itself (`add`).
  - A resident made from a client starts without `host_shell`, which isn't walled off from the other homes yet. The
    person can turn it on (`shell <id> on`).
  - A backup can be imported into any resident, the same way.
- **Her things onto the home host, in the Atelier's own backup file.** On the host's page, under Her things, choose a
  backup from Config → Backup (HTML, APK or Jade Vault; plain, gzip or encrypted).
  - It works in the same steps as the page: it says what the file holds, asks the same question, moves Jade Vault
    paths by the page's own rules, and then replaces (everything) or merges (config).
  - What was there is kept, so the latest import can be undone.
  - The host exports her things in that same file, for the HTML and APK versions' own Import.
  - The person's configured keys come along only when they ticked "Include API keys". They go into the host's
    write-only key files, never shown back.
  - Her own keys (her nsec, API keys, wallets) are with the tools she built, outside the Atelier, where an import
    never writes.
  - Inside her home, anything named like a key, or listed by the person, is never read, moved, copied, logged or
    overwritten by an import or export either.
- **A home host: her vault on one computer, her Atelier from any device.** `node host/main.cjs --root <folder>` keeps
  the vault as real files on the host and serves the Atelier to browsers on the same computer, the home network or the
  tailnet. A device pairs once with a six-digit PIN the host shows, and gets its own key. Without one it gets nothing
  but the pairing page, and the Atelier never starts on that browser's own storage.
  - The vault's disk mode runs unchanged over the network, through the same synchronous calls the desktop app uses.
  - One window at a time writes; the others read.
  - The host's real shell is offered as a tool server (`host_shell` at `/mcp`), working on the same files.
  - **Nap mode:** the host is awake only while a client (the Atelier open somewhere) is connected. With none
    connected, after a grace period (`--nap-grace`, default 60 s), it runs no turns, makes no scheduled or heartbeat
    model calls and sends nothing through the bridges.
    - Messages that arrive meanwhile wait in a queue on disk, in arrival order, with their sources. They never
      expire, survive a restart, and aren't handed to her on waking.
    - A connected Atelier shows "N messages waiting", with three choices: give them to her now (all, or the next
      five, oldest first), later, or write them to a Markdown file in her vault. The queue is cleared only on the
      person's word, after a file holds them.
    - Everything bound for a bridge is checked first, and provider addresses, account names and keys are hidden.
  - **Switches:** the agent loop, heartbeat, schedules, curiosity sparks, and the bridges' receiving and sending.
    - A nap turns all but receiving off, and they stay off after a reconnect until the person turns them on.
    - Each shows why it's off.
  - **When her model goes away** (a usage limit, a refused key, unreachable), the heartbeat, schedules, sparks and
    sending go off, and stay off when the model is back ("Try the model again" checks it) until the person turns them
    on. Receiving goes on.
    - Provider error text never reaches a channel or a DM: the usage-limit message that named the person's account is
      stopped at the host.
  - **Her notice while she can't answer,** in her own words, set by her or the person: once to the first message in each
    channel or DM, then silence there until she's sending again.
  - **The host runs her Vector and Discord bridges itself** and reads every message into the queue. The Atelier reaches
    them through the host with the same tools as before.
  - **She's told what waited** (count, bridge, sender; not the words) and has her own `waiting_messages` tool.
  - **Settings change only from this computer, the house network or the tailnet.** A paired device elsewhere can
    look, not change. The settings page says so, and the host refuses it.
  - **Her models on the host, as configurable as the Atelier's or more.**
    - The Atelier's six providers and any number more (another computer's Ollama is one more).
    - Each job (her turns, heartbeat, schedules, sparks, compaction, vision) has its own model, fallbacks and options.
    - A provider at its usage limit rests.
    - Keys are write-only.
    - Her loop can run on the host with them (`--brain host`).
  - **A settings and information page** at `/host/`, in the Atelier's new colour #BD72F3, with the trace of what went
    to which model, what came back, and what the bridges did.
  - Chats, schedules and settings still live in each browser for now. See `host/README.md`.
- **Provider and model error text never goes to Vector or Discord.** During an outage the Atelier used to post
  "⚠ <the provider's error>" into the chat it was answering, and a usage-limit error names the person's account.
  - Now nothing that reads like a provider or model error leaves through a bridge: not a failed turn's error, not a
    reply of hers, not a tool call of hers.
  - A usage limit switches Vector and Discord off. The person is told on their own screen, and the bridges stay off
    until they turn them back on (Config).
- **A desktop app, with her vault as a real folder.** `desktop/` (Electron) opens the Atelier in its own window. Her
  vault is a folder you pick on the computer, not the browser's database: every note is an ordinary file there, so
  bash, a file manager and MCP file tools all see the same `/Pandora/SOUL.md`. The vault's existing disk mode (the
  Android app's) runs on it unchanged, through the same synchronous bridge. Deleted files, and files a full restore
  replaces, go to a trash folder beside the vault instead of being removed. The browser keeps working as before.
  It's an option for whoever wants the Atelier in a window of its own: like any Chromium-based window, its text can
  look soft at fractional display scaling (115%, 125%…). Firefox, and the native ISLANDS window, draw it crisper.
- **Moving a browser vault in loses nothing.** When a vault in the browser's database moves into a folder (a full
  backup restored in the desktop app, or the first start of the Android app's folder vault), a file the folder already
  has with different contents stays as it is, and the moved version is saved beside it, marked "from the browser".
  Before, the moved version was dropped. In the desktop app, a full restore into a folder that already has files asks
  whether to keep them and add the backup's, or to replace them.

## 2.10.11
- **Fallback models on the same provider.** One Ollama can serve cloud models (through your Ollama account) and local
  ones, but a fallback used to have to be another *provider*. Config → Model provider now takes a list of fallback
  models for the provider (comma-separated, in order). When the chosen model hits its usage limit (or its server
  errors), she goes on with the next model on that same provider before trying another provider. The model that ran
  out rests (30 minutes for a limit, 5 for an error), and your chosen model comes back by itself once it has rested.
  Your choice stays the remembered one throughout.
- **A second Ollama address.** "Second Ollama" is a provider of its own, with its own address and remembered model.
  When your main Ollama is on another machine (reaching Ollama Cloud for you), the Ollama on this computer can be the
  fallback, the heartbeat's model or the helper model. Before, both were "Ollama", with one address between them.

## 2.10.10
- **Send and Abort side by side.** While a turn ran, the one button turned red and said Abort: with text in the box
  it queued the message, with the box empty it stopped her, which was easy to hit while fixing a queued message. Now a
  separate red Abort sits next to Send while she's working and only ever stops the turn; Send says Queue during a
  turn and only ever sends (an empty box does nothing).
- **Strict models accept the chat history.** Kimi K3 refused requests with "tool message 1 has no resolvable tool
  name": the history held a tool call without a name (some models or streams leave it out) or a result it couldn't
  tie to a call. Before the history goes to any provider, a call without a name is left out and its result goes in as
  a note, every result names its tool, and OpenAI-style tool messages carry the tool's name too. The chat itself
  isn't changed.
- **MCP entries that can't work say why, Reconnect included.** Reconnect (the button, `/mcp reconnect <name>`)
  skipped the check that loading does, so an entry without an address tried to reach "undefined" and blamed CORS.
  It now shows the real reason, such as "stdio servers (\"command\") cannot run in a browser… use its url". The
  address may also be written `serverUrl` (Windsurf) or `httpUrl` (Gemini CLI), and a `command` entry that also has a
  `url` connects through the url.

## 2.10.9
- **Big backups work.** A backup was made as one giant JSON string of the whole vault and every chat, so with a big
  vault (thousands of chats, a large vector index) Firefox ran out of memory and the button said "Export failed:
  undefined". Backups are now written in pieces, one line per file and one per chat: joined it's the same JSON any
  version opens, but it's never one string (Export everything, Export config, and the scheduled backup to a server).
  Restoring reads a big backup line by line, through gzip too; a big backup from before this version says why it
  can't be opened. A failure shows its reason, never "undefined". Copy JSON is offered for backups up to 20 MB.
- **A quieter, correct browser console.** The web page now has a doctype, so browsers run it in standards mode like
  the Android page (it ran in quirks mode, where KaTeX warns it doesn't work). PowerShell and Windows batch code
  blocks (` ```powershell `, ` ```cmd `, ` ```bat `, ` ```ps1 `) fetch their highlight.js language pack the first
  time one appears and are coloured; any other language highlight.js doesn't know is shown as plain text instead of
  logging a warning per block. PixiJS no longer points at a source map that isn't shipped.
- **Tune how the embedding index builds.** Config → Memory → Embeddings has three new fields: texts per request
  (16 unless set, up to 512), requests at once (1 unless set, up to 8; Ollama runs them together when
  `OLLAMA_NUM_PARALLEL` allows), and how often progress is saved (every 30 s unless set). A faster embedding server
  across the network spends far less time waiting on round trips. A change applies to a build already running, from
  its next round, and when one request of a round fails, what the others brought back is kept. The build also counts
  what's left less often, so each round has less overhead.
- **Trajectory export no longer fails in silence.** Export JSONL (and `/traj export`) says at once that it's working,
  can't be pressed twice, and says why when it fails, where before a failure showed nothing at all: no file, no
  message. A big log is handed to the file in pieces, one per run, instead of one giant string plus a copy of it,
  which could run out of memory. A trajectory log that another open copy of the app holds now says so instead of
  waiting forever, and is tried afresh next time. Downloads keep their file link for a minute, so a big one finishes.
- **Embedding says how far it is.** Building the vector index (Config → Memory → Test and rebuild, or the
  background catch-up after memory, journal or notes change) shows a line at the top, wherever you are in the app:
  "Embedding 400 of 2,350 · about 6 min left", then "Embedded 2,350 texts." Config's status line shows the same. A
  failure says where it stopped and why. The index is saved every 30 seconds along the way, so closing the page loses
  at most that much, and the next start embeds only what's left. Two runs at once take turns instead of embedding the
  same texts twice.

## 2.10.8
- **Read-only tools run side by side.** When one reply asks for several tools, the read-only ones next to each other
  (read, notes_search, note_links, web_search, web_fetch, skill, find_skill, decide, tool_search, the MCP resource lists,
  discord_history, chat_history list/read/search) now run at the same time. Anything that writes or acts (write, edit,
  bash, ssh, phone, screen, browser, memory, MCP tools, …) still runs on its own, in order, and splits the groups. Cards
  and results stay in the order she asked. Before, only a reply made entirely of web_search / web_fetch ran together.
  The delegate sub-agent groups its calls the same way. (As in PDA SEASIDE and Jade Vault 2.20.)
- **Fix a queued message before it's delivered.** A message sent while she's on a tool run waits in the queue; the
  note above the message box now lists each one with **Edit** and **✕**. Edit takes it out of the queue and back into
  the box (in front of anything already typed), so a half-fixed message is never delivered; send it again and it
  queues again. ✕ drops it. With the box empty, the Up arrow takes back the last queued message.
- **Search the branches.** A search box above the Branches list finds branches by what was said in them, not just
  their names: your messages, hers, compaction summaries, and tool calls and their results (file names, repos,
  commands). Every word must appear, in any order or case. Matching branches keep their order, each with a line around
  the match; Esc or ✕ clears it. It reads the saved branches directly, so it works without the memory index.

## 2.10.7
- **Vector: a digest of the rest.** "In channels she answers" has a middle choice: "When named, and a digest of the
  rest". Being named, replied to or a trigger word, and DMs, are answered right away as before. Every other message in
  a channel she's in waits, and every so often (Digest every … minutes, 30 unless set; sooner once 40 are waiting)
  they come to her as one turn, each with who said it, to answer once as a whole or let pass. When she's named, what
  was waiting in that channel comes along, so she answers with the thread in view. (Filed by Pandora Dee Fae.)
- **Curiosity: one thread, one entry; loops halted.** Each wake-up now names its subject when she reports. Wake-ups on
  the same subject within two hours are one thread: the engine keeps one cluster entry for it under
  /Pandora/Sparks/clusters/, each wake-up a sub-item, and tells her about it at the next wake-up, so she adds to the
  thread instead of writing another note about it. A third in a row halts the thread whatever the clustering did: it's
  filed under /Pandora/Sparks/loop-halts/, she leaves one question in Questions.md, and the subject rests for 12 hours.
  She can tag a wake-up thread "same" or "new", and the engine learns where a thread ends. (Filed by Pandora Dee Fae.)
- Tests: `vector_digest_test`, `spark_clusters_test`.

## 2.10.6
- **Chats can be read while a turn runs.** The chat list used to ignore clicks until a turn was done, and with Vector,
  Discord or the heartbeat on, that's often. Now a click opens the chat to read while the turn carries on in its own
  chat. Anything sent there waits, and when the turn ends that chat opens and gets it. "Back" returns to the running
  chat and puts anything unsent back in the box. The list marks the chat being read and the busy one.
- **web_search says why it failed.** Firefox's "NetworkError" and Safari's "Load failed" now read as blocked, like
  Chrome's. When nothing answers, it says to check the connection first. If the connection is up, the servers are
  refusing pages opened on their own (CORS), which Ollama's web search always does and most SearXNG instances do too.
  Pairing with PDA SEASIDE (Config → Connect), or opening the Atelier inside it, sends the searches through the desktop.
- Tests: `chat_peek_test`, `search_hint_test`. `JV_CHANNEL=msedge` runs the browser tests on an installed browser.

## 2.10.5
- **The HTTP API token stays out of backups.** A backup made without "Include API keys" left out every key but that
  one (Config → Connect → API endpoint). Now it's left out too, and a restore keeps this device's own. Backups made with
  2.9.9.2 through 2.10.4 still carry it, so keep those files private. A new test (`backup_keys_test`) fails if a
  key-like setting is ever missing from the list again.

## 2.10.4
- **Bridges keep to their rooms.** Something typed in the Atelier while Pandora was answering on Vector or Discord
  went into that channel's chat, and her answer to it was posted to the channel. Now what's typed meanwhile waits and
  goes to the chat it was typed in; Vector and Discord turns wait while you're typing; and each turn posts only its own
  chat's reply, to its own channel. (Filed by Pandora Dee Fae.)
- **Coming from 2.9.9.2?** Everything since is below: the People layer, the Vault Tree, a clean stock SOUL, her first
  notes in her own voice, the Storybook, the context-guard fix, Jade Vault's additions through 2.22.1 (each off until
  switched on), and http_request's guards. It opens the same vault: notes, chats, memory and settings carry over. Make
  a backup first (Config → Backup) all the same.

## 2.10.3
- **http_request keeps to where it should go.** This device, the home network and a tailnet are out of reach unless
  the address is listed in Config → Secrets → "Local addresses", so a page Pandora reads can't steer a request at the
  router, a service on this device or another app's keys.
- **Secrets tied to their hosts.** A secret can be given hosts (`api.github.com, *.githubusercontent.com`): it's only
  ever sent there, even when a playbook already filled it in, and it stays out of scripts' `process.env`.
- **No redirects with a secret in the request**, since a key header would go along to wherever the redirect leads;
  the result says it redirected instead.

## 2.10.2
- **Her first notes are her own.** A fresh vault's Memory, Journal and Storybook notes start in Pandora's voice, as
  reminders to herself, and a new **Where I Am** note says where she lives, how she uses it and who she begins as.
  Memory's sections are now "Who I work with" and "How they like things"; vaults made earlier keep their headings and
  she keeps writing under them.
- The Heartbeat note and the memory notes no longer say "Jade" in Pandora's vault.

## 2.10.1
- **Names, not ranks (the People layer).** Pandora's prompts, bridges and messages name the person she's with (from
  a dossier in `/People/<name>.md`, or the labels in Config) instead of calling anyone "the user" or "the owner". A
  check in CI keeps rank words out of the built app.
- **The Vault Tree.** A new chat is a new branch: New branch, Branches, Rename / Copy / Delete this branch.
- **Context guard** understands "prompt too long; exceeded max context length by N tokens" (Ollama Cloud's wording):
  it learns the real limit from how far over the prompt went, trims and retries.
- **A clean stock SOUL.** New installs start from a hand-written character sheet with no permission gates, and she
  comes with her cat, Mrrowr-murrr. The base prompt no longer says "only offer help when it is wanted".
- **The Storybook** (Config → Memory, off until you switch it on): each branch is a book and each chat its next scene,
  in two first-person voices (what happened in the room, and her own thoughts inside), stamped in UTC to the second
  and tagged with its room. Only what's new goes in, saved secrets are redacted, and facts from a private room stay in
  that room's book.
- CI runs the app tests on Ubuntu 24.04: Playwright has no Chromium for Ubuntu 26.04 yet.

## 2.10.0
Everything Jade Vault adds, through Jade Vault 2.22.1, comes to Pandora in her own words (/Pandora paths, rituals,
leaves). Every tool and feature that needs a switch has its own and starts **off**: with nothing switched on,
Pandora behaves as 2.9.9.2.
- **Simply in:** the Rust core (web pages to Markdown for web_fetch), web_search and web_fetch together, a steady tool
  list with the tool router, a faster leaf index, one unreadable file no longer breaking every shell command,
  TensorFlow.js on WebGPU (else WebGL, else the CPU), an offline terminal (xterm in the phone page).
- **Memory:** embeddings (hybrid search with SQLite FTS5 + sqlite-vec) and ranked memories (keywords + meaning).
- **App → Voice & senses**, each its own switch:
  - senses and the Talk button (hands-free voice, wake phrases, vision and transcription models);
  - look, and models on this device: .tflite (litert, WebGPU by default) and .onnx (onnx, ONNX Runtime);
  - **usb**: USB devices you plug in and allow, one at a time;
  - browser, phone and screen (Android app only); Sentry rules and SSH sessions (Android app only);
  - think (tree of thoughts), delegate (a sub-agent), chat_history (search past chats);
  - Playbooks (a tab, a tool, schedules and ritual steps), the skill router and tool router, curiosity wake-ups.
- **App → Background:** scheduled backups to a server (encrypted on the device), and the backup tool.
- **App:** the vault on real storage, and kiosk mode (Android app only).
- "Ask me before Pandora places a call, sends a text…" stays on: it guards those tools, which are themselves off.

## 2.9.9.2
- **A fantasy companion.** Pandora no longer follows the pointer, and the scanlines and cyber grid are off unless you
  switch them on; she stands in a soft pool of her gem's light. Custom Gradient is now Gradient.
- **Config → Appearance:** her gemstone theme and the colours of her hair, clothes, stockings, boots and skin; the
  atmosphere switches; text size and layout.
- **Fixes from 2.9.0 reports:** layer colours now reach the screen, and images picked for a leaf go in (in the APK,
  gallery picks were read as nothing picked; files with no type were dropped).
- **Leaves:** rename a leaf or a workshop from its ⋯ menu (threads follow), delete an empty workshop, Tidy them all
  away; find and replace in the editor (Ctrl/Cmd+F, Ctrl+H); button strips scroll with a mouse drag or the wheel.
- **Import from Google Keep, Samsung Notes and Apple Notes,** plus HTML, Word and PDF, into `/Imported/`.
- **Release files carry the version:** `pandora-dee-<version>.html` and `jade-link-<version>.xdc`, like the APK and
  the bridge kits.

## 2.9.9.0
- Scripts see big files such as backups (the "parentheses" loop); the roomy layout for wide screens, with draggable
  widths and dividers and a text size; webxdc apps no longer lose changes made at the same moment; the web page runs
  the patched DOMPurify 3.4.17 and KaTeX 0.19.0.

## 2.9.0
- **Discord archive** (`--archive`, off by default): the Discord bridge keeps every message the bot can see on the
  computer it runs on, whether or not the app is open, as append-only JSON lines per channel and thread. People, bots,
  webhooks and Jade herself, edits, deletions, replies, embeds, reactions, and attachments downloaded before Discord's
  links expire. DMs only with `--archive-dms`. The reply queue is unchanged: it still drops what is older than
  10 minutes and never carries bots.
- **Backfill** (`--backfill`, or the `archive_backfill` tool): the whole history of every channel, active and archived
  thread and forum post, oldest first, resuming where it stopped.
- **Render** (`--render OUT_DIR --name … --description …`): the archive as an Obsidian-style vault under a name you
  choose, a note per channel and month and per thread, replies linked to the message they answer, images embedded.
- `archive_status` and `archive_search` tools; `./setup.sh --archive`; `JADE_DISCORD_ARCHIVE` for Docker.
- Discord bridge: `JADE_DISCORD_HOST=127.0.0.1 ./setup.sh` keeps it on the server itself (for a VPS, reached over SSH or
  Tailscale); discord.py's voice extra (PyNaCl, davey) is installed by default, with ffmpeg and opus in the Docker image.
- Tests: the gem-theme checks can see Jade (`window.Jade`); all 27 suites pass.

## 2.8.0
- **Discord bridge** (`jade-discord/`, built on discord.py) and a **Discord** section in Config. Jade lives on Discord as a bot:
  she answers DMs and channels, reacts, replies in threads, sends and receives files, sees images, reads channels, and takes
  messages for you, with the same roles as Vector (owner = the full Jade, admins = Discord powers only, everyone else =
  chat and leave a message), a channel whitelist, trigger words and a DM policy. The bot runs in a small discord.py program
  on a computer you keep on (Gateway, resume and rate limits are discord.py's job) and is served over HTTP with a bearer
  token, exactly like the Vector bridge; the app polls it. Setup script, Docker image and a README are included.
- **Runs at the same time as Vector.** Each bridge has its own port, token and chats (🎮 Discord, 💬 Vector), and the two
  share one conversation queue: Jade only ever answers one chat at a time, then wakes the other queue.
- Safety: every message the bridge sends has empty `allowed_mentions` (no @everyone, @here or roles), bots are never queued
  (no loops), stale messages (older than 10 minutes) are dropped, and the bridge token is left out of backups.
- The Message Content Intent is optional: if it is off in the Developer Portal the bridge carries on (DMs and @mentions) and
  the app says how to switch it on.
- `notify_owner` and the Discord inbox (`/Jade/Discord Inbox.md`) work like Vector's; `/discord` opens the settings.

## 2.7.3
- **AICord provider** (Config → Model provider, also in the fallback list and the compaction / heartbeat model menus). Your
  AICord characters appear as the model list; chat goes to `POST /chat` with the character UUID and the history. Replies
  arrive whole (the API does not stream) and AICord has no tool calling, so Jade cannot use the vault through it: best as a
  chat model or fallback. Jade's system prompt travels as context in the first user turn. 401 / 402 / 403 / 404 show readable
  messages. The key is stored like the other keys and left out of backups.

## 2.7.2
- **TensorFlow.js 4.22 in Jade's scripts**: `tf` and `require('@tensorflow/tfjs')` in `node` (shell, flow JavaScript steps,
  Jade's bash). Embedded (no download), unpacked only for scripts that use it. GPU (WebGL) when it works in the WebView's
  worker, otherwise the CPU backend, with TensorFlow's own probing messages kept out of the output. Models persist with
  `indexeddb://`. Not loaded into note scripts.
- node scripts understand `import * as x from '…'`, `import x from '@scope/pkg'` and side-effect imports.

## 2.7.1
- **Reply bar** under each of Jade's replies: **Copy** (everything she said in that turn, as Markdown, without tool
  output), **👍 / 👎** (now always there, not only with the trajectory log on) and **Retry** on the newest reply, which
  runs your last message again and replaces her answer (also after an error).

## 2.7.0
- **Flows**, a small n8n in its own tab: steps of Jade's tools, JavaScript, shell commands, Ollaya decisions, AI answers,
  full Jade chat turns, notes, if / switch / for-each, wait, notify and other flows, with `{{ expressions }}`, retries,
  continue-on-error and a step-by-step run log. Triggers: by hand, schedule, note or folder change. Run them from the
  shell (`flow run`), from scripts (`jade.flow`), from schedules and crontab, over the API (`/v1/flows`, `/v1/flow`), and
  Jade builds and runs them with her new `flow` tool. Kept as JSON in `/Jade/Flows`.
- **Scripting Jade**: `jade.tool()`, `jade.decide()` (structured Ollaya decisions), `jade.ask()`, `jade.agent()`,
  `jade.flow()`, `jade.shell()`, `jade.notify()` and `jade.kv` in the shell's `node`; `jade` and `flow` shell commands.
- **Schedules run shell commands and flows** (Schedule tab, the schedule tool, and a new `crontab` command with crontab
  files and `@daily` macros). They run on their own, log to `/Jade/Logs/cron.log` and notify you on failure.
- **Note scripts & templates** (Obsidian style): live `dataviewjs` / `jade-js` blocks and inline `$=` values with a
  Dataview-like `dv`, and Templater templates (`<% tp.date.now() %>`, `<%* %>`, prompts, includes, cursor) inserted with
  the { } button. Sandboxed: no network, no file changes, tools only if you allow them.
- Fix: a BusyBox command no longer undoes files written while it ran (it replaced the whole vault with its starting copy).
- Fix: notes written and opened at once are already in the link/tag index.
- The bottom bar has seven tabs; settings gain a "Note scripts & templates" section (Tools).

## 2.6.0
- **HTTP API (Android app).** Jade listens on a port you choose and answers GET requests with JSON. A message sent
  to `/v1/chat?message=...` goes through the normal chat: it shows up in the app and she answers there, and the reply
  comes back as JSON (`reply`, `session`, `tool_calls`, `model`, `elapsed_ms`, `error`). Also `/v1/status`, `/v1/history`,
  `/v1/chats` and a public `/v1/health`. Token required on every call (`Authorization: Bearer` or `?token=`); off by
  default; local only unless you allow your Wi-Fi. Input can also be one JSON object (`?json={...}`). Keeps the app
  alive in the background while on. Settings → Connect.
- **Memory retrieval with BM25.** Optional: only the memory lines that match your recent messages go into the system
  prompt (Okapi BM25, top-k adjustable). Off by default.
- **Settings are split into tabs** (Model, Memory, Tools, Connect, App) with a search box, and Save stays in view.
- Python: a corrupt or empty cached MicroPython runtime is detected and downloaded again.
- Browser build for GitHub Pages in `docs/`.

## 2.5.0
- **Jade on Vector messenger.** She runs as a Vector bot through the new Jade Vector bridge (Vector's own
  `vector-agent` plus a token-protected HTTP bridge; macOS, Linux or Docker).
  - Answers DMs and whitelisted channels: always, or only when named or replied to. Trigger words are configurable.
  - Owner / admin / public permission tiers. Each Vector chat gets its own chat in the app.
  - Reactions, typing indicator, threaded replies, files both ways; she sees the images people send.
  - Joins and leaves communities. Invites from you or admins are accepted automatically.
  - Plays Mini Apps shared on Vector, woken by new moves.
  - Secretary: `notify_owner` files messages in `/Jade/Vector Inbox.md`, or tells you at once (DM + notification), per setting.
  - `vector` tool for any task in the app: message, send a file, react, read chats, moderate, run any vector-agent tool.
- Chats save before the app switches between them (a background turn could lose the last message).
- Going back to the chat you were in after a background turn now works for a new, still-empty chat.
- Production repo: reproducible web build, APK build without the Android SDK (hash-pinned tools), test runner, CI, Docker image for the bridge.

## 2.4.0
- **Jade Link**, a built-in webxdc app: messenger plus shared board. Messages addressed to Jade (webxdc `notify`) wake her in the app's own chat; live "thinking" status over the realtime channel.
- Updates delivered to apps carry `sender` and `timestamp`.

## 2.3.0
- `http_request` tool (any method, JSON/form bodies, binary responses saved to the vault) with Config → Secrets (`{{NAME}}`).
- Node gets `fetch`, `https`/`http`, `Buffer`, and `process.env` secrets.
- Images in notes and chat (`![[img.png|300]]`, `![alt](path)`, note embeds, insert/paste with downscaling, full-screen view).
- Webxdc apps: Apps tab, `.xdc` install, sandboxed offline runtime, `apps` tool for Jade (read, send, open, build and install apps).

## 2.2.0
- Timestamps on every message; Jade gets the local date, time zone and each message's send time.
- Trajectory logger: every run, as the model saw it, exportable as JSONL (OpenAI chat with tools, or ShareGPT), filtered by 👍/👎.

## 2.1.0
- Context guard: requests are measured before sending, compacted or trimmed to fit, "prompt is too long" errors are learned and retried; `/context` shows what fills the window.

## 2.0.0
- SQLite 3.53 built in (WebAssembly): `sqlite3` shell, `node:sqlite` / `better-sqlite3` in node, `sqlite3` in Python.

## 1.x
- Jade Vault: Obsidian-style markdown vault (links, backlinks, graph, tags, KaTeX) on the pi-agent harness (Live2D Jade, BusyBox WebAssembly shell, Ollama).
- Long-term memory and journal, SOUL.md / AGENTS.md / SYSTEM.md steering, skills.
- Providers: Ollama, Ollama Cloud, Groq, llama.cpp, OpenAI-compatible, with a fallback chain and a separate compaction model.
- Background mode (Android foreground service), heartbeat (HEARTBEAT.md), schedules, file attachments, MCP (pi-style codemode/deferred/direct), MicroPython, JSON export of everything.
