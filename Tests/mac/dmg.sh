#!/bin/bash
# Opens the disk image as a person would, and looks. Only for a machine that is thrown away afterwards.
cd "$(dirname "$0")/../.."; D=$(ls build/Joystick-*.dmg); N=$(basename "$D" .dmg | tr - ' '); shot() { screencapture -x -t jpg "/tmp/out/$1.jpg"; }
osascript -e 'tell application "Google Chrome" to quit' 2>/dev/null; pkill -x Joystick; sleep 1; spctl --status
hdiutil attach "$D" -autoopen >/dev/null 2>&1; open "/Volumes/$N"; sleep 4; shot dmg
# Opened right there, it should say that it wants to be in Applications.
open "/Volumes/$N/Joystick.app" --args --log /tmp/joy3.log; sleep 4; cat /tmp/joy3.log; shot loose; pkill -x Joystick; sleep 1
# As if it had been downloaded: what macOS says to that.
rm -rf /Applications/Joystick.app; cp -R "/Volumes/$N/Joystick.app" /Applications/; xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;" /Applications/Joystick.app
open /Applications/Joystick.app 2>&1; sleep 5; shot refused; pgrep -xl Joystick
osascript -e 'tell application "Finder" to eject (every disk whose name begins with "Joystick")' 2>&1; exit 0
