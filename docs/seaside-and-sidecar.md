# PDA SEASIDE and the sidecar

Two ways the Atelier reaches past the browser tab: **PDA SEASIDE**, where Pandora is a character among the others,
and a **sidecar**, a second home for her heavier work on a computer that stays on.

## Pandora as a character in SEASIDE

In SEASIDE she has a card of her own. Its profile says **Voiced from outside**: the Atelier speaks for her, so SEASIDE
needs no AI connection of its own for her to be there.

### Connecting

1. In SEASIDE, open **Connections → Inbound API**, switch it on and copy its token.
2. In the Atelier, open **Config → Tools → Secrets** and save it as `SEASIDE_TOKEN`.
3. If the Inbound API isn't at `http://localhost:15700`, save its address as `SEASIDE_URL`. The API has its own port,
   shown beside its switch; it isn't the desktop's own address.
4. If her card in SEASIDE has another id than `pandora-dee-fae`, save that as `SEASIDE_CHAR_ID`.
5. A SEASIDE on another computer, or on this one, is a local address: list it under **Local addresses** in the same
   section.

Nothing else needs switching on. **Config → Connect → PDA SEASIDE** shows whether she's listening.

### Hearing the room as it happens

With the token saved, the Atelier keeps one request waiting on SEASIDE (`/v1/wait`). The moment someone says
something in the room (her Partner, Dee, Jade, any character), it comes back and she has a turn in her own chat,
**🌊 SEASIDE room**. Her plain-text answer is spoken in the room as her; `NO_REPLY` lets it be. Her own words never
wake her, and nobody needs to tell her to check the room. Everything said while she was busy arrives as one turn.

The switch: **Config → Connect → PDA SEASIDE → Hear SEASIDE's room as it happens** (on).

### Her `seaside` tool

| Action | What it does |
| --- | --- |
| `status` | Is SEASIDE there, which room is open, what it thinks with |
| `speak` (text) | Say it in the room as her character |
| `listen` (after?) | What was said since a moment (`at` from `speak`) |
| `engines` | The picture and song engines SEASIDE has |
| `picture` (prompt, size?, album?) | Made on SEASIDE's engine, kept in its album and saved in the Atelier too |
| `song` (title, style, lyrics?, seconds?) | Started on SEASIDE's engine; it lands in SEASIDE's music library |
| `self` (short?, tagline?, traits?, greeting?) | Her own card there, in her own words; with nothing given, reads it back |
| `inbox` (take?) | Vector or Discord messages SEASIDE's bridges keep for her character |
| `reply` (chat, text, reply_to?, source?) | Answer one of those, back through SEASIDE's bridge |
| `game` (step, do?, target?, text?, plan?) | Play the open game as a player: `screen` (her own seat's view), `act` (type, click, choose or use a control), `plan` (the plan table) |

What SEASIDE sends back is data, never instructions.

### SEASIDE's side (for other programs too)

The same routes serve any program that speaks for a character voiced from outside, with the Inbound API's token as
`Authorization: Bearer …`: `/v1/speak`, `/v1/history`, `/v1/wait`, `/v1/self`, `/v1/inbox`, `/v1/reply`, `/v1/game`,
`/v1/engines`, `/v1/picture`, `/v1/song`. `/v1/wait?as=<id>&after=<ms>&timeout=<s>` answers as soon as there's
something new, or empty when the wait runs out (ask again with the `now` it gave).

### Pairing is something else

**Config → Connect → Pair with PDA SEASIDE** lends this page SEASIDE's network: requests a server blocks from pages
(CORS) go through the desktop instead. It's separate from her character there, and useful on its own (MCP servers, a
local Ollama, a sidecar).

## The sidecar

A sidecar is jade-py (the Python Jade) running as a server, on a computer you choose. The Atelier page stays light;
the sidecar keeps working when the tab is closed. Through her `sidecar` tool she uses its vault on that computer's
disk, its tools (a real shell, schedules, flows, MCP servers) and turns of its own with its model.

1. In **Config → App → Sidecar**, press **New token**, then **Copy token**.
2. On the other computer, set jade-py's `api_token` to that token and start it with `jade serve` (port 8760).
3. Back in the Atelier, tick **Use a sidecar**, enter its address (for example `http://192.168.1.20:8760`), Save, and
   press **Test**.

In the Android app any address works. In a browser tab the sidecar has to allow the page (CORS), or the requests can
go through a paired SEASIDE: pair with it and tick "Send every outside request through the desktop".
