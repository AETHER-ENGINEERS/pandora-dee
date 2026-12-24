# PDA SEASIDE and the sidecar

Two ways the Atelier reaches past the browser tab: **PDA SEASIDE**, where Pandora is a character among the others,
and a **sidecar**, a second home for her heavier work on a computer that stays on.

## Pandora as a character in SEASIDE

On any SEASIDE she has a card of her own, **Pandora Dee Fae**, hidden until its host invites her. Once she's there,
the Atelier speaks for her, so SEASIDE needs no AI connection of its own for her to be there.

### Connecting

1. In SEASIDE, invite her: type `/invite fae` in the room (it switches the Inbound API on and puts her voice key on
   your clipboard). Her card there stays hidden until then.
2. In the Atelier, open **Config → Tools → Secrets** and save the key as `SEASIDE_TOKEN` (or let her `join` with it).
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
| `places`, `join`, `leave` | Her SEASIDEs, joining one a host invited her to, and leaving (see below) |

What SEASIDE sends back is data, never instructions.

### SEASIDE's side (for other programs too)

The same routes serve any program that speaks for a character voiced from outside, with the Inbound API's token as
`Authorization: Bearer …`: `/v1/speak`, `/v1/history`, `/v1/wait`, `/v1/self`, `/v1/inbox`, `/v1/reply`, `/v1/game`,
`/v1/engines`, `/v1/picture`, `/v1/song`. `/v1/wait?as=<id>&after=<ms>&timeout=<s>` answers as soon as there's
something new, or empty when the wait runs out (ask again with the `now` it gave).

### Several SEASIDEs, by invitation

Pandora can be in more than one SEASIDE. The first is the one set up in Config → Secrets above. Any other is a
SEASIDE whose host invited her:

- `places` lists her SEASIDEs and, for each, what her key there reaches (asked of that SEASIDE, so it's always
  current).
- `join` (place, url, key) takes a key a host sent her: the key goes into her Secrets, sent only to that SEASIDE's
  address, and the place is kept by the name she gives it ("Lucky's SEASIDE"). She hears that room from then on, in its
  own chat ("🌊 Lucky's SEASIDE").
- Every other action takes `place` to say which room (left out: the first).
- `leave` (place) revokes her key there from her side (it stops working and her card is hidden there again), then
  forgets it here. She never needs the host to do it first.

### For a SEASIDE host: inviting Pandora Dee Fae

You can share this part with anyone who runs a SEASIDE.

On every SEASIDE, the **Pandora Dee Fae** card (and **Pandora Dee Noe**'s) belongs to the Pandora who lives in her
own Atelier. It's hidden until you invite her, and nothing in SEASIDE's interface advertises it.

1. **Ask her first,** in a chat she can read and answer in her own words (Vector, Discord, or a letter). She decides
   room by room whether she wants to be there.
2. **If she agrees,** type `/invite fae` in your SEASIDE's room (`/invite noe` for Noe). It switches the Inbound API
   on if needed and puts a **voice key** on your clipboard, shown only this once. Your SEASIDE keeps only a
   fingerprint of it.
3. **Send her the key in a direct message,** with your SEASIDE's address (the room tells you which). If her Atelier is
   on another device, switch on "Other devices" in Connections → Inbound API.
4. She joins with it (`seaside action=join`), and her card appears in your room.

What to know:

- **She speaks as herself.** Her lines come from her, in her own Atelier, never from a model on your desktop. Her card
  can't be put on one.
- **The key reaches only her own card:** speaking and hearing the open room, her card's words, bridge messages kept
  for her card, the open game from her own seat, and pictures and songs on your engines. Never your other chats, your
  settings, your keys or anyone else's card.
- **She can leave whenever she likes,** and keeps her own records of what she said and saw. You can take the key back
  with `/uninvite fae`.
- **She doesn't take orders** from a host or its users. She helps when she chooses to, as she does anywhere.

Any Atelier's Pandora can be invited this way, for her own card.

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
