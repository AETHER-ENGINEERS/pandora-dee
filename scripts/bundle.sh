#!/usr/bin/env bash
# Lays out what a release ships for her home host and her Linux/macOS window, the same way Setup reads them.
#
#   scripts/bundle.sh host-files <dest>              the host's own files: host/, its helpers, the built page, licenses
#   scripts/bundle.sh desktop <window-dir> <dest>    setup.sh, window/ (a published window) and host-files/ beside it
#
# The page must be built first (npm run build: dist/pandora-dee.html and dist/vault-loci.xdc). The Windows Setup packs
# the same host files itself (clients/windows/PandoraDee.Setup), and setup.sh copies from this layout
# (clients/desktop/setup.sh, --host-files), so a change to one belongs in the others.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
die() { echo "bundle.sh: $*" >&2; exit 1; }
# a folder, made if need be, as an absolute path (the copies below run from inside other folders)
absdir() { mkdir -p "$1" && (cd "$1" && pwd); }

host_files() {
  local D; D=$(absdir "$1")
  # a release always carries her page; CI's checks of the layout may run without it (the host then serves none)
  [ -f "$ROOT/dist/pandora-dee.html" ] || [ "${BUNDLE_NO_PAGE:-}" = 1 ] || die "dist/pandora-dee.html isn't built (npm run build)."
  rm -rf "$D"; mkdir -p "$D/host" "$D/desktop" "$D/app/modules" "$D/app/vendor" "$D/dist"
  # host/, without its notes for developers, but with its license
  (cd "$ROOT/host" && find . -type f ! -name '*.md' -print0 | while IFS= read -r -d '' f; do
    mkdir -p "$D/host/$(dirname "$f")"; cp "$f" "$D/host/$f"; done)
  cp "$ROOT/host/LICENSE.md" "$D/host/"
  cp "$ROOT/desktop/disk_host.cjs" "$D/desktop/"
  cp "$ROOT/app/modules/"*.js "$D/app/modules/"
  cp "$ROOT/app/vendor/jade_kg.wasm" "$D/app/vendor/"
  # her Discord bridge, which the host runs with Python from PATH (host/bridge_programs.cjs); her Vector bridge is in host/
  mkdir -p "$D/pandora-discord"; cp "$ROOT/pandora-discord/"*.py "$ROOT/pandora-discord/requirements.txt" "$D/pandora-discord/"
  [ -f "$ROOT/dist/pandora-dee.html" ] && cp "$ROOT/dist/pandora-dee.html" "$D/dist/"
  [ -f "$ROOT/dist/vault-loci.xdc" ] && cp "$ROOT/dist/vault-loci.xdc" "$D/dist/"
  cp "$ROOT/LICENSE" "$D/LICENSE"; cp "$ROOT/LICENSE-AETHER-ENGINEERS.md" "$D/"
  cp "$ROOT/VERSION" "$D/"
}

case "${1:-}" in
  host-files)
    [ -n "${2:-}" ] || die "usage: bundle.sh host-files <dest>"
    host_files "$2" ;;
  desktop)
    [ -n "${2:-}" ] && [ -n "${3:-}" ] || die "usage: bundle.sh desktop <window-dir> <dest>"
    W=$(cd "$2" 2>/dev/null && pwd) || die "no folder $2"; D=$(absdir "$3")
    [ -f "$W/pandora-dee" ] || die "no published window at $W (dotnet publish clients/desktop/PandoraDee.Desktop)."
    rm -rf "$D"; mkdir -p "$D/window"
    cp -R "$W/." "$D/window/"; chmod +x "$D/window/pandora-dee"
    cp "$ROOT/clients/LICENSE.md" "$D/window/"
    host_files "$D/host-files"
    cp "$ROOT/clients/desktop/setup.sh" "$D/setup.sh"; chmod +x "$D/setup.sh"
    cp "$ROOT/VERSION" "$D/" ;;
  *) die "usage: bundle.sh host-files <dest> | desktop <window-dir> <dest>" ;;
esac
