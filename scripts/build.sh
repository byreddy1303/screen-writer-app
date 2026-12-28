#!/bin/bash
# Makes build/Joystick.app on a Mac with Apple's own tools, for Apple chips and Intel alike.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=build APP=build/Joystick.app; rm -rf $OUT; mkdir -p $APP/Contents/MacOS $APP/Contents/Resources
swiftc -swift-version 5 -O Sources/Engine.swift Tests/engine/main.swift -o $OUT/engine-test
$OUT/engine-test Tests/pulls.json
for a in arm64 x86_64; do swiftc -swift-version 5 -O -whole-module-optimization -target $a-apple-macos14.0 Sources/*.swift -o $OUT/$a; done
lipo -create $OUT/arm64 $OUT/x86_64 -output $APP/Contents/MacOS/Joystick; rm $OUT/arm64 $OUT/x86_64
cp Resources/Info.plist $APP/Contents/; cp -R Resources/Fonts $APP/Contents/Resources/; printf 'APPL????' > $APP/Contents/PkgInfo
swiftc -swift-version 5 Sources/Engine.swift Sources/Prefs.swift Sources/Knob.swift Tools/icon/main.swift -o $OUT/icon
mkdir -p $OUT/art && $OUT/icon $OUT/art && iconutil -c icns $OUT/art/Joystick.iconset -o $APP/Contents/Resources/Joystick.icns
# Nobody's name is in the signature. Its requirement asks only for the app's identifier, so that macOS
# still knows the app after an update and the permission doesn't have to be given again.
codesign --force --sign - --identifier com.kalyan.joystick -r='designated => identifier "com.kalyan.joystick"' $APP
codesign --verify --strict --verbose=2 $APP; codesign -d -r- $APP 2>&1 | tail -1; du -sh $APP; lipo -archs $APP/Contents/MacOS/Joystick
