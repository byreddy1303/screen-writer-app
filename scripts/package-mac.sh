#!/bin/bash
# Makes Kalam.app for Apple Silicon and zips it. On a Mac, `npm run mac:package` makes a DMG as well.
# Elsewhere this signs with rcodesign (https://github.com/indygreg/apple-platform-rs), because
# Apple Silicon won't run code that isn't signed at all. The signature is ad hoc: it names nobody.
set -euo pipefail
cd "$(dirname "$0")/.."
SIGN=${RCODESIGN:-rcodesign} ARCH=${1:-arm64} OUT=release/mac${1:+-$1}
[ "$ARCH" = arm64 ] && OUT=release/mac-arm64
rm -rf "$OUT"
npm run build
npx electron-builder --mac dir "--$ARCH" --publish never -c.mac.identity=null
"$SIGN" sign "$OUT/Kalam.app"
VERSION=$(node -p 'require("./package.json").version')
( cd "$OUT" && rm -f "../Kalam-$VERSION-$ARCH.zip" && zip -qry "../Kalam-$VERSION-$ARCH.zip" Kalam.app )
echo "release/Kalam-$VERSION-$ARCH.zip"
