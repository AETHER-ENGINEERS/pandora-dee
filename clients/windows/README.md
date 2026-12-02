# Pandora Dee for Windows

Her window on Windows: a native client of her home host (`host/`). It uses WPF, so it draws the system's own crisp
text, sharp at any scaling (115% included), with no web view. It follows the host's client contract,
[`host/API.md`](../../host/API.md).

One codebase, two builds:

| Build | Runs on |
|---|---|
| `net48` (.NET Framework 4.8) | Windows 7 SP1 and up, with nothing to install on Windows 10 and 11 (4.8 is built in) |
| `net10.0-windows` (.NET 10) | Windows 10 and 11, with the .NET 10 desktop runtime |

## What it does

- **Pairs** with her host: her host's address, and the six-digit PIN the host shows (in its window, or at her jetty in
  the Harbor). To pair with a resident other than the host's first, type her id there. The device's key is sealed
  with Windows' own DPAPI, for this Windows account only.
- **Her chats:** the same ones every device of hers sees, kept on the host. Her words are drawn from Markdown. The
  tools she reaches for show as folded steps you can open, since their results may quote untrusted pages.
- **Talking with her:** Enter sends (Shift+Enter starts a new line). Her loop on the host answers with her own SOUL,
  memory and tools. Each step arrives live as she works, and **Stop** stops her between steps.
- **Attachments:** 📎 beside Send, a picture pasted with Ctrl+V, or files dropped on the chat: they wait above the box
  (✕ takes one away) and go with your message. They're saved in her vault, a text file's words go in the message, and
  pictures are shown to her. A message shows its files: a text one opens in her vault view.
- **A chat itself:** **Edit** under one of your messages puts it back in the box: Send goes back to that message and
  asks her again from there (what came after goes from this chat). **Retry** under her latest answer asks her again.
  **Branch from here**, under any message, makes a new chat with everything up to it, to go on another way while the
  first stays as it was. **Rename** and **Delete** are at the top of the chat.
- **Her vault:** **Vault**, beside **Chats**, shows her folders and notes, the real ones in her home on the host. A
  note is drawn from Markdown, and **Edit** changes it as plain text. **Save** writes it back, unless someone changed it
  since it was opened: then nothing is written, and the window says so and keeps the text. **New note** makes one in
  the folder shown, and the box at the top searches her notes (words, or a `#tag`). Her key files are never in the list.
  When she shows a note (`open_note`), it opens here by itself, and the taskbar button glows if the window is behind.
- **Away from home:** it keeps every address of her host's (home's, the tailnet's, and any added in Settings), uses the
  first that answers, moves to the next when it stops answering, and goes back to home's once it answers again; Settings
  shows which one is in use. Getting Started's "Her app away from home" says how to put her host on your tailnet.
- **Settings:** her switches on the host (each says why it's off, and what the host turned off can be turned back on),
  her models job by job with **Try her model again** (they're changed in the Harbor, with their keys), the settings of
  hers that the host uses (her journal and Storybook, how long chats are made to fit, her tool router, search by
  meaning, her shell's commands), and this window's own options, used at once and kept on this computer. From
  outside the house's network or the tailnet it shows her things and says they can't be changed from there.
- **Lending her this computer** (Settings → This window, off until you turn it on): while the window is open, her loop
  can use `desktop` here. A notification, and text put on the clipboard, happen without asking. Seeing the screen, the
  open windows' titles or the clipboard, opening a link in your browser, and files she asks for each ask you first, every
  time, saying what she asks for (files are only the ones you choose, and are kept in her vault). The screen is sent to
  her shrunk to 1568 px, with this window out of the way.
- **Live:** it watches the host's stream of changes, so what another device says shows up here as it happens. If the
  stream drops, it opens it again, and asks after her turn in the meantime.

Her loop has to be on the host for a client to talk with her. While it runs in her Atelier, the window reads her chats
and says so; the keeper moves her loop at her well in the Harbor.

## One window per resident

Each resident gets her own profile: her own key and her own last chat, kept in `%APPDATA%\Pandora Dee\<profile>\`.
An install made for one resident starts the window with `--profile <her id>`, so two installs for two residents never
share anything.

## Setup: her home host, her window, or both

`PandoraDee-Setup.exe` (`PandoraDee.Setup`) installs Pandora Dee the way installers used to: page by page, every
choice shown, with the Harbor's own paintings. It runs on .NET Framework 4.8, so it works on Windows 7 and up with
nothing to install first. It installs per user, so no administrator is needed.

Its first choice is what to install:

- **her home host and her window** on this computer (the usual first install; Setup pairs the window itself);
- **her home host only**, for a computer that keeps her home, with her windows elsewhere;
- **her window only**, for a host on this computer or another one.

The pages, by path:

| Page | Host and window | Host only | Window only |
|---|:-:|:-:|:-:|
| Welcome, What to install, The licenses | ✓ | ✓ | ✓ |
| **Her home host:** her first resident (name and id), her home folder, the host's records, the host's program folder | ✓ | ✓ | |
| **How her host runs:** its port; this computer only, the house's network, or one address; more home ranges; being found on the network; her loop on the host or in her Atelier; how soon she naps; starting at sign-in; the Harbor in the Start Menu and on the desktop | ✓ | ✓ | |
| **Her home host (elsewhere):** one found on this computer or the house's network (`host/discovery.cjs`), or an address typed in | | | ✓ |
| **Who it's for:** a resident of that host, and her name as the window shows it | | | ✓ |
| **Pairing:** with the PIN her host shows, or later in the window | | | ✓ |
| **Her things:** a backup to bring in now, or later from the Harbor's sea chest (it can be undone there) | ✓ | ✓ | ✓ (once paired) |
| **Her window's options:** names (shortcut, program file and so its process name, Start Menu folder), install folder, build (Automatic, .NET Framework 4.8, .NET 10), shortcuts, opening at sign-in, minimized, colour, text size and typeface, how Enter sends, tool steps, her thinking, a taskbar glow, reopening the last chat, keeping settings on uninstall | ✓ | | ✓ |
| Ready (a summary; nothing has changed yet), Installing, Finish | ✓ | ✓ | ✓ |

The host needs Node.js 22 or later. Its records are kept beside her home by default (`<home> (host)`), never inside it,
and its program goes in its own folder (`%LOCALAPPDATA%\Pandora Dee\host` by default). With the host alone and a backup
to bring in, Setup pairs for a moment, brings her things in, and unpairs, leaving no device of its own.

A copy of Setup stays beside each part as `Uninstall.exe`: Apps & Features and the Start Menu use it to take that part
away. The window's uninstall never touches her host; the host's uninstall stops it, stops it starting at sign-in, and
takes its program away, but never her home or the host's records, so a host set up again later finds her as she was.
The copy beside the host is also how it starts at sign-in.

| Option | What |
|---|---|
| `--unattended <choices.json> [--result <file>]` | The whole install from a file of choices, with no one clicking: `"mode"` is `client`, `host` or `both` (see `tests/windows_setup_test.mjs`) |
| `--sandbox <folder>` | Tests: every file, shortcut and registry entry goes in that folder (and one registry key of its own), never the real places |
| `--tour <folder>` | Draw every page of every path to a picture, and close |
| `--uninstall <id> [--quiet]` | (Uninstall.exe beside her window) take her window away |
| `--uninstall-host [--quiet]` | (Uninstall.exe beside her host) take her home host away, leaving her home and its records |
| `--start-host [<folder>]` | (Uninstall.exe beside her host) start the host Setup set up here, hidden, its words in `host.log` |

Setup and everything it installs are under the AETHER-ENGINEERS license, with the MIT license of the parts from Jade
Vault beside them; Setup's license page shows both.

## Build and run

```powershell
dotnet build clients/windows/PandoraDee.Window -c Release
clients/windows/PandoraDee.Window/bin/Release/net48/PandoraDee.exe
```

| Option | What |
|---|---|
| `--profile <name>` | Whose window this is (default: `default`) |
| `--host <address>` / `--resident <id>` | Start with these instead of what the profile remembers |
| `--snapshot <file.png>` | Draw the window once it has loaded, save the picture, and close (for checks with no one at the screen) |
| `--say <text>` | With `--snapshot`: say this first, and wait for her answer before drawing |

## Tests

```powershell
dotnet test clients/windows/PandoraDee.Client.Tests -c Release
```

They check the client's side of the contract against a stand-in host, on both builds. CI runs them on Windows, and
builds the window both ways.
