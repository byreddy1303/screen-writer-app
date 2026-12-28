#!/bin/bash
# Prints files into the log, whole, with a fingerprint to check them by.
for f in "$@"; do [ -s "$f" ] || continue; echo "@@@ $(basename "$f") $(shasum -a 256 "$f" | cut -c1-64)"; base64 -b 4000 -i "$f"; echo "@@@ end"; done
