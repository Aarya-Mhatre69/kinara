#!/bin/bash
cd "$(dirname "$0")"
SP="C:/Users/aarya/AppData/Local/Temp/claude/52ebf7fc44bdb34f/b7e274b4-e577-4780-92a5-5a7db60a7976/scratchpad"
node "$SP/step.mjs" 9390 "location.href='http://localhost:5199/?q=high&tr=9',1" >/dev/null; sleep 20
rm -rf tframes; node capture.mjs 9390 ./tframes 0 '' trailer.js && echo "render done"
