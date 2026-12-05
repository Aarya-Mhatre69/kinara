#!/bin/bash
cd "$(dirname "$0")"
SP="C:/Users/aarya/AppData/Local/Temp/claude/52ebf7fc44bdb34f/b7e274b4-e577-4780-92a5-5a7db60a7976/scratchpad"
node "$SP/step.mjs" 9390 "location.href='http://localhost:5199/?q=high&film=3',1" >/dev/null; sleep 20
rm -rf probe
for f in 60 150 262 352 412 480 552 640; do timeout 120 node capture.mjs 9390 ./probe $f $((f+1)) >/dev/null; echo "probe $f"; done
cd probe && ffmpeg -v error -y $(for f in 60 150 262 352 412 480 552 640; do echo -n "-i f$(printf %05d $f).png "; done) -filter_complex "[0]scale=480:-1[a];[1]scale=480:-1[b];[2]scale=480:-1[c];[3]scale=480:-1[d];[4]scale=480:-1[e];[5]scale=480:-1[f];[6]scale=480:-1[g];[7]scale=480:-1[h];[a][b][c][d]hstack=4[r1];[e][f][g][h]hstack=4[r2];[r1][r2]vstack" ../stills_new.jpg && echo "probe done"
