#!/bin/bash
# Installs the app with its permission already on, and opens it. Only for a machine that is thrown away afterwards.
cd "$(dirname "$0")/../.."; mkdir -p /tmp/out; swiftc -swift-version 5 -O Tests/mac/hand.swift -o build/hand || exit 1
rm -rf /Applications/Joystick.app; cp -R build/Joystick.app /Applications/; csreq -r='identifier "com.kalyan.joystick"' -b /tmp/req.bin
sudo sqlite3 "/Library/Application Support/com.apple.TCC/TCC.db" "INSERT OR REPLACE INTO access VALUES('kTCCServiceAccessibility','com.kalyan.joystick',0,2,4,1,X'$(xxd -p /tmp/req.bin | tr -d '\n')',NULL,0,'UNUSED',NULL,0,1700000000,NULL,NULL,'UNUSED',1700000000);"
defaults write com.kalyan.joystick welcomed -bool true; open /Applications/Joystick.app --args --log /tmp/joy.log; sleep 3; cat /tmp/joy.log; grep -q "allowed true" /tmp/joy.log
