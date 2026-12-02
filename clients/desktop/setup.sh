#!/bin/sh
# Pandora Dee Setup for Linux and macOS: her home host, her window, or both, installed for this user (no root).
#
#   ./setup.sh                    page by page, every choice asked and shown before anything changes
#   ./setup.sh --unattended [choices]      the whole install from the options below, with no one answering
#   ./setup.sh --uninstall <id> [--forget] take her window away (--forget: unpair it and forget its profile too)
#   ./setup.sh --uninstall-host            take her home host away: her home and the host's records stay
#   ./setup.sh --list                      what Setup installed here
#
# Choices (each also asked on its page):
#   --mode both|client|host     what to install (default both)
#   --id <id> --name <name>     whom it's for: her id and her name (default home, "Pandora Dee")
#   --host <address>            her host elsewhere, for her window only (like http://the-host:8741)
#   --resident <id>             her id on that host (empty: its first resident)
#   --pin <PIN>                 pair her window now with the PIN her host shows (else later, in the window)
#   --device <name>             this device's name as her host lists it
#   --home <folder>             her home, for a new host (default ~/Pandora Dee/her home)
#   --state <folder>            the host's records (default beside her home: "<home> (host)")
#   --port <n>                  the host's port (default 8741)
#   --lan                       the host answers the house's network too (default: this computer only)
#   --brain host|client         her loop on the host (default) or in her Atelier
#   --no-login                  don't start the host at sign-in
#   --backup <file>             her things to bring in now: a backup from her Atelier (Config → Backup); it can be
#                               undone at the Harbor's sea chest. Unattended, it's brought in without asking.
#   --backup-pass <passphrase>  that backup's passphrase, if it has one
#   --window-files <folder>     her window's program (default: window/ beside this script)
#   --host-files <folder>       the host's files (default: host-files/ beside this script; a pandora-dee checkout works too)
#   --sandbox <folder>          tests: everything goes in that folder as if it were the home folder; no services are
#                               registered (the host runs in the background), keys go in files
#
# Everything is per resident: each install of her window has its own program folder, launcher and menu entry (on
# macOS, its own app, named after her), so installing for one resident never replaces another's.
set -eu

HERE=$(cd "$(dirname "$0")" && pwd)
OS=$(uname -s)
say() { printf '%s\n' "$*"; }
die() { printf 'Setup: %s\n' "$*" >&2; exit 1; }

# ---------------------------------------------------------------- choices
MODE=both; ID=home; NAME="Pandora Dee"; HOST_URL=""; RESIDENT=""; PIN=""; DEVICE=""
HOME_DIR=""; STATE_DIR=""; PORT=8741; LAN=no; BRAIN=host; LOGIN=yes; BACKUP=""; BACKUP_PASS=""
WINDOW_FILES="$HERE/window"; HOST_FILES="$HERE/host-files"; SANDBOX=""; UNATTENDED=no
ACTION=install; UN_ID=""; FORGET=no
while [ $# -gt 0 ]; do
  case "$1" in
    --mode) MODE=$2; shift ;;
    --id) ID=$2; shift ;;
    --name) NAME=$2; shift ;;
    --host) HOST_URL=$2; shift ;;
    --resident) RESIDENT=$2; shift ;;
    --pin) PIN=$2; shift ;;
    --device) DEVICE=$2; shift ;;
    --home) HOME_DIR=$2; shift ;;
    --state) STATE_DIR=$2; shift ;;
    --port) PORT=$2; shift ;;
    --lan) LAN=yes ;;
    --brain) BRAIN=$2; shift ;;
    --no-login) LOGIN=no ;;
    --backup) BACKUP=$2; shift ;;
    --backup-pass) BACKUP_PASS=$2; shift ;;
    --window-files) WINDOW_FILES=$2; shift ;;
    --host-files) HOST_FILES=$2; shift ;;
    --sandbox) SANDBOX=$2; shift ;;
    --unattended) UNATTENDED=yes ;;
    --uninstall) ACTION=uninstall; UN_ID=$2; shift ;;
    --forget) FORGET=yes ;;
    --uninstall-host) ACTION=uninstall-host ;;
    --list) ACTION=list ;;
    -h|--help) sed -n '2,30p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) die "I don't know \"$1\" (--help lists the choices)." ;;
  esac
  shift
done

# ---------------------------------------------------------------- places
if [ -n "$SANDBOX" ]; then
  mkdir -p "$SANDBOX"; H=$(cd "$SANDBOX" && pwd)
  DATA="$H/.local/share"; CONF="$H/.config"
  export PANDORA_DEE_CONFIG="$H/.config/pandora-dee" PANDORA_DEE_KEYSTORE=file
else
  H=$HOME; DATA=${XDG_DATA_HOME:-$H/.local/share}; CONF=${XDG_CONFIG_HOME:-$H/.config}
fi
case "$OS" in
  Darwin) BASE="$H/Library/Application Support/Pandora Dee (setup)"; HOST_DIR="$BASE/host" ;;
  *)      BASE="$DATA/pandora-dee"; HOST_DIR="$BASE/host" ;;
esac
RECORDS="$BASE/installed"

clean_id() { printf '%s' "$1" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9_-' '-' | sed 's/^-*//; s/-*$//' | cut -c1-40; }

# ---------------------------------------------------------------- the pages (asked only when someone is there)
ask() { # ask <variable> <question> [choices]: Enter keeps what's shown
  [ "$UNATTENDED" = yes ] && return 0
  eval "cur=\${$1}"
  printf '%s [%s]: ' "$2" "$cur" > /dev/tty
  IFS= read -r ans < /dev/tty || ans=""
  [ -n "$ans" ] && eval "$1=\$ans"
  return 0
}
page() { [ "$UNATTENDED" = yes ] || { printf '\n== %s ==\n' "$1" > /dev/tty; [ $# -gt 1 ] && printf '%s\n' "$2" > /dev/tty; }; return 0; }

# ---------------------------------------------------------------- the host's service
UNIT="$CONF/systemd/user/pandora-dee-host.service"
PLIST="$H/Library/LaunchAgents/ae.pandoradee.host.plist"
has_systemd_user() { [ -z "$SANDBOX" ] && [ "$OS" != Darwin ] && command -v systemctl >/dev/null 2>&1 && systemctl --user show-environment >/dev/null 2>&1; }
has_launchd() { [ -z "$SANDBOX" ] && [ "$OS" = Darwin ]; }

stop_host() {
  if [ -f "$UNIT" ] && has_systemd_user; then systemctl --user disable --now pandora-dee-host.service >/dev/null 2>&1 || true; fi
  if [ -f "$PLIST" ] && has_launchd; then launchctl bootout "gui/$(id -u)" "$PLIST" >/dev/null 2>&1 || launchctl unload "$PLIST" >/dev/null 2>&1 || true; fi
  if [ -f "$RECORDS/host.pid" ]; then kill "$(cat "$RECORDS/host.pid")" >/dev/null 2>&1 || true; rm -f "$RECORDS/host.pid"; fi
  return 0
}

xml() { printf '%s' "$1" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g'; }
q() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; } # a word, quoted for sh

# ---------------------------------------------------------------- uninstall, list
if [ "$ACTION" = list ]; then
  [ -d "$RECORDS" ] || { say "Nothing installed here by Setup."; exit 0; }
  for f in "$RECORDS"/*.list; do [ -f "$f" ] && say "$(basename "$f" .list)"; done
  exit 0
fi
if [ "$ACTION" = uninstall ]; then
  P=$(clean_id "$UN_ID"); LIST="$RECORDS/window-$P.list"
  [ -f "$LIST" ] || die "No window of hers installed here as \"$P\" (--list shows them)."
  PROG=$(sed -n 's/^program //p' "$LIST")
  if [ "$FORGET" = yes ] && [ -x "$PROG" ]; then "$PROG" --profile "$P" --unpair >/dev/null 2>&1 || true; fi
  sed -n 's/^remove //p' "$LIST" | while IFS= read -r p; do [ -n "$p" ] && rm -rf "$p"; done
  if [ "$FORGET" = yes ]; then
    case "$OS" in Darwin) CFG="$H/Library/Application Support/Pandora Dee" ;; *) CFG="$CONF/pandora-dee" ;; esac
    [ -n "${PANDORA_DEE_CONFIG:-}" ] && CFG=$PANDORA_DEE_CONFIG
    rm -rf "$CFG/$P"
  fi
  rm -f "$LIST"
  say "Her window \"$P\" is taken away.$( [ "$FORGET" = yes ] && printf ' Its profile is forgotten.' || printf ' Its profile is kept, for a window installed again.')"
  exit 0
fi
if [ "$ACTION" = uninstall-host ]; then
  [ -f "$RECORDS/host.list" ] || die "No home host installed here by Setup."
  stop_host
  rm -f "$UNIT" "$PLIST"
  has_systemd_user && systemctl --user daemon-reload >/dev/null 2>&1 || true
  rm -f "$CONF/autostart/pandora-dee-host.desktop"
  rm -rf "$HOST_DIR"
  sed -n 's/^harbor //p' "$RECORDS/host.list" | while IFS= read -r p; do [ -n "$p" ] && rm -rf "$p"; done
  KEPT=$(sed -n 's/^home //p' "$RECORDS/host.list")
  rm -f "$RECORDS/host.list"
  say "Her home host is taken away. Her home ($KEPT) and the host's records are where they were."
  exit 0
fi

# ---------------------------------------------------------------- install: the pages
page "Pandora Dee Setup" "Her home host, her window, or both, for this user. Nothing changes until the last page."
page "What to install" "both: her home host and her window here · host: her home host only · client: her window only, for a host here or elsewhere"
ask MODE "What to install (both, host, client)"
case "$MODE" in both|host|client) ;; *) die "What to install is both, host or client." ;; esac
page "The licenses" "Setup and what it installs are under the AETHER-ENGINEERS license, with the MIT license of the parts from Jade Vault beside them (LICENSE-AETHER-ENGINEERS.md and LICENSE)."

if [ "$MODE" != client ]; then
  page "Her home host" "Her first resident, her home folder, and the host's records (kept beside her home, never inside it)."
  ask NAME "Her name"
  ask ID "Her id (letters, digits, - and _)"
  [ -n "$HOME_DIR" ] || HOME_DIR="$H/Pandora Dee/her home"
  ask HOME_DIR "Her home folder"
  [ -n "$STATE_DIR" ] || STATE_DIR="$HOME_DIR (host)"
  ask STATE_DIR "The host's records"
  page "How her host runs"
  ask PORT "Its port"
  ask LAN "Answer the house's network too, not only this computer (yes, no)"
  ask BRAIN "Her loop on the host or in her Atelier (host, client)"
  ask LOGIN "Start it at sign-in (yes, no)"
else
  page "Her home host (elsewhere)" "Her host's address: its own window, or her jetty in the Harbor, shows it."
  if [ -z "$HOST_URL" ] && [ "$UNATTENDED" != yes ] && [ -x "$WINDOW_FILES/pandora-dee" ]; then
    say "Looking on this computer and the house's network…" > /dev/tty
    "$WINDOW_FILES/pandora-dee" --find > /dev/tty 2>&1 || true
  fi
  ask HOST_URL "Her host's address"
  [ -n "$HOST_URL" ] || die "Her window needs her host's address (--host)."
  page "Who it's for"
  ask RESIDENT "Her id on that host (empty: its first resident)"
  [ -n "$RESIDENT" ] && ID=$RESIDENT
  ask NAME "Her name, as the window shows it"
  page "Pairing" "The six-digit PIN her host shows; empty to pair later, in the window."
  ask PIN "PIN"
fi
ID=$(clean_id "$ID"); [ -n "$ID" ] || ID=home
[ -n "$DEVICE" ] || DEVICE="$(hostname 2>/dev/null || echo this computer) ($( [ "$OS" = Darwin ] && echo macOS || echo Linux))"
if [ "$MODE" != host ]; then page "This device"; ask DEVICE "This device's name, as her host lists it"; fi
page "Her things" "A backup from her Atelier (Config → Backup) to bring in now; empty for later, from the Harbor's sea chest."
ask BACKUP "Backup file"
[ -z "$BACKUP" ] || [ -f "$BACKUP" ] || die "No backup at $BACKUP."
[ -z "$BACKUP" ] || [ -x "$WINDOW_FILES/pandora-dee" ] || die "Bringing a backup in uses her window's program, which isn't at $WINDOW_FILES (--window-files)."

page "Ready" "Nothing has changed yet. This is what Setup will do:"
SUMMARY="  install: $MODE
  for: $NAME ($ID)"
[ "$MODE" != client ] && SUMMARY="$SUMMARY
  her home: $HOME_DIR
  the host's records: $STATE_DIR
  the host's program: $HOST_DIR
  port $PORT, $( [ "$LAN" = yes ] && echo "the house's network too" || echo "this computer only"), her loop: $BRAIN, at sign-in: $LOGIN"
[ "$MODE" = client ] && SUMMARY="$SUMMARY
  her host: $HOST_URL$( [ -n "$RESIDENT" ] && printf ' (resident %s)' "$RESIDENT")"
[ "$MODE" != host ] && SUMMARY="$SUMMARY
  her window: $( [ "$OS" = Darwin ] && printf '%s' "$H/Applications/$NAME.app" || printf '%s' "$BASE/windows/$ID"), as \"$DEVICE\""
[ -n "$BACKUP" ] && SUMMARY="$SUMMARY
  her things: from $BACKUP (Setup shows what it would bring, and asks first)"
say "$SUMMARY"
if [ "$UNATTENDED" != yes ]; then
  GO=yes; ask GO "Install now (yes, no)"
  [ "$GO" = yes ] || { say "Nothing was changed."; exit 0; }
fi

# ---------------------------------------------------------------- install: her home host
mkdir -p "$RECORDS"
if [ "$MODE" != client ]; then
  NODE=$(command -v node || true)
  [ -n "$NODE" ] || die "Her host needs Node.js 22 or later (node wasn't found)."
  NV=$("$NODE" -p 'process.versions.node.split(".")[0]')
  [ "$NV" -ge 22 ] || die "Her host needs Node.js 22 or later (this one is $("$NODE" --version))."
  [ -f "$HOST_FILES/host/main.cjs" ] || die "The host's files aren't at $HOST_FILES (--host-files)."
  say "Installing her home host…"
  stop_host
  rm -rf "$HOST_DIR"; mkdir -p "$HOST_DIR/app" "$HOST_DIR/desktop" "$HOST_DIR/dist"
  cp -R "$HOST_FILES/host" "$HOST_DIR/host"
  find "$HOST_DIR/host" -name '*.md' ! -name LICENSE.md -exec rm -f {} + 2>/dev/null || true
  [ -f "$HOST_FILES/desktop/disk_host.cjs" ] && cp "$HOST_FILES/desktop/disk_host.cjs" "$HOST_DIR/desktop/"
  [ -d "$HOST_FILES/app/modules" ] && { mkdir -p "$HOST_DIR/app/modules"; cp "$HOST_FILES/app/modules/"*.js "$HOST_DIR/app/modules/"; }
  [ -f "$HOST_FILES/app/vendor/jade_kg.wasm" ] && { mkdir -p "$HOST_DIR/app/vendor"; cp "$HOST_FILES/app/vendor/jade_kg.wasm" "$HOST_DIR/app/vendor/"; }
  for f in pandora-dee.html vault-loci.xdc; do [ -f "$HOST_FILES/dist/$f" ] && cp "$HOST_FILES/dist/$f" "$HOST_DIR/dist/"; done
  # her Discord bridge (the host runs it with python3; discord.py installed once: host/README.md)
  if [ -d "$HOST_FILES/pandora-discord" ]; then mkdir -p "$HOST_DIR/pandora-discord"; cp "$HOST_FILES/pandora-discord/"*.py "$HOST_FILES/pandora-discord/requirements.txt" "$HOST_DIR/pandora-discord/"; fi
  for f in LICENSE LICENSE-AETHER-ENGINEERS.md; do [ -f "$HOST_FILES/$f" ] && cp "$HOST_FILES/$f" "$HOST_DIR/"; done
  cp "$0" "$HOST_DIR/setup.sh"; chmod +x "$HOST_DIR/setup.sh"
  mkdir -p "$HOME_DIR" "$STATE_DIR"
  LOG="$STATE_DIR/host.log"; touch "$LOG"
  set -- "$NODE" "$HOST_DIR/host/main.cjs" --root "$HOME_DIR" --state "$STATE_DIR" --port "$PORT" --id "$ID" --name "$NAME" --brain "$BRAIN"
  [ "$LAN" = yes ] && set -- "$@" --lan
  BEFORE=$(wc -l < "$LOG" | tr -d ' ')
  if has_systemd_user; then
    mkdir -p "$(dirname "$UNIT")"
    {
      echo "[Unit]"; echo "Description=Pandora Dee's home host ($NAME)"; echo "After=network-online.target"; echo
      echo "[Service]"; printf 'ExecStart='; for a in "$@"; do printf '"%s" ' "$(printf '%s' "$a" | sed 's/\\/\\\\/g; s/"/\\"/g')"; done; echo
      echo "StandardInput=null"; echo "StandardOutput=append:$LOG"; echo "StandardError=append:$LOG"; echo "Restart=on-failure"; echo
      echo "[Install]"; echo "WantedBy=default.target"
    } > "$UNIT"
    systemctl --user daemon-reload
    if [ "$LOGIN" = yes ]; then systemctl --user enable --now pandora-dee-host.service; else systemctl --user start pandora-dee-host.service; fi
    HOW=systemd
  elif has_launchd; then
    mkdir -p "$(dirname "$PLIST")"
    {
      echo '<?xml version="1.0" encoding="UTF-8"?>'
      echo '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">'
      echo '<plist version="1.0"><dict>'
      echo '  <key>Label</key><string>ae.pandoradee.host</string>'
      echo '  <key>ProgramArguments</key><array>'; for a in "$@"; do echo "    <string>$(xml "$a")</string>"; done; echo '  </array>'
      echo "  <key>RunAtLoad</key><$( [ "$LOGIN" = yes ] && echo true || echo false)/>"
      echo "  <key>StandardOutPath</key><string>$(xml "$LOG")</string>"
      echo "  <key>StandardErrorPath</key><string>$(xml "$LOG")</string>"
      echo '</dict></plist>'
    } > "$PLIST"
    launchctl bootstrap "gui/$(id -u)" "$PLIST" 2>/dev/null || launchctl load -w "$PLIST"
    launchctl kickstart "gui/$(id -u)/ae.pandoradee.host" >/dev/null 2>&1 || true
    HOW=launchd
  else
    nohup "$@" < /dev/null >> "$LOG" 2>&1 &
    echo $! > "$RECORDS/host.pid"
    HOW=background
    if [ -z "$SANDBOX" ] && [ "$LOGIN" = yes ] && [ "$OS" != Darwin ]; then
      mkdir -p "$CONF/autostart"
      { echo "[Desktop Entry]"; echo "Type=Application"; echo "Name=Pandora Dee's home host"; printf 'Exec=sh -c %s\n' "$(q "exec $(for a in "$@"; do q "$a"; printf ' '; done) >> $(q "$LOG") 2>&1 < /dev/null")"; echo "NoDisplay=true"; } > "$CONF/autostart/pandora-dee-host.desktop"
    fi
  fi
  printf 'home %s\nstate %s\nport %s\nhow %s\n' "$HOME_DIR" "$STATE_DIR" "$PORT" "$HOW" > "$RECORDS/host.list"
  # the Harbor, her host's own page, where people find things: a menu entry on Linux, an app on macOS
  HARBOR_URL="http://127.0.0.1:$PORT/host/harbor"
  if [ "$OS" = Darwin ]; then
    HAPP="$H/Applications/The Harbor (Pandora Dee).app"
    rm -rf "$HAPP"; mkdir -p "$HAPP/Contents/MacOS"
    { echo '#!/bin/sh'; echo "exec open $(q "$HARBOR_URL")"; } > "$HAPP/Contents/MacOS/harbor"; chmod +x "$HAPP/Contents/MacOS/harbor"
    cat > "$HAPP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>The Harbor</string>
  <key>CFBundleDisplayName</key><string>The Harbor (Pandora Dee)</string>
  <key>CFBundleIdentifier</key><string>ae.pandoradee.harbor</string>
  <key>CFBundleExecutable</key><string>harbor</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
</dict></plist>
PLIST
    echo "harbor $HAPP" >> "$RECORDS/host.list"
  else
    mkdir -p "$DATA/applications"; HENTRY="$DATA/applications/pandora-dee-harbor.desktop"
    { echo "[Desktop Entry]"; echo "Type=Application"; echo "Name=The Harbor (Pandora Dee)"; echo "Comment=Her home host's own page: her island, her ferries, her bridges, her model"; echo "Exec=xdg-open $HARBOR_URL"; echo "Terminal=false"; echo "Categories=Network;"; } > "$HENTRY"
    echo "harbor $HENTRY" >> "$RECORDS/host.list"
  fi
  # her new host's PIN, from its log (a window installed with it is paired by Setup itself)
  i=0; NEWPIN=""
  while [ $i -lt 60 ]; do
    NEWPIN=$(tail -n "+$((BEFORE + 1))" "$LOG" | sed -n 's/.*PIN for pairing a device: \([0-9]\{6\}\).*/\1/p' | tail -n 1)
    [ -n "$NEWPIN" ] && break
    i=$((i + 1)); sleep 0.5
  done
  [ -n "$NEWPIN" ] || die "Her new host didn't start (its log is $LOG)."
  say "Her home host runs ($HOW), at http://127.0.0.1:$PORT. The Harbor: $HARBOR_URL ($( [ "$OS" = Darwin ] && printf 'in Applications' || printf 'in the menu'))"
  # away from home: her windows reach her host over the tailnet (the Harbor's lighthouse shows how); nothing installed here
  if command -v tailscale > /dev/null 2>&1 || [ -x /Applications/Tailscale.app/Contents/MacOS/Tailscale ]; then
    say "Away from home: Tailscale is on this computer. Run 'tailscale serve --bg $PORT' once, then add the https address it shows at the Harbor's lighthouse, and her windows reach her from anywhere."
  else
    say "Away from home: with Tailscale (free for a household, tailscale.com/download) her windows reach her from anywhere. The Harbor's lighthouse shows how."
  fi
  if [ "$MODE" = both ]; then HOST_URL="http://127.0.0.1:$PORT"; RESIDENT=""; PIN=$NEWPIN; fi
fi

# ---------------------------------------------------------------- install: her window
if [ "$MODE" != host ]; then
  [ -f "$WINDOW_FILES/pandora-dee" ] || die "Her window's program isn't at $WINDOW_FILES (--window-files)."
  say "Installing her window for ${NAME}…"
  LIST="$RECORDS/window-$ID.list"
  [ -f "$LIST" ] && sed -n 's/^remove //p' "$LIST" | while IFS= read -r p; do [ -n "$p" ] && rm -rf "$p"; done
  if [ "$OS" = Darwin ]; then
    APP="$H/Applications/$NAME.app"; PROGDIR="$APP/Contents/MacOS"
    rm -rf "$APP"; mkdir -p "$PROGDIR" "$APP/Contents/Resources"
    cp -R "$WINDOW_FILES/." "$PROGDIR/"
    { echo '#!/bin/sh'; [ -n "$SANDBOX" ] && echo "export PANDORA_DEE_CONFIG=$(q "$PANDORA_DEE_CONFIG") PANDORA_DEE_KEYSTORE=file"; echo "exec \"\$(dirname \"\$0\")/pandora-dee\" --profile $(q "$ID") \"\$@\""; } > "$PROGDIR/her-window"
    chmod +x "$PROGDIR/her-window" "$PROGDIR/pandora-dee"
    cat > "$APP/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>$(xml "$NAME")</string>
  <key>CFBundleDisplayName</key><string>$(xml "$NAME")</string>
  <key>CFBundleIdentifier</key><string>ae.pandoradee.window.$(printf '%s' "$ID" | tr '_' '-')</string>
  <key>CFBundleExecutable</key><string>her-window</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$(cat "$HERE/VERSION" 2>/dev/null || echo 1.0)</string>
  <key>LSMinimumSystemVersion</key><string>12.0</string>
  <key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
    PROG="$PROGDIR/pandora-dee"
    printf 'program %s\nremove %s\n' "$PROG" "$APP" > "$LIST"
  else
    PROGDIR="$BASE/windows/$ID"
    rm -rf "$PROGDIR"; mkdir -p "$PROGDIR" "$H/.local/bin" "$DATA/applications"
    cp -R "$WINDOW_FILES/." "$PROGDIR/"; chmod +x "$PROGDIR/pandora-dee"
    PROG="$PROGDIR/pandora-dee"
    LAUNCH="$H/.local/bin/pandora-dee-$ID"
    { echo '#!/bin/sh'; echo "# her window, for $NAME"; [ -n "$SANDBOX" ] && echo "export PANDORA_DEE_CONFIG=$(q "$PANDORA_DEE_CONFIG") PANDORA_DEE_KEYSTORE=file"; echo "exec $(q "$PROG") --profile $(q "$ID") \"\$@\""; } > "$LAUNCH"
    chmod +x "$LAUNCH"
    ENTRY="$DATA/applications/pandora-dee-$ID.desktop"
    { echo "[Desktop Entry]"; echo "Type=Application"; echo "Name=$NAME"; echo "Comment=Pandora Dee: her window"; echo "Exec=\"$LAUNCH\""; echo "Terminal=false"; echo "Categories=Network;Chat;"; echo "StartupWMClass=pandora-dee"; [ -f "$PROGDIR/icon.png" ] && echo "Icon=$PROGDIR/icon.png"; } > "$ENTRY"
    printf 'program %s\nremove %s\nremove %s\nremove %s\n' "$PROG" "$PROGDIR" "$LAUNCH" "$ENTRY" > "$LIST"
  fi
  cp "$0" "$BASE/setup.sh" 2>/dev/null || true; chmod +x "$BASE/setup.sh" 2>/dev/null || true
  if [ -n "$PIN" ]; then
    "$PROG" --profile "$ID" --host "$HOST_URL" --resident "$RESIDENT" --pair "$PIN" --device "$DEVICE" > /dev/null || die "Pairing didn't work; her window will ask for a PIN when it opens."
    say "Her window is paired with her host."
  else
    # her window opens at the pairing page, with her host already filled in
    "$PROG" --profile "$ID" --host "$HOST_URL" --resident "$RESIDENT" --remember >/dev/null 2>&1 || true
  fi
fi

# ---------------------------------------------------------------- her things: a backup brought in
if [ -n "$BACKUP" ]; then
  # it needs a paired device: her window here, or, for a host alone, a moment's pairing that's undone after
  if [ "$MODE" = host ]; then
    IMP="$WINDOW_FILES/pandora-dee"; IMP_PROFILE="setup-import-$$"
    "$IMP" --profile "$IMP_PROFILE" --host "http://127.0.0.1:$PORT" --pair "$NEWPIN" --device "Setup (bringing her things in)" > /dev/null || die "Setup couldn't pair for a moment to bring her things in; bring them in from the Harbor's sea chest."
  elif [ -n "$PIN" ]; then IMP="$PROG"; IMP_PROFILE="$ID"
  else IMP=""; say "Her window isn't paired yet, so her things weren't brought in: bring them in from the Harbor's sea chest."
  fi
  if [ -n "$IMP" ]; then
    say "Looking at what the backup would bring…"
    PREVIEW=$("$IMP" --profile "$IMP_PROFILE" --import "$BACKUP" ${BACKUP_PASS:+--import-pass "$BACKUP_PASS"}) || PREVIEW=""
    QUESTION=$(printf '%s' "$PREVIEW" | sed -n 's/.*"question": *"\([^"]*\)".*/\1/p')
    if [ -z "$PREVIEW" ]; then say "Her host couldn't read that backup (a passphrase? --backup-pass). Bring it in later from the Harbor's sea chest."
    else
      GO_IMPORT=yes
      if [ "$UNATTENDED" != yes ]; then say "${QUESTION:-Bring it in?}"; ask GO_IMPORT "Bring it in (yes, no)"; fi
      if [ "$GO_IMPORT" = yes ]; then
        "$IMP" --profile "$IMP_PROFILE" --import "$BACKUP" ${BACKUP_PASS:+--import-pass "$BACKUP_PASS"} --yes > /dev/null && say "Her things are in. It can be undone at the Harbor's sea chest." || say "Bringing her things in didn't work; try again from the Harbor's sea chest."
      else say "Her things weren't brought in: the Harbor's sea chest can, later."
      fi
    fi
    if [ "$MODE" = host ]; then
      # the moment's pairing is undone, and its profile forgotten
      "$IMP" --profile "$IMP_PROFILE" --unpair > /dev/null 2>&1 || true
      case "$OS" in Darwin) CFG="$H/Library/Application Support/Pandora Dee" ;; *) CFG="$CONF/pandora-dee" ;; esac
      [ -n "${PANDORA_DEE_CONFIG:-}" ] && CFG=$PANDORA_DEE_CONFIG
      rm -rf "$CFG/$IMP_PROFILE"
    fi
  fi
fi

say "Done. To take a part away later: $BASE/setup.sh --uninstall $ID, or --uninstall-host."
