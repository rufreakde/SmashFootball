#!/usr/bin/env bash
# Build the copy of Smash Football that friends get on a USB stick.
# It runs from any folder: no server and no internet needed. Open index.html.
#
#   ./build-release.sh            version = today's date
#   ./build-release.sh 2.1        version = 2.1
#
# Output: Build_Release/SmashFootball/ and Build_Release/SmashFootball-<version>.zip
set -euo pipefail
cd "$(dirname "$0")"

VERSION="${1:-$(date +%Y.%m.%d)}"
OUT="Build_Release"
APP="$OUT/SmashFootball"

rm -rf "$APP" "$OUT"/SmashFootball-*.zip
mkdir -p "$APP"
cp SSF-Web/index.html SSF-Web/app.css SSF-Web/app.js SSF-Web/favicon.ico "$APP"/
cp -R SSF-Web/assets SSF-Web/fonts "$APP"/
find "$APP" -name '.DS_Store' -delete

# The ?v=N on the CSS/JS links only helps web servers; a local file does not need it.
perl -pi -e 's/(app\.(?:css|js))\?v=\d+/$1/g' "$APP/index.html"

echo "$VERSION" > "$APP/VERSION.txt"
cat > "$APP/How to start.txt" <<TXT
Smash Football $VERSION

How to start
1. Copy this whole folder to your computer (or start it from the USB stick).
2. Double-click index.html.
3. It opens in your web browser. No internet is needed.

Your players and the league are saved in this browser on this computer.

So startest du es
1. Kopiere den ganzen Ordner auf deinen Computer (oder starte direkt vom USB-Stick).
2. Doppelklick auf index.html.
3. Es öffnet sich im Browser. Internet ist nicht nötig.
TXT

(cd "$OUT" && zip -qrX "SmashFootball-$VERSION.zip" SmashFootball)
echo "Built $APP and $OUT/SmashFootball-$VERSION.zip"
