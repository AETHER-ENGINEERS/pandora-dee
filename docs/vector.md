# Vector messenger integration

**Pandora Dee 2.10.18** · [Documentation index](README-docs.md)

Pandora's model and permissions remain in the app. A separate always-on computer runs a Python HTTP bridge and Vector's patched `vector-agent`, which maintains the messenger identity and receives events. The bridge does not independently run Pandora's brain.

```text
Jade Vault app → HTTP(S) + bearer token → Jade Vector bridge
                                           → vector-agent → Vector network
```

## Install the bridge

On macOS/Linux, from the repository:

```sh
cd pandora-vector
./setup.sh
```

The setup script fetches the targeted Vector revision, applies the patch, builds the Rust agent, and configures launchd or a systemd user service. It can install missing prerequisites; review the script before running it. `./setup.sh --no-service` builds without registering a service; `./setup.sh --uninstall` removes the service but keeps key/data.

Docker alternative:

```sh
cd pandora-vector
docker compose up -d --build
docker compose logs
```

Read the printed Bridge URL/token privately. Docker uses the `jade-vector-data` volume. Do not publish logs containing credentials.

## Connect Pandora Dee

1. Open **Config → Connect → Vector messenger**.
2. Enter the bridge URL reachable from this device and its bearer token.
3. Set your own Vector **npub** as Partner. This determines who has full agent permissions.
4. Optionally configure the admin whitelist, DM policy, trigger rules/words, polling, and secretary notifications. By default she hears every channel of every community she's in ("Hear every channel of every community she's in"), including one joined from another device: no channel whitelist to keep. Turn that off to have her hear only the channels on her channel whitelist; then a message from a channel not on it leaves one inbox line per channel (at most every six hours) instead of being dropped without a trace.
5. Enable the integration; copy Pandora's npub and send a test DM from your Partner account.
6. Keep Pandora Dee running. On Android, use Config's Background mode as appropriate.

On a phone, the bridge URL is the computer's LAN/VPN address, not `localhost`. For browser clients, consider CORS and HTTPS mixed content.

## What she can do while others are talking

With her Partner she always has every tool. With anyone else, two settings in Config → Vector messenger decide, for Discord too:

- **When others are talking in a community, she has:** *chat tools only* (the default: messages, reactions, Mini Apps, web search, letters and notify_partner) or *all her tools*. With all her tools she can read and write in the Atelier, run code, message other chats and use every Vector action, including moderation where she has the rights. She's told who is talking, that she needs no approval, and to keep your private life and any keys out of the channel. That part is her judgment: turn it on for communities you trust. Keys and home addresses are always removed from what she posts. The same applies in direct messages from your listed admins.
- **Direct messages** are open to anyone. Whoever writes to her can share files and media: she saves what they send, works on it and sends files back, in `/Shared/<name>-<end of their id>`. In those chats `read`, `write`, `edit`, `download` and `send_file` reach only that folder, so nothing in a message, a file or a link can get at the rest of your Atelier.
- **People she has all her tools with in direct messages:** npubs or Discord user ids, one per line, for what reaches further: running code, the Atelier's own notes and files, other chats. When helping someone would need that, she asks you what you think. You can fill in the list or tell her. Nobody can have themselves added by asking her.

## How a channel reaches her

*In channels she answers* sets what she hears everywhere, and she can change it for a single room:

- **When named or replied to:** only what's for her, with what was said in that room in the ten minutes before (`before`).
- **When named, and a digest of the rest:** the rest waits and comes as one turn, every 30 minutes (*Digest every*) or once 40 messages are waiting.
- **Everything, once it goes quiet:** each stretch of conversation as one turn, when the room has been quiet for 20 seconds with nobody typing, or after 90 seconds in a room that never pauses.

Whatever the setting, being named, replied to or written to directly reaches her after about 5 quiet seconds, so the rest of someone's thought comes with it, together with what was already waiting in that room. While she's answering one chat, the others keep gathering.

She sets her own timers with `action=pace` in the `vector` and `discord` tools: `listen` (named, digest or all), `quiet`, `max` and `named` (how soon what's for her arrives) in seconds, `every` in minutes for a digest, and `reset`. Ask her for the pace of a room, or tell her what you'd like it to be.

She waits for typing, and reads edits and deletions made in the meantime, when the bridge reports them. For Vector that takes a `vector-agent` built with the patch on `main` (`get_new_events` with `typing`); the Discord bridge in this release has it. Without them the quiet time does the work.

When she decides to leave something, nothing is posted. If the reason is worth remembering she keeps it in `/Pandora/Quiet notes.md`.

## When she wants your thoughts

She sends you a direct message on the messenger where it came up, and asks the way a friend would. Answer her in the same direct message.

Until it's settled, the question comes back to her, once a day unless she chooses otherwise, as a turn of her own. She can nudge you again in her own words, get on with something she's working on, or let it wait. There's no last time: it comes round for as long as it's open. What's open is in `/Pandora/Asks.json`, so it's in your backups.

Messages she passes on to you are direct messages too; the inbox note only gets one if the DM can't be sent. Choose "Go to the inbox" under *Messages for you* if you'd rather have them there. Items that only went to an inbox are shown to her every day while they're unticked, so she can bring them up.

## Identity and permissions

The bridge creates a bot key at `~/.pandora-vector/nsec` (Docker: `/data/nsec`, mode 600). Use a dedicated bot account, not your personal key. To use an existing bot, supply `VECTOR_NSEC` or the stored key before first start. Whoever possesses the key can act as the bot; back it up securely.

| Caller | Permissions |
| --- | --- |
| Partner | Full Pandora tool access |
| Whitelisted admin | Vector administrative/messaging powers and web search, no vault tools |
| Public user | Conversation-scoped chat/reactions/Mini Apps, Partner notification, web search; no notes, memory, files, shell, HTTP, or MCP |

Tools are filtered before prompting and checked again at execution. Non-Partner prompts exclude ordinary private vault/memory context, but include SOUL persona text. Keep private facts out of persona text. Still review outgoing behavior: role enforcement cannot guarantee sensible model-generated speech.

## Run alongside Discord

[Discord](discord.md) and Vector can both be enabled. Each has its own bridge URL/token, messenger sessions, and incoming queue. Their queues coordinate busy checks and wake one another so Pandora handles **one agent conversation at a time**, not parallel model turns. Connected bridges also participate in Android background-mode decisions.

The `notify_partner` tool routes messages from Discord chats to `/Pandora/Discord Inbox.md`; Vector chats use `/Pandora/Vector Inbox.md`. Configure the notification policy separately for each connector. Discord defaults to port 8788; Vector defaults to 8787.

## Bridge settings

| Setting | Default/use |
| --- | --- |
| `--host` / `JADE_VECTOR_HOST` | `0.0.0.0`; use `127.0.0.1` for local-only access |
| `--port` / `JADE_VECTOR_PORT` | 8787 |
| `--tls-cert`, `--tls-key` | Enable HTTPS |
| `--allow-origin` | Defaults to `*`; token authentication still required |
| `--new-token` | Rotate the bridge token; update the app afterwards |
| `--print-token` | Print current token and exit; keep output private |
| `JADE_VECTOR_HOME` | State directory, default `~/.jade-vector` |
| `VECTOR_LOG` | Agent logging level, default `warn` |

The Android inbound API also defaults to 8787, but is a **different service**, usually on a different device. URLs/tokens are not interchangeable.

Use trusted LAN, Tailscale, or WireGuard connectivity. Plain HTTP is not encrypted; do not port-forward the bridge to the internet. Back up bridge identity/state separately from Jade Vault exports. For detailed setup and a fake-agent test command, see [pandora-vector/README.md](../pandora-vector/README.md).

## Catching up after being away

If she has been away (the app closed, the phone asleep, a session used up, a lost connection), the bridge hands her everything that piled up at once. A pile of more than 8 messages after an absence (the first check after the app opens, or after a gap longer than the away time) is held as read-only history instead of coming in as turns, and nothing is answered for it. After an absence a single message dated older than the away time is held too; on normal checks nothing is held for its date. She reads it with her `backlog` tool: `digest` for one entry per chat (direct messages and mentions first), `load` for a chat 50 messages at a time (a big chat says its size first; `rest` goes on), `note` for a catch-up note in the vault at `/Catch-up/`, `skip` to drop a chat. Dense posts (very long, code blocks, long posts in a row) are never loaded into the chat; they go to the note. The same guard covers Discord. Settings → Vector → catching up after being away sets the size of a pile (0 turns it off) and how long a gap counts as away. Only her own chats have the tool.

When a Discord server is mirrored into Vector by a bridge, the same message can be held twice, once on each side. A Vector sender that posts three or more messages starting with a bold name line is taken for the bridge, and the digest labels those messages ("relayed by the bridge, probably also in the Discord channel; reply on Vector: it goes back to Discord") and, on the Discord side, "also on Vector; reply there". The relayed copies don't count towards the size pause. Nothing is hidden or merged, and a Discord channel with no copy on Vector, or a Vector-only channel, gets no label.

**Servers mirrored on Vector.** If a bridge mirrors a Discord server into Vector, list the server under Discord → "Servers mirrored on Vector": a name or id, optionally paired with its Vector community as `Server name = Community name` (names may have spaces; entries are separated by commas or new lines; never a channel). You can pick the server and the community from the ones she has already seen. The mirror switches itself on only when it is safe: Vector is connected, a community is known (named, or learned from the first relayed copy), and she is a member of it (if "Hear every channel of every community she's in" is off, her Vector channel whitelist must also have it, by its id or by a one-word name; a name with spaces can only be listed by id). Until then she keeps hearing the server on Discord as usual, so there is no deaf gap, and the state is shown under the setting per server ("Active", or why it is waiting). Once active, its group messages are ignored on Discord, her Partner's too, and she hears and answers them on Vector, where the bridge carries her reply back; DMs and other servers are unchanged. With a community known (named, or learned from the first relayed copy), only that community's messages count as the copy of a Discord message, a bridge account is trusted only there, and a channel of that community with no Discord twin is simply a Vector channel. A Vector message from a bridge account is shown under the real author's name, marked "(bridged)": name the account under "Bridge accounts", or it is learned from three posts that begin with a bold name line. This only changes the displayed name: the sender's role stays the bridge account's limited one, and another person's bold line is plain text. If a Discord message's copy doesn't appear on Vector within about 45 seconds, one inbox line says so (at most one in a quarter hour, and a late copy drops it).