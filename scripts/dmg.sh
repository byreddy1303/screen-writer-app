#!/bin/bash
# Makes the disk image: the app, a shortcut to Applications, and a picture that says what to do.
set -euo pipefail
cd "$(dirname "$0")/.."
V=$(/usr/libexec/PlistBuddy -c 'Print CFBundleShortVersionString' build/Joystick.app/Contents/Info.plist) NAME="Joystick $V" RW=build/rw.dmg DMG="build/Joystick-$V.dmg"
python3 -m venv build/py && build/py/bin/pip -q install ds_store mac_alias
tiffutil -cathidpicheck build/art/window.png build/art/window@2x.png -out build/art/window.tiff
rm -f $RW "$DMG"; hdiutil create -size 40m -fs HFS+ -volname "$NAME" -ov $RW >/dev/null
M="/Volumes/$NAME"; hdiutil attach $RW -nobrowse -noautoopen -mountpoint "$M" >/dev/null
cp -R build/Joystick.app "$M/"; ln -s /Applications "$M/Applications"; mkdir "$M/.background"; cp build/art/window.tiff "$M/.background/"; cp build/Joystick.app/Contents/Resources/Joystick.icns "$M/.VolumeIcon.icns"; SetFile -a C "$M" || true
build/py/bin/python - "$M" <<'P'
import sys
from ds_store import DSStore
from mac_alias import Alias
m = sys.argv[1]
with DSStore.open(m + '/.DS_Store', 'w+') as d:
    d['.']['vSrn'] = ('long', 1)
    d['.']['bwsp'] = dict(ShowStatusBar=False, ShowToolbar=False, ShowTabView=False, ShowPathbar=False, ShowSidebar=False, ContainerShowSidebar=False, PreviewPaneVisibility=False, SidebarWidth=0, WindowBounds='{{240, 200}, {620, 428}}')
    d['.']['icvp'] = dict(viewOptionsVersion=1, backgroundType=2, backgroundImageAlias=Alias.for_file(m + '/.background/window.tiff').to_bytes(), backgroundColorRed=.89, backgroundColorGreen=.92, backgroundColorBlue=.89, gridOffsetX=0., gridOffsetY=0., gridSpacing=100., arrangeBy='none', showIconPreview=True, showItemInfo=False, labelOnBottom=True, textSize=13., iconSize=112., scrollPositionX=0., scrollPositionY=0.)
    d['.']['icvl'] = ('type', b'icnv')
    d['Joystick.app']['Iloc'] = (160, 195); d['Applications']['Iloc'] = (460, 195)
    for i, n in enumerate(('.background', '.VolumeIcon.icns', '.DS_Store', '.fseventsd', '.Trashes')): d[n]['Iloc'] = (100 + i * 110, 900)
P
sync; hdiutil detach "$M" >/dev/null || (sleep 3; hdiutil detach -force "$M" >/dev/null)
hdiutil convert $RW -format UDZO -imagekey zlib-level=9 -o "$DMG" >/dev/null; rm $RW
hdiutil verify "$DMG" 2>&1 | tail -1
# It must open, and hold the same app with its signature whole.
T=$(mktemp -d); hdiutil attach "$DMG" -nobrowse -readonly -mountpoint "$T" >/dev/null; diff -r build/Joystick.app "$T/Joystick.app" && codesign --verify --strict "$T/Joystick.app" && readlink "$T/Applications"; ls -la "$T"; hdiutil detach "$T" >/dev/null
ls -la "$DMG"
