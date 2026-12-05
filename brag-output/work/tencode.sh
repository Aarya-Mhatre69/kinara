#!/bin/bash
# trailer frames -> animated WebP (README hero), GIF fallback, and an MP4 copy
set -e; cd "$(dirname "$0")"; OUT=../../docs/media
ffmpeg -v error -y -framerate 24 -i tframes/f%05d.png -vf "fps=20,scale=960:-1:flags=lanczos" -c:v libwebp_anim -lossless 0 -q:v 62 -compression_level 6 -loop 0 $OUT/trailer.webp
ffmpeg -v error -y -framerate 24 -i tframes/f%05d.png -vf "fps=12,scale=640:-1:flags=lanczos,split[x][y];[x]palettegen=max_colors=160:stats_mode=diff[p];[y][p]paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle" -loop 0 $OUT/trailer.gif
ffmpeg -v error -y -framerate 24 -i tframes/f%05d.png -c:v libx264 -crf 20 -preset slow -pix_fmt yuv420p -movflags +faststart $OUT/trailer.mp4
ls -la $OUT/trailer.*
