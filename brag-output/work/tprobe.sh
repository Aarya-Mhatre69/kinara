#!/bin/bash
cd "$(dirname "$0")"
SP="C:/Users/aarya/AppData/Local/Temp/claude/52ebf7fc44bdb34f/b7e274b4-e577-4780-92a5-5a7db60a7976/scratchpad"
node "$SP/step.mjs" 9390 "location.href='http://localhost:5199/?q=high&tr=1',1" >/dev/null; sleep 20
rm -rf tprobe
for f in 236 255; do timeout 120 node capture.mjs 9390 ./tprobe $f $((f+1)) trailer.js >/dev/null; echo "probe $f"; done
echo "probe done"
