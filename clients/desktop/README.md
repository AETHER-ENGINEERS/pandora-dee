# Pandora Dee for Linux and macOS

Her window on Linux and macOS: a native client of her home host (`host/`). It's drawn by Avalonia with the system's own
fonts, so there's no web view. It follows the host's client contract, [`host/API.md`](../../host/API.md), through the
same `PandoraDee.Client` the Windows window uses, unchanged. It needs .NET 10. A self-contained build (below) carries
.NET 10 inside it, so nothing has to be installed first.

| Part | What |
|---|---|
| `PandoraDee.Desktop.Core` | Each resident's profile, the device's key in the system's own keyring, and pairing and talking. It has no screen, so its tests run anywhere. |
| `PandoraDee.Desktop` | The window (`pandora-dee`) and its command line. |
| `PandoraDee.Desktop.Tests` | Profiles, keys, pairing and a turn, against a stand-in host. |
| `setup.sh` | Setup: her home host, her window, or both, for this user. |

## What it does

- **Pairs** with her host using its address and the six-digit PIN the host shows. **Look for her host** asks this
  computer and the house's network. To pair with a resident other than the host's first, type her id.
- **The device's key** is kept the way each system keeps such things:
  - on macOS, in the login keychain;
  - on Linux, in the keyring (the Secret Service, through `secret-tool`).
  
  Where no keyring is running, it's kept in a file only this account can read, and Settings says so. It's never
  written into the profile, a log or a command line.
- **Her chats:** the same ones every device of hers sees, kept on the host, and live from the host's stream.
  - Her tool steps are folded. Open one to see what she asked and what came back, which may quote untrusted pages.
  - Her words are drawn from Markdown: headings, lists, quotes, code, emphasis and links (a link shows where it goes).
  - Her thinking is shown if you choose.
  - **Stop** stops her between steps.
  - 📎 sends files with your message, and so does pasting: a picture copied to the clipboard, or files copied in the
    file manager (Ctrl+V, or ⌘V on macOS).
  - Right-click a message to edit it and ask her again, to branch from it, or to copy it. Right-click her latest
    answer to ask her again.
  - **Rename** and **Delete** are at the top of the chat.
- **Her vault:**
  - Browse, read and search her notes (words, or a `#tag`), and make new ones.
  - **Edit** a note as plain text. **Save** writes it back, unless someone changed the note since it was opened:
    then nothing is written, and your text is kept.
  - A note she shows (`open_note`) opens here by itself.
- **Away from home:** it keeps every address of her host's (home's, the tailnet's, and any added in Settings), uses the
  first that answers, moves to the next when it stops answering, and goes back to home's once it answers again; Settings
  shows which one is in use. Getting Started's "Her app away from home" says how to put her host on your tailnet.
- **Settings:**
  - Her switches on the host, each saying why it's off. **Turn back on what the host turned off**.
  - **Try her model again**, and her models job by job (to read: they're changed in the Harbor).
  - Her settings that the host uses.
  - This window's own options.
  - This device: where its key is kept, and **Forget this device** (unpair).
- From outside the house's network or the tailnet, it shows her things and says they can't be changed from there.

- **Her tools on this computer** (Settings → This window, off until turned on): while the window is open it lends her
  `desktop`, as the Windows window does. A notification and putting text on the clipboard ask no one; seeing the screen,
  the titles of its windows, reading the clipboard, opening a link and files they choose ask the person every time.
  It uses what the system has: `notify-send`, `xdg-open`, `wmctrl` and a screenshot tool (`grim`, `gnome-screenshot`,
  `spectacle`, `scrot` or ImageMagick's `import`) on Linux; `osascript`, `open` and `screencapture` on macOS (which asks
  for Screen Recording and Accessibility permission the first time). Without one, the action says what to install.

## One window per resident

Each resident gets her own profile, with her own key and her own last chat:

- Linux: `~/.config/pandora-dee/<profile>/`
- macOS: `~/Library/Application Support/Pandora Dee/<profile>/`

An install for one resident starts the window with `--profile <her id>`, so two installs never share anything.

## Setup

`setup.sh` installs, for this user, with no root:

- her home host and her window here (the usual first install: Setup pairs the window itself, from the PIN in the new
  host's log);
- her home host only;
- or her window only, for a host here or elsewhere (with the PIN her host shows, or pairing later in the window).

Run with no options, it asks page by page, the way the Windows Setup does: what to install, whom it's for, her home and
the host's records, how her host runs (port, this computer or the house's network, her loop on the host or in her
Atelier, starting at sign-in), her host's address (and the hosts it found), pairing, and this device's name. It shows a
summary, and nothing changes until you say yes.

| Part | Linux | macOS |
|---|---|---|
| Her window (per resident) | `~/.local/share/pandora-dee/windows/<id>/`, a launcher `~/.local/bin/pandora-dee-<id>`, and a menu entry named after her | `~/Applications/<her name>.app`, its own app (bundle id `ae.pandoradee.window.<id>`) |
| Her home host | `~/.local/share/pandora-dee/host/`, run by a systemd user service `pandora-dee-host` (or in the background, with an autostart entry, where there's no systemd) | `~/Library/Application Support/Pandora Dee (setup)/host/`, run by a LaunchAgent `ae.pandoradee.host` |
| The Harbor (her host's own page) | a menu entry, `pandora-dee-harbor.desktop`, opening it in the browser | `~/Applications/The Harbor (Pandora Dee).app` |
| Her home, and the host's records | `~/Pandora Dee/her home`, and `~/Pandora Dee/her home (host)` beside it (never inside), with `host.log` | the same |

The host needs Node.js 22 or later. Installing a window for another resident never replaces one that's there.
Taking a window away never touches her host. Taking the host away stops it and removes its program, but never her
home or the host's records, so a host set up again later finds her as she was.

| Option | What |
|---|---|
| `--unattended` with `--mode both\|host\|client`, `--id`, `--name`, `--host`, `--resident`, `--pin`, `--device`, `--home`, `--state`, `--port`, `--lan`, `--brain`, `--no-login` | The whole install with no one answering (`./setup.sh --help` lists them all) |
| `--backup <file> [--backup-pass <passphrase>]` | Her things, from a backup of her Atelier (Config → Backup), brought in once the host is up. Asked for, the page shows what it would bring and asks first; unattended, it's brought in. It can be undone at the Harbor's sea chest. A host alone pairs for a moment to do it, then unpairs. |
| `--uninstall <id> [--forget]` | Take her window away; `--forget` also unpairs it and forgets its profile |
| `--uninstall-host` | Take her home host away, leaving her home and its records |
| `--list` | What Setup installed here |
| `--sandbox <folder>` | Tests: everything goes in that folder as if it were the home folder. No services are registered, and keys go in files. |

Setup is kept beside what it installed, as `setup.sh`, for taking things away later.

On macOS, a window downloaded from the internet and not signed by Apple is stopped by Gatekeeper the first time.
Open it with right-click → **Open**, or allow it in System Settings → Privacy & Security.

## Build and run

```sh
dotnet publish clients/desktop/PandoraDee.Desktop -c Release -r linux-x64 --self-contained -o build/window   # or osx-arm64, osx-x64, linux-arm64
./clients/desktop/setup.sh --window-files build/window --host-files .
```

| Option of `pandora-dee` | What |
|---|---|
| `--profile <name>` | Whose window this is (default: `default`) |
| `--host <address>` / `--resident <id>` | Start with these instead of what the profile remembers |
| `--pair <PIN> [--device <name>]` | Pair the profile, then close (no window) |
| `--unpair` | This device unpairs itself and forgets its key |
| `--say <text> --check [--chat <id>]` | Say something to her with no window, and print her answer as JSON |
| `--find` / `--profiles` | The hosts on this computer and the house's network / the profiles kept here |
| `--snapshot <file.png> [--say <text>]` | Draw the window once it has loaded, save it, and close (for checks with no one at the screen) |

## Tests

```sh
dotnet test clients/desktop/PandoraDee.Desktop.Tests -c Release
node tests/clients_e2e_test.mjs -- build/window/pandora-dee        # a real host, a stand-in model
node tests/desktop_setup_test.mjs build/window                     # Setup in a sandbox
```

CI runs all three on Linux and on macOS, and on Linux it also draws the window on a virtual screen.
