#!/bin/bash
# Opens the disk image as a person would, and looks. Only for a machine that is thrown away afterwards.
cd "$(dirname "$0")/../.."; D=$(ls build/Joystick-*.dmg); N=$(basename "$D" .dmg | tr - ' '); shot() { screencapture -x -t jpg "/tmp/out/$1.jpg"; }
# macOS may stop anything here to ask a question that nobody answers.
soon() { local n=$1 p; shift; "$@" & p=$!; for _ in $(seq 1 $((n * 5))); do kill -0 $p 2>/dev/null || return 0; sleep 0.2; done; echo "(still waiting: $*)"; kill -9 $p 2>/dev/null; }
pkill -x "Google Chrome"; pkill -x Joystick; sleep 1; spctl --status; mkdir -p /tmp/out
soon 40 hdiutil attach "$D" -noautoopen; soon 10 open "/Volumes/$N"; sleep 4; shot dmg
# Opened right there, it should say that it wants to be in Applications.
soon 10 open "/Volumes/$N/Joystick.app" --args --log /tmp/joy3.log; sleep 3; cat /tmp/joy3.log; shot loose; pkill -x Joystick; sleep 1
# As if it had been downloaded: what macOS says to that.
rm -rf /Applications/Joystick.app; cp -R "/Volumes/$N/Joystick.app" /Applications/; xattr -w com.apple.quarantine "0083;$(printf %x "$(date +%s)");Safari;" /Applications/Joystick.app
soon 6 open /Applications/Joystick.app; shot refused; pgrep -xl Joystick; exit 0
