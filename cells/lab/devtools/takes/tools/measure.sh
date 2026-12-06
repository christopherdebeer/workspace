#!/bin/bash
# measure.sh <name> <url> <start.jpg> <end.jpg>
H=${TAKES_DIR:-/tmp/takes}; S=$H/gen
curl -s -o $S/$1.mp4 "$2"
cd /home/user/workspace/cells/lab && node devtools/dialogue-clip.mjs $S/$1.mp4 --start=$H/$3 --end=$H/$4 --out=$S 2>&1 | tail -5
N=$(ffprobe -v error -count_frames -select_streams v -show_entries stream=nb_read_frames -of csv=p=0 $S/$1.mp4)
SEL=$(python3 -c "n=$N;print('+'.join('eq(n\\\\,%d)'%round(i*(n-1)/7) for i in range(8)))")
ffmpeg -loglevel error -y -i $S/$1.mp4 -vf "select='$SEL',scale=480:-1,tile=4x2" -vsync 0 -frames:v 1 $S/$1-grid.jpg
