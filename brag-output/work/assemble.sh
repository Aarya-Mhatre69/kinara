#!/bin/bash
# frames + score -> brag.mp4; poster = settled title frame, baked in as frame 0; README gif preview
set -e
cd "$(dirname "$0")"
OUT=..; N=$(ls frames | wc -l); echo "frames: $N"
POSTER=frames/f00140.png   # KINARA wordmark fully settled (t = 4.67 s)
ffmpeg -v error -y -i "$POSTER" -q:v 2 $OUT/brag.jpg
cp frames/f00000.png frame0.bak.png; cp "$POSTER" frames/f00000.png   # replace (not add) frame 0, so duration and sync stay
ffmpeg -v error -y -framerate 30 -i frames/f%05d.png -i score.wav -c:v libx264 -preset slow -crf 18 -pix_fmt yuv420p -profile:v high -movflags +faststart -c:a aac -b:a 192k -shortest $OUT/brag.mp4
cp frame0.bak.png frames/f00000.png
# README preview: 4 short moments, 12 fps, 720 wide
ffmpeg -v error -y -i $OUT/brag.mp4 -filter_complex "[0:v]trim=1:3.4,setpts=PTS-STARTPTS[a];[0:v]trim=7.2:9.6,setpts=PTS-STARTPTS[b];[0:v]trim=11:13.2,setpts=PTS-STARTPTS[c];[0:v]trim=17.6:19.6,setpts=PTS-STARTPTS[d];[a][b][c][d]concat=n=4:v=1,fps=12,scale=720:-1:flags=lanczos,split[x][y];[x]palettegen=max_colors=160:stats_mode=diff[p];[y][p]paletteuse=dither=sierra2_4a" $OUT/preview.gif
ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames,width,height,r_frame_rate -show_entries format=duration -of compact=p=0 $OUT/brag.mp4
ls -la $OUT/brag.mp4 $OUT/brag.jpg $OUT/preview.gif
