#!/bin/bash
set -x
sw_vers; csrutil status; swift --version 2>&1 | head -2; system_profiler SPDisplaysDataType | tail -15
swiftc -swift-version 5 -O probe/probe.swift -o /tmp/probe || exit 1
mkdir -p out
/tmp/probe ear > out/ear.txt 2>&1 & sleep 4
head -1 out/ear.txt; L=$(head -1 out/ear.txt); P=$(echo "$L" | sed -E 's/.*pid=([0-9]+).*/\1/'); A=$(echo "$L" | sed -E 's/.* A=([0-9]+).*/\1/'); B=$(echo "$L" | sed -E 's/.* B=([0-9]+).*/\1/')
screencapture -x out/before.png
/tmp/probe send "$P" "$A" "$B" > out/send.txt 2>&1 &
S=$!; tail -f out/ear.txt out/send.txt > out/both.txt & T=$!; sleep 6; screencapture -x out/during.png; wait $S; sleep 1; kill $T
set +x; echo "=== both"; cat out/both.txt
