#!/bin/bash
# Tries the app on a real Mac. Only for a machine that is thrown away afterwards: it gives the app its permission by hand.
cd "$(dirname "$0")/../.."; APP=build/Joystick.app; mkdir -p /tmp/out
sw_vers -productVersion; swiftc -swift-version 5 -O Tests/mac/hand.swift -o build/hand || exit 1
DB="/Library/Application Support/com.apple.TCC/TCC.db"; sudo sqlite3 "$DB" ".schema access" | tr '\n' ' ' | cut -c1-900; echo
REQ=$(codesign -d -r- $APP 2>&1 | sed -n 's/^designated => //p'); echo "requirement: $REQ"; csreq -r="$REQ" -b /tmp/req.bin; HEX=$(xxd -p /tmp/req.bin | tr -d '\n')
sudo sqlite3 "$DB" "INSERT OR REPLACE INTO access VALUES('kTCCServiceAccessibility','com.kalyan.joystick',0,2,4,1,X'$HEX',NULL,0,'UNUSED',NULL,0,1700000000,NULL,NULL,'UNUSED',1700000000);" && echo "permission given"
rm -rf /Applications/Joystick.app; cp -R $APP /Applications/; defaults write com.kalyan.joystick welcomed -bool true
open /Applications/Joystick.app --args --log /tmp/joy.log; sleep 4; cat /tmp/joy.log; screencapture -x -t jpg /tmp/out/first.jpg; ps -axo pid,%cpu,rss,comm | grep -i "MacOS/Joystick" | grep -v grep
[ -f Tests/mac/suite.mjs ] && { node Tests/mac/suite.mjs; R=$?; }
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i joystick && { head -c 6000 ~/Library/Logs/DiagnosticReports/Joystick*; R=1; }
exit ${R:-0}
