# Development and architecture

**Pandora Dee 2.10.13** · [Documentation index](README-docs.md)

## Requirements

- Node.js **20+** and npm (CI uses Node 22).
- Python **3.9+** (CI uses 3.12), plus `pandora-discord/requirements.txt` for Discord bridge/tests. Python 3.13+ also needs the conditional `audioop-lts` requirement.
- Playwright Chromium and its OS dependencies for browser tests.
- JDK **17+** for native API tests and APK builds.
- Bash and standard Unix tools; use Linux or WSL for the most direct build path.

The app is a generated HTML application, not a conventional React/Vite frontend or hosted backend.

## Repository map

| Path | Role |
| --- | --- |
| `app/page/page.html` | The page's frame: head, payloads, and markers for its styles, markup and script |
| `app/page/css/` | The page's styles, in order: layout and chat, panels, stage and mobile, vault, gemstone themes |
| `app/page/html/` | The page's markup, in order: the app's screens, the drawer, the Config dialog in three parts |
| `app/page/assets/` | Big one-line payloads (Live2D model and texture, BusyBox WebAssembly, PixiJS, Cubism) |
| `app/core/` | The core script, one file per feature (`01a-…`, `01b-…`), in the order the page runs them; `INDEX.md` maps every function to its file |
| `app/build.py` | Stitches the page together (markers → files) and writes `dist/pandora-dee.html` |
| `app/tools/core_index.py` | Rewrites `app/core/INDEX.md` (`--check` to test it's current) |
| `app/modules/` | Features, each put in where a core file marks it |
| `app/modules/<name>/` | The parts of a bigger module, in order; `app/modules/<name>.js` lists them |
| `app/modules/node_prelude.js` | Worker JavaScript compatibility/runtime layer |
| `app/tools/twbuild.mjs` | Tailwind compilation |
| `app/tools/build_index.py` | Android/static page with core dependencies inlined |
| `app/vendor/` | Embedded SQLite WebAssembly and TensorFlow.js assets |
| `scripts/build-web.sh` | Web build orchestration |
| `scripts/pack_xdc.py` | Mini-app packaging |
| `android/src/` | WebView activity, foreground service, inbound API server |
| `android/stubs/` | Compile-time Android API stubs; not packaged as Android OS implementation |
| `android/proj/` | APK resources and manifest template |
| `android/build-apk.sh` | Java/dex/APK assembly and signing |
| `apps/jade-link/` | Built-in mini app source |
| `pandora-vector/` | Vector agent patch, Python bridge, installer, Docker |
| `pandora-discord/` | discord.py bridge, Python requirements, installer, Docker, fake test server |
| `sqlite-wasm/` | SQLite build reference and C wrapper |
| `tests/` | Browser, SQLite, Python, and native Java coverage |
| `.github/workflows/` | CI, release asset building, bridge image publishing |
| `docs/index.html` | Checked-in static-hosted app page; not prose documentation |

### Feature map

- Notes: `vault_core.js`, `vault_ui/` (tree and search, note screen, editing and links, graph), `seed.js`, `img.js`, `attach.js`.
- Agent configuration: `providers.js`, `memory/` (memory notes, BM25, the Chronicle, branch context, journal), `embed/`, `steer.js`, `ctxguard.js`, `traj.js`.
- Thinking and senses: `think_tool/` (engine, persistence, verifiers, typing and auto mode, tool), `curiosity/`, `world/` (device and sensors, camera and mic, look, LiteRT and ONNX, senses tool, side models, hands-free voice, settings).
- Execution: `bridge/` (the bridge, the jade.* API, shell commands), `node_prelude.js`, `python.js`, `sqlite_glue.js`, `sqlite_main.js`.
- Automation: `flows/` (storage, expressions, running, triggers, the ritual tool, panel, editor), `playbook/`, `cron.js`, `heartbeat.js`, `templates.js`.
- Connectivity: `mcp/`, `net/` (request guards, secrets, redaction, addressing), `api.js`, `vector/` (bridge and polling, the catch-up guard in three parts, digest and wake, scopes and tool, settings), `discord/`, `xdc/`, `xdcwake.js`.
- UI/settings/backup: `settings_tabs.js`, `replybar.js`, `extras/` (fallback and compaction models, backup, background mode, settings copy).

Each file stays small enough to read whole (the biggest part is about 30 KB) and holds one feature, so Pandora Dee Fae can read and work on any of them inside her context window.

What's in these files is what ships: `app/build.py` doesn't edit anything, it only replaces markers with files. `/*@@include modules/x.js@@*/` in a core file is where a module goes; a line `/*@@leaf path@@*/` is replaced by that file (the core's leaves and the page's styles and markup in `page.html`, a module's parts in its list); `/*@@gen name@@*/` pieces are made from `app/vendor/`, `node_modules` or `dist/` (see `GEN` in `app/build.py`). Until 2.10.13 the page was the pi-netrunner base plus ~2,300 lines of exact-match edits applied at build time; those were folded into these files with the output checked byte for byte, and the old layers are in git history.

## Install and build

Run the following commands from the root of the Pandora Dee source directory:

```sh
npm install
npm run build
```

Use `npm install`; the repository does not include a root package lockfile. The build needs the project's declared dependencies; do not substitute arbitrary globally installed versions.

### Build pipeline

1. Package `apps/jade-link` as `dist/jade-link.xdc`.
2. `app/build.py` reads `app/page/page.html`, fills its markers with the core files, modules, assets and generated pieces, and writes `dist/pandora-dee.html`.
3. Compile Tailwind into `dist/tw.css`.
4. `app/tools/build_index.py` writes `android/proj/assets/index.html` with core rendering dependencies inlined.

The build fails on an unknown or unfilled marker. Change the source files, never the generated HTML. After moving or renaming functions, run `python3 app/tools/core_index.py`.

## Run locally

```sh
python3 -m http.server 8000 --bind 0.0.0.0 --directory dist
```

Open `/pandora-dee.html` on that server. There is no application backend to start for ordinary browser use. For the inlined page, serve `android/proj/assets` and open `/index.html`. Bind to loopback instead when you do not want LAN access; `0.0.0.0` is useful in containers/previews but exposes the server on available interfaces.

Provider/MCP CORS must permit the actual browser origin. A phone opening the page must use reachable service addresses, not the development computer's `localhost`. Stable ports/origins also preserve access to the same browser storage.

## Tests

Build first. For the full test suite, install Discord's Python requirements in a virtual environment **outside the repository**, so it cannot accidentally be committed. Keep the environment active while running the tests, which invoke `python3`:

```sh
python3 -m venv "$HOME/.jade-vault-test-venv"
. "$HOME/.jade-vault-test-venv/bin/activate"
python3 -m pip install -r pandora-discord/requirements.txt
npx playwright install chromium
# On supported Linux hosts needing browser libraries:
# npx playwright install --with-deps chromium
npm run test:quick
npm test
```

Run selected suites without the npm wrapper:

```sh
node tests/run.mjs api_test api_java_test flows_test discord_test
```

The runner currently lists **28 suites**, executes them sequentially, and uses an eight-minute per-suite timeout. It requires the web HTML, inlined Android page, and Tailwind output. It recreates `tests/.work` for fixtures/artifacts. Do not run concurrent invocations against that same directory.

Coverage includes vault/browser and Android-page behavior, SQLite/glue/Python, MCP, heartbeat, providers/AICord, context/memory, API/native Java, flows/bridge/templates, replies, TensorFlow.js/GPU fallback, trajectories, webxdc/Jade Link, Vector, Discord, and moving day (Jade Vault → Pandora Dee migration and old-path aliases). The Discord suite uses the real discord.py library against a fake REST/Gateway service and a scripted model; it does not need a production bot token. Some integration tests use stand-ins rather than live external accounts. `JV_NODE_MODULES` supports a nonstandard dependency location in build/test tooling; normal development should not need it.

CI installs Discord Python requirements, compiles both bridges and their test helpers, checks both setup scripts' shell syntax, builds a debug APK, and separately builds the patched Vector agent via Docker. The Docker publishing workflow still targets Vector; Discord's Dockerfile/Compose deployment is built locally. The complete suite can take several minutes; inspect individual failures instead of assuming all external environments match CI.

## Change checklist

1. Identify source fragments and any build-time string replacements involved.
2. Add/update relevant tests for behavior and permission boundaries.
3. Run the build, selected suites, then broader tests as appropriate.
4. Verify browser and Android outputs when changing platform-sensitive code.
5. Update documentation and changelog for user-facing changes.
6. Keep secrets, runtime data, dependency folders, and generated build artifacts out of Git according to `.gitignore`.

For Android packaging see [APK build instructions](android-apk.md); for publishing see [deployment and releases](deployment-and-releases.md).
