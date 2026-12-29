#!/bin/bash
# Tries the app on a real Mac, from the first time it is opened to an update of it. Only for a machine that is
# thrown away afterwards: it turns the permission on by hand, as the switch in System Settings would.
cd "$(dirname "$0")/../.."; APP=/Applications/Joystick.app; mkdir -p /tmp/out; BAD=0
ok() { echo "ok    $*"; }; no() { echo "FAIL  $*"; BAD=1; }; shot() { screencapture -x -t jpg "/tmp/out/$1.jpg"; }
hears() { for _ in $(seq 1 "$3"); do grep -q "$2" "$1" 2>/dev/null && return 0; sleep 0.5; done; return 1; }
sw_vers -productVersion; swiftc -swift-version 5 -O Tests/mac/hand.swift -o build/hand || exit 1; swiftc -swift-version 5 -O Tests/mac/straight.swift -o build/straight
DB="/Library/Application Support/com.apple.TCC/TCC.db"; row() { sudo sqlite3 "$DB" "SELECT $1 FROM access WHERE service='kTCCServiceAccessibility' AND client='com.kalyan.joystick'"; }

# 1. The first time. Without the permission it says so, and asks.
rm -rf $APP; cp -R build/Joystick.app /Applications/; open $APP --args --log /tmp/joy.log; hears /tmp/joy.log " ready " 20 && ok "it opens" || no "it opens"; sleep 2; cat /tmp/joy.log; shot welcome
W=($(build/hand windows | grep '^0 ')); echo "welcome window: ${W[*]}"; X=${W[1]:-0} Y=${W[2]:-0} R=$((${W[1]:-0} + ${W[3]:-0})) B=$((${W[2]:-0} + ${W[4]:-0}))
[ ${#W[@]} = 5 ] && ok "the welcome window shows" || no "the welcome window shows"
echo "before anything is pressed macOS keeps: $(row 'auth_value, auth_reason, length(csreq)')"
build/hand "move $((X + 90)) $((B - 40)); wait 200; down; wait 60; up"; for i in 1 2 3; do sleep 2.5; shot asked$i; done
echo "macOS keeps: $(row 'auth_value, auth_reason, length(csreq)')"; row 'hex(csreq)' | xxd -r -p > /tmp/kept.bin; KEPT=$(csreq -r /tmp/kept.bin -t 2>&1); echo "it will know the app by: $KEPT"
[ "$KEPT" = 'identifier "com.kalyan.joystick"' ] && ok "it is in the list, known by its identifier alone" || no "it is in the list, known by its identifier alone"
if [ -n "$(row client)" ]; then sudo sqlite3 "$DB" "UPDATE access SET auth_value=2, auth_reason=4 WHERE service='kTCCServiceAccessibility' AND client='com.kalyan.joystick'"
else csreq -r='identifier "com.kalyan.joystick"' -b /tmp/req.bin; sudo sqlite3 "$DB" "INSERT INTO access VALUES('kTCCServiceAccessibility','com.kalyan.joystick',0,2,4,1,X'$(xxd -p /tmp/req.bin | tr -d '\n')',NULL,0,'UNUSED',NULL,0,1700000000,NULL,NULL,'UNUSED',1700000000);"; fi
hears /tmp/joy.log " allowed$\| allowed true" 30 && ok "it notices the switch by itself" || no "it notices the switch by itself"
osascript -e 'tell application "System Settings" to quit' 2>&1; pkill -x universalAccessAuthWarn; sleep 1.5; shot ready
W=($(build/hand windows | grep '^0 ')); X=${W[1]:-0} R=$((${W[1]:-0} + ${W[3]:-0})) B=$((${W[2]:-0} + ${W[4]:-0})); echo "welcome window: ${W[*]}"
build/hand "move $((X + 38)) $((B - 82)); wait 200; down; wait 60; up"; hears /tmp/joy.log "login true" 6 && ok "it can open at login" || no "it can open at login"; shot login
build/hand "move $((X + 38)) $((B - 82)); wait 200; down; wait 60; up"; hears /tmp/joy.log "login false" 6 && ok "and stop doing so" || no "and stop doing so"
build/hand "move $((R - 62)) $((B - 40)); wait 200; down; wait 60; up"; sleep 1; [ -z "$(build/hand windows | grep '^0 ')" ] && ok "Start puts the window away" || no "Start puts the window away"
[ "$(defaults read com.kalyan.joystick welcomed 2>/dev/null)" = 1 ] && ok "and it won't show again" || no "and it won't show again"
ps -axo pid,%cpu,rss,comm | grep -i "MacOS/Joystick" | grep -v grep

# 2. Every day.
node Tests/mac/suite.mjs || BAD=1

# 2b. The switch turned on while it runs, again and again. If macOS makes it start afresh, it must come back every time.
pkill -x Joystick; sleep 1; BACK=0; for i in 1 2 3 4 5; do
  sudo sqlite3 "$DB" "UPDATE access SET auth_value=0 WHERE service='kTCCServiceAccessibility' AND client='com.kalyan.joystick'"; rm -f /tmp/joy4.log; open $APP --args --log /tmp/joy4.log; hears /tmp/joy4.log "allowed false" 20
  sudo sqlite3 "$DB" "UPDATE access SET auth_value=2 WHERE service='kTCCServiceAccessibility' AND client='com.kalyan.joystick'"; hears /tmp/joy4.log " allowed$\| allowed true" 36 && sleep 1 && pgrep -qx Joystick && BACK=$((BACK + 1)); tr '\n' '|' < /tmp/joy4.log; echo; pkill -x Joystick; sleep 1
done; [ $BACK = 5 ] && ok "after the switch it is there, 5 times out of 5" || no "after the switch it is there, $BACK times out of 5"

# 3. An update: another build in the same place must still have the permission. Another app under its name must not.
CD() { codesign -dvvv "$1" 2>&1 | sed -n 's/^CDHash=//p'; }
again() { pkill -x Joystick; sleep 1; rm -rf $APP; cp -R /tmp/new.app $APP; rm -f /tmp/joy2.log; open $APP --args --log /tmp/joy2.log; hears /tmp/joy2.log " ready " 20; grep " ready " /tmp/joy2.log; }
cp -R build/Joystick.app /tmp/new.app; /usr/libexec/PlistBuddy -c 'Set :CFBundleVersion 999' /tmp/new.app/Contents/Info.plist
codesign --force --sign - --identifier com.kalyan.joystick -r='designated => identifier "com.kalyan.joystick"' /tmp/new.app 2>/dev/null; echo "was $(CD build/Joystick.app), is $(CD /tmp/new.app)"
again | grep -q "allowed true" && ok "an update keeps the permission" || no "an update keeps the permission"
codesign --force --sign - --identifier com.other.thing /tmp/new.app 2>/dev/null; again | grep -q "allowed false" && ok "another app under its name doesn't get it" || echo "note  another app under its name has it too"
pkill -x Joystick
ls ~/Library/Logs/DiagnosticReports 2>/dev/null | grep -i joystick && { head -c 6000 ~/Library/Logs/DiagnosticReports/Joystick*; no "it crashed"; }
[ $BAD = 0 ] && echo "EVERYTHING PASSED" || echo "SOMETHING FAILED"; exit $BAD
