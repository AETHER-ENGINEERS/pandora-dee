#!/usr/bin/env bash
# Build her window for Android, for one resident: its own app (package ae.pandoradee.window.<id>), named after her, so
# an install for one resident never replaces another's. No Android SDK needed (API stubs + dx + apktool, as android/).
#
#   ./clients/android/build-apk.sh --resident <id> --name "<her name>" [--host http://the-host:8741] [--out file.apk]
#   ./clients/android/build-apk.sh                 one for any resident (her id typed when pairing): ae.pandoradee.window
#
#   Release signing:  PANDORA_KEYSTORE=path.jks PANDORA_KEYSTORE_PASSWORD=... [PANDORA_KEY_ALIAS=...]
#   Without those, a local debug key is made. Every resident's app can share one signing key: different packages
#   never replace each other.
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(cd ../.. && pwd)"; T=.tools; mkdir -p "$T"
RESIDENT=""; NAME="Pandora Dee"; HOST=""; OUT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --resident) RESIDENT=$2; shift ;;
    --name) NAME=$2; shift ;;
    --host) HOST=$2; shift ;;
    --out) OUT=$2; shift ;;
    *) echo "I don't know \"$1\"."; exit 2 ;;
  esac
  shift
done
ID=$(printf '%s' "$RESIDENT" | tr 'A-Z' 'a-z' | tr -c 'a-z0-9_-' '-' | sed 's/^-*//; s/-*$//')
# a package segment is letters, digits and _, starting with a letter
SEG=$(printf '%s' "$ID" | tr '-' '_'); case "$SEG" in [a-z]*) ;; "") ;; *) SEG="r$SEG" ;; esac
PACKAGE="ae.pandoradee.window${SEG:+.$SEG}"
VERSION="$(cat ../../VERSION)"; CODE="$(cat VERSION_CODE)"
fetch() { # url file sha256
  if [ ! -f "$T/$2" ] || ! echo "$3  $T/$2" | sha256sum -c --status 2>/dev/null; then
    echo "Downloading $2…"; curl -fsSL --retry 4 --retry-delay 5 --retry-all-errors -o "$T/$2" "$1"
    echo "$3  $T/$2" | sha256sum -c --status || { echo "Checksum mismatch for $2"; rm -f "$T/$2"; exit 1; }
  fi
}
fetch https://github.com/iBotPeaches/Apktool/releases/download/v2.10.0/apktool_2.10.0.jar apktool.jar c0350abbab5314248dfe2ee0c907def4edd14f6faef1f5d372d3d4abd28f0431
fetch https://github.com/patrickfav/uber-apk-signer/releases/download/v1.3.0/uber-apk-signer-1.3.0.jar uber-apk-signer.jar e1299fd6fcf4da527dd53735b56127e8ea922a321128123b9c32d619bba1d835
fetch https://github.com/pxb1988/dex2jar/releases/download/v2.4/dex-tools-v2.4.zip dex-tools.zip ee7c45eb3c1d2474a6145d8d447e651a736a22d9664b6d3d3be5a5a817dda23a
[ -f "$T/dx.jar" ] || unzip -p "$T/dex-tools.zip" dex-tools-v2.4/lib/dx-30.0.2.jar > "$T/dx.jar"

xml() { printf '%s' "$1" | sed 's/&/\&amp;/g; s/</\&lt;/g; s/>/\&gt;/g; s/"/\\"/g; s/'"'"'/\\'"'"'/g'; }
jstr() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }

rm -rf build && mkdir -p build/stubs build/classes build/out
cp -r proj build/proj
# her icon: the app's own, from android/
mkdir -p build/proj/res/values build/proj/assets
cp -r "$ROOT"/android/proj/res/mipmap-* build/proj/res/
cp "$ROOT/android/proj/res/values/colors.xml" build/proj/res/values/
printf '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <string name="app_name">%s</string>\n</resources>\n' "$(xml "$NAME")" > build/proj/res/values/strings.xml
printf '{"id":"%s","name":"%s","host":"%s"}\n' "$(jstr "$ID")" "$(jstr "$NAME")" "$(jstr "$HOST")" > build/proj/assets/resident.json
sed -i.bak -E "s/__PACKAGE__/$PACKAGE/; s/android:versionCode=\"[0-9]+\"/android:versionCode=\"$CODE\"/; s/android:versionName=\"[^\"]+\"/android:versionName=\"$VERSION\"/" build/proj/AndroidManifest.xml
sed -i.bak -E "s/versionCode: .*/versionCode: $CODE/; s/versionName: .*/versionName: \"$VERSION\"/" build/proj/apktool.yml
rm -f build/proj/*.bak
javac -nowarn -encoding UTF-8 --release 8 -d build/stubs $(find stubs -name '*.java')
javac -nowarn -encoding UTF-8 --release 8 -cp build/stubs -d build/classes $(find src -name '*.java')
java -cp "$T/dx.jar" com.android.dx.command.Main --dex --min-sdk-version=21 --output=build/proj/classes.dex build/classes
java -jar "$T/apktool.jar" b build/proj -o build/out/unsigned.apk >/dev/null

if [ -n "${PANDORA_KEYSTORE:-}" ]; then
  KS="$PANDORA_KEYSTORE"; PASS="${PANDORA_KEYSTORE_PASSWORD:?set PANDORA_KEYSTORE_PASSWORD}"; ALIAS="${PANDORA_KEY_ALIAS:-netrunner}"
else
  KS="$T/debug.jks"; PASS=android; ALIAS=debug
  [ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass "$PASS" -keypass "$PASS" -alias "$ALIAS" -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Pandora Dee Debug" >/dev/null
  echo "Signing with a DEBUG key (set PANDORA_KEYSTORE for a release build)."
fi
java -jar "$T/uber-apk-signer.jar" -a build/out/unsigned.apk --ks "$KS" --ksAlias "$ALIAS" --ksPass "$PASS" --ksKeyPass "$PASS" -o build/out/signed | grep -E "signature verified|SHA256:" || true
[ -n "$OUT" ] || { mkdir -p "$ROOT/dist"; OUT="$ROOT/dist/pandora-dee-window${ID:+-$ID}-$VERSION.apk"; }
cp build/out/signed/*-aligned-signed.apk "$OUT"
echo "$OUT  ($PACKAGE, \"$NAME\")"
