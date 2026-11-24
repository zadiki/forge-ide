#!/bin/bash
# Builds the Windows installer (dist/win/Forge-Setup-<version>.exe) and a portable ZIP on Linux, without Wine:
# electron-builder makes the app folder, then NSIS's Linux compiler wraps it in an installer.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
rm -rf dist/win-unpacked dist/win && mkdir -p dist/win
npx electron-builder --win dir --x64 --publish never
NSIS=$(ls -d "$HOME"/.cache/electron-builder/nsis/nsis-3* | head -1)
NSISDIR="$NSIS" "$NSIS/linux/makensis" -V2 -DVERSION="$VERSION" -DSRCDIR="$PWD/dist/win-unpacked" \
  -DOUTFILE="$PWD/dist/win/Forge-Setup-$VERSION.exe" -DICON="$PWD/build/icon.ico" build/forge-installer.nsi
ZIP=$(ls node_modules/7zip-bin/linux/x64/7za)
(cd dist && rm -rf "Forge-$VERSION-win-x64" && cp -r win-unpacked "Forge-$VERSION-win-x64" && "$OLDPWD/$ZIP" a -tzip -mx=7 "win/Forge-$VERSION-win-x64-portable.zip" "Forge-$VERSION-win-x64" >/dev/null && rm -rf "Forge-$VERSION-win-x64")
ls -la dist/win
