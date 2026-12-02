# Vector messenger integration

**Pandora Dee 2.30.1** · [Documentation index](README-docs.md)

With a home host, the host runs her Vector bridge itself, on Windows, Linux or macOS, with nothing but Node: the bridge is built on Lucky's [vector-sdk-js](https://github.com/lucky-edgelord/vector-sdk-js), whose prebuilt addon carries the Vector Rust SDK. Light it at the Harbor's campfire, or on `/host/` → Bridges ("the host runs it itself"); [Getting started](getting-started.md#5-her-messengers) and the [host's README](../host/README.md#the-host-is-her-bridge) say more. The rest of this page is the older way, still there for her Atelier on its own and anyone using it.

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
4. Optionally configure admin and channel whitelists, DM policy, trigger rules/words, polling, and secretary notifications.
5. Enable the integration; copy Pandora's npub and send a test DM from your Partner account.
6. Keep Pandora Dee running. On Android, use Config's Background mode as appropriate.

On a phone, the bridge URL is the computer's LAN/VPN address, not `localhost`. For browser clients, consider CORS and HTTPS mixed content.

## Digest mode

**In channels she answers** has three choices: *When named or replied to*, *Every message*, and in between, *When
named, and a digest of the rest*. In digest mode:

- Being named, replied to, or a trigger word, and DMs, are answered right away, as always.
- Every other message in a channel she's in waits. Every **Digest every … minutes** (30 unless set, at least 5), or
  sooner once 40 are waiting, they come to her as one turn, each with who said it. She answers once, briefly, as one
  message to the channel, or lets it pass (`NO_REPLY`).
- When someone names her, what was waiting in that channel comes along as the conversation it's part of, with the
  message that named her marked, so she answers with the thread in view.

A digest turn runs with public permissions. Waiting messages live in memory: a reload drops them.

## Identity and permissions

The bridge creates a bot key at `~/.pandora-vector/nsec` (Docker: `/data/nsec`, mode 600). Use a dedicated bot account, not your personal key. To use an existing bot, supply `VECTOR_NSEC` or the stored key before first start. Whoever possesses the key can act as the bot; back it up securely.

| Caller | Permissions |
| --- | --- |
| Partner | Full Pandora tool access |
| Whitelisted admin | Vector administrative/messaging powers, web search and `web_fetch`, saving shared files; no vault tools |
| Public user | Conversation-scoped chat/reactions/Mini Apps, Partner notification, web search and `web_fetch`, saving files shared in that chat; no notes, memory, shell, HTTP, or MCP |

Tools are filtered before prompting and checked again at execution. Non-Partner prompts exclude ordinary private vault/memory context, but include SOUL persona text. Keep private facts out of persona text. Still review outgoing behavior: role enforcement cannot guarantee sensible model-generated speech.

With people other than the Partner:
- **`web_fetch` reads the open internet only.** Through the reader service in the browser, or through her home host with home and tailnet addresses refused. A link from someone else can't look around the house.
- **Files shared in that chat can be saved,** up to 8 MB each, and only into `/attachments/vector/<date>/`, never a path the other person names.
- **Text, markdown, code, data, PDFs and Mini Apps people send come into her turn as their contents,** up to 8 MB per file and 30,000 characters each.
- **Each turn there tells her she's the same her as in her Atelier,** and which tools she has in that chat.

In a branch that belongs to a Vector chat, what the Partner types in the Atelier reaches her labelled as coming from her Atelier: her answer stays there unless she sends it with her `vector` tool. Messages from Vector keep their own header, and her answer to them goes back to that chat.

## Run alongside Discord

[Discord](discord.md) and Vector can both be enabled. Each has its own bridge URL/token, messenger sessions, and incoming queue. Their queues coordinate busy checks and wake one another so Pandora handles **one agent conversation at a time**, not parallel model turns. Connected bridges also participate in Android background-mode decisions.

The `notify_owner` tool routes messages from Discord chats to `/Pandora/Discord Inbox.md`; Vector chats use `/Pandora/Vector Inbox.md`. Configure the notification policy separately for each connector. Discord defaults to port 8788; Vector defaults to 8787.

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
