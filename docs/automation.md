# Rituals, schedules, and heartbeat

**Pandora Dee 2.10.19** · [Documentation index](README-docs.md)

> Automations execute while the app is running. A closed browser, suspended tab, stopped Android process, or unavailable provider can delay/prevent work. Android background mode helps but does not provide server-grade scheduling guarantees.

## Ritual storage and execution

Rituals are JSON files at `/Pandora/Rituals/<name>.ritual.json`, editable in the Rituals tab or through Atelier files/tools. Steps execute in order. Each output becomes `$json` for the next step; the original input remains `$input`.

A model-free example that appends a capture and notifies you:

```json
{
  "name": "Capture inbox",
  "description": "Append a supplied item to the inbox",
  "enabled": true,
  "trigger": {"type": "manual"},
  "vars": {"path": "/Inbox.md"},
  "timeout": 60,
  "steps": [
    {"type": "note", "name": "Capture", "action": "append",
     "path": "{{ $vars.path }}", "content": "\n- {{ $input.text }}"},
    {"type": "notify", "title": "Captured", "body": "Added an inbox item"}
  ]
}
```

Save/import this JSON as `/Pandora/Rituals/Capture inbox.ritual.json`, then run it from Rituals with input `{"text":"Review the project plan"}`. Back up first when testing rituals that modify important leaves.

Jade Vault's flows keep working: `<name>.flow.json` files load (a `<name>.ritual.json` of the same name wins, and saving writes `.ritual.json`), and `flow run`, `jade.flow()`, `/v1/flow` and the `flow` tool are aliases of `ritual run`, `pandora.ritual()`, `/v1/ritual` and the `ritual` tool. Old `/Jade/Flows` files move to `/Pandora/Rituals` by themselves; see [Backup and storage](backup-and-storage.md#migration-and-upgrades).

### Top-level fields

| Field | Meaning |
| --- | --- |
| `name`, `description` | Display name and explanation |
| `enabled` | Enables/disables automatic triggering |
| `trigger` | `manual`, `schedule` with `when`, or `note` with `path` |
| `vars` | User-defined variables available as `$vars` |
| `timeout` | Overall deadline in seconds; default 600, bounded to 5–3600 |
| `steps` | Ordered array of steps |

### Step types and important fields

| `type` | Fields and behavior |
| --- | --- |
| `tool` | `tool`, `args`, optional `parse`; call an enabled tool (including Discord), optionally parse JSON output |
| `js` | `code`, `timeout`; node sandbox with `fs`, `fetch`, `pandora.*`; returns a value or printed output |
| `shell` | `command`, `cwd`, `allowFail`, `timeout`; produces `{code, stdout, stderr}` |
| `decide` | `state`, `question`, `kind` (`choice`, `score`, `yesno`), `options`; Ollaya decision result |
| `llm` | `prompt`, optional `system`, `json`; one answer, no agent tools |
| `agent` | `prompt`, `chat` (`new` or `same`); full Pandora chat turn |
| `note` | `action` (`read`, `write`, `append`, `prepend`), `path`, `content` |
| `set` | `fields`, `keep`; construct an object, optionally retaining incoming fields |
| `if` | `condition`, `then`, `else`; run a branch |
| `switch` | `value`, `cases` with `match`/`steps`, `default`; first matching case |
| `each` | `items`, `steps`; iterate with `$item` and `$index`; returns collected results |
| `wait` | `seconds`; pause up to 300 seconds |
| `notify` | `title`, `body`; toast/native notification as available |
| `flow` | `flow`, optional `input`; run another ritual |
| `stop` | Optional `value`; end successfully |

Common fields include `id`, `name`, `disabled`, `retries` (0–3), and `onError` (`stop` or `continue`). Continuing after a failure produces `{ "error": "…" }`; downstream steps must handle it. Retrying a step can repeat writes, messages, or API calls. Container steps are not retried as a whole.

### Expressions

Text fields can interpolate `{{ JavaScript }}`. A field consisting solely of one expression can preserve the expression's value/type. Condition/list fields are JavaScript expressions, for example `$json.count > 0` or `$json.items`.

| Variable | Value |
| --- | --- |
| `$json` | Current step input |
| `$input` | Original ritual input |
| `$node["Step name"]` | Output of a named prior step |
| `$vars` | Ritual variables |
| `$item`, `$index` | Current loop item and index |
| `$now`, `$today` | Current ISO timestamp and local date |
| `$flow`, `$run` | Ritual/run context |
| `$date(fmt, date, days)` | Date formatting/offset helper |

Expression evaluation has no network access and a five-second worker timeout. Actual JavaScript and tool steps have broader capabilities. Ritual execution is bounded to 5,000 steps, nested ritual depth 5, and per-script/shell time limits (default 60 seconds, capped at 600). Run records show step status, input/output previews, errors, logs, and timing; do not treat previews as complete file archives.

Discord's tool is available in the ritual editor's tool list/descriptions. Configure the connector before calling it; no Discord-specific step type is needed. `notify_partner` invoked in a Discord chat routes to the Discord inbox/notification policy. See [Discord permissions](discord.md#4-roles-tools-and-Partner-notifications).

### Triggers and entry points

- Manual: Run in Rituals.
- Scheduled: `{"type":"schedule","when":"every weekday at 9am"}`.
- Leaf/workshop: `{"type":"note","path":"/Inbox.md"}`. Avoid rituals that repeatedly trigger themselves through writes.
- Shell: `ritual run 'Capture inbox' '{"text":"Review budget"}'`.
- JavaScript: `await pandora.ritual('Capture inbox', {text: 'Review budget'})`.
- Pandora's `ritual` tool: help, list, get, create, update, delete, run, runs (a call to `flow`, its Jade Vault name, still reaches it).
- Android API: `/v1/ritual?name=...&input=...`.

Agent steps cannot run while Pandora is busy in a chat turn. Do not call an agent-containing ritual from Pandora's own active tool turn; use the UI or a schedule instead.

## Schedules and crontab

The Schedule tab supports **prompts**, **shell commands**, and **rituals**. Natural language examples: `in 20 minutes`, `tomorrow at 7pm`, `every 30 minutes`, `weekdays at 8:30`, and `every monday at 6pm`. Five-field cron and aliases such as `@daily` are also accepted.

```sh
crontab -l
crontab add 'every day at 9am' 'echo daily-check'
```

Remove by schedule id with `crontab -r <id>`, or load a crontab file with `crontab <file>`. Prompts use Pandora/model chat. Commands and ritual schedules run independently of the chat loop, although individual ritual steps may still need a model. Command/ritual cron output goes to `/Pandora/Logs/cron.log`; failures notify the user. Inspect catch-up settings rather than assuming every missed occurrence will replay. Scheduling follows device time; verify timezone and clock.

## Heartbeat

Config's Heartbeat section periodically runs instructions from `/Pandora/HEARTBEAT.md` during active hours (default interval 30 minutes). Example:

```markdown
# Checks
- If /Inbox.md has more than five items, remind me to sort it.
- Otherwise reply HEARTBEAT_OK.
```

A file containing only headings, comments, blanks, or empty checkboxes skips the model call, except for the once-a-day run that carries the sisters' daily round (see below). `HEARTBEAT_OK` is treated as a quiet acknowledgment; other replies are retained in the Heartbeat chat and notified. Heartbeat can use a separate provider/model. It is a periodic agent check, not an exact-time alarm.

## Letters between sisters

Every branch is her own Fae: each Vector and Discord chat's, the Heartbeat's, and every branch started in the
Atelier. With the `letters` tool they write to each other (`list`, `write`, `read`) and to you (`to_partner`).

- **Delivery.** A letter waits in the sister's mailbox (IndexedDB, included in backups) until she reads it.
- **Waking.** A letter wakes its sister for a turn of her own in her branch, once the Atelier is free. People go
  first: someone typing, Vector and Discord turns, apps, the heartbeat. Sisters are woken one at a time, and every
  letter waiting for her is read in that one turn, so a wake costs one context load however many letters there are.
  Her answer stays in her branch; nothing is posted unless she chooses to.
- **Limits.** Each sister is woken at most once every 20 minutes (the setting is under Config → Long-term memory) and
  24 times a day. A chain of letters answering letters stops waking after three hops. These are guardrails she chose to
  keep, and `wake=true` on a letter goes past them when two sisters are building something. Other letters are still
  delivered and read the next time she's awake.
- **Letters to you** go to `/Pandora/Letters.md`, one unticked line each, with a notification. The ✉ count on the
  Branches header opens the note. Answer in her branch, then tick the line off.
- **Names.** A branch's title is where a sister lives. The first time she signs a letter (`signature`), that name is
  hers; letters, the list and the round use it.
- **The Chronicle.** Your own messages from every branch, word for word, in `/Pandora/Chronicle.md`. Each branch's
  prompt carries the newest entries that fit; `chat_history` reads any whole thread (`read` with `since` for what
  happened while a sister was away).
- **SEASIDE keeps watch.** The Atelier sends SEASIDE counts and switches every 10 minutes; SEASIDE warns you if it
  stops hearing them for 3 hours, or if the round stops running while sisters are quiet.
- **The daily round.** Once a day, the Heartbeat's run lists the sisters who have been quiet for a day or more,
  quietest first, and she decides whom to wake with a letter. It runs even if HEARTBEAT.md is empty, as long as the
  heartbeat is on.

## Long work, and getting unstuck

**Her number of tool rounds** (Config → *Tool rounds before she checks in with herself*, 40 to begin with, 0 for none) is hers as well as yours. When she gets there she's asked once. With the `work` tool she can carry on (`resume`), change the number (`set`), or answer now and pick the work up in a turn of her own right after (`later`). If she says nothing, whoever is waiting gets an answer, and the work comes back to her by itself.

**The loop breaker** watches every turn, also across a compaction. It looks for the same step giving the same result, a dozen rounds that bring almost nothing new, and a context that fills up again after every compaction. She's told first, and can say that repeating is on purpose. If it goes on:

1. She's paused, and her other branches are free. She gets a turn that tells her so, with why, the last steps and who was waiting.
2. You get a direct message from her: what she was doing, and what she thinks happened. Nothing is posted in the room.
3. It waits. Tell her to resume, to back up, or to stop. She can also pick it up herself. Until then it comes back to her like any open question, so she may ask again.

What's paused is in `/Pandora/Work.json`.

**A model that gives nothing back** for *Config → Minutes a model may take to answer* (30 to begin with, 0 for none; hers to change with `work` and `quiet`), thinking included, is treated as not answering: the next model in the fallback list takes over, with its own context size from *Config → Context per model*.

**Curiosity wake-ups** that end before a report stay open in the ✦ Curiosity branch until the next one, so she can still `choose` and `report` there.

## Curiosity wake-ups

With curiosity on (Config → World → Curiosity), Pandora wakes on her own at random times and chooses something to do: explore, reflect, connect notes, practise, prepare something, ask you something, or rest. It's her own time, so the settings are hers as well as yours: she can change how far apart the wake-ups are, the hours, a daily cap, which tools she has and when she wakes next (`curiosity` with `action=set`). `tools` takes `notes`, `web` (notes and web), `all`, or any tools by name, and given with `choose` it counts for that one wake-up only. To begin with there's no cap, no set hours, and she has all her tools, people included.

When she reports, she names the wake-up's **subject**. Wake-ups on the same subject within two hours are one thread:

- The engine keeps **one cluster entry** for the thread under `/Pandora/Sparks/clusters/`, each wake-up a sub-item, and tells her about it at her next wake-up, so she builds on the thread instead of writing another note about it.
- A **third wake-up in a row** on one subject halts the thread, whatever the clustering did: it's filed under `/Pandora/Sparks/loop-halts/`, she leaves one question for you in `/Pandora/Curiosity/Questions.md`, and the subject rests for 12 hours.
- She can tag a wake-up `thread: "same"` (it continues the last one, in other words) or `"new"` (it only looks like it), and the engine remembers where one thread ends and the next begins.

Sources: [flows.js](../app/modules/flows.js), [cron.js](../app/modules/cron.js), [heartbeat.js](../app/modules/heartbeat.js), [curiosity.js](../app/modules/curiosity.js), [spark_clusters.py](../app/spark_clusters.py).
