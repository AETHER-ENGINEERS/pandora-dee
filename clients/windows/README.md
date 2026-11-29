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
- **Live:** it watches the host's stream of changes, so what another device says shows up here as it happens. If the
  stream drops, it opens it again, and asks after her turn in the meantime.

Her loop has to be on the host for a client to talk with her. While it runs in her Atelier, the window reads her chats
and says so; the keeper moves her loop at her well in the Harbor.

## One window per resident

Each resident gets her own profile: her own key and her own last chat, kept in `%APPDATA%\Pandora Dee\<profile>\`.
An install made for one resident starts the window with `--profile <her id>`, so two installs for two residents never
share anything.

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
