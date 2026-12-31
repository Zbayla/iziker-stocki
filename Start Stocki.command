#!/bin/bash
# Double-click to open Stocki on this Mac. Close this window to stop it.
cd "$(dirname "$0")" || exit 1
URL="http://127.0.0.1:8130"
running() { curl -fs --max-time 2 "$URL/manifest.webmanifest" 2>/dev/null | grep -q Stocki; }

if running; then
  echo "Stocki is already running. Opening it."
  open "$URL"; exit 0
fi
if ! python3 -c "" 2>/dev/null; then
  echo "Python 3 is missing. Run this once, then try again:  xcode-select --install"
  read -r -p "Press Enter to close."; exit 1
fi

python3 -m http.server 8130 --bind 127.0.0.1 --directory site >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
trap 'exit 0' INT TERM HUP
for _ in 1 2 3 4 5 6 7 8 9 10; do running && break; sleep 0.5; done
if ! kill -0 $SERVER 2>/dev/null || ! running; then
  echo "Stocki could not start. Another program may be using port 8130."
  read -r -p "Press Enter to close."; exit 1
fi
echo "Stocki is open at $URL"
echo "Keep this window open while you use it. Close it to stop."
open "$URL"
wait $SERVER
