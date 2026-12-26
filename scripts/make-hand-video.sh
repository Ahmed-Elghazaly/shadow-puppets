#!/usr/bin/env bash
# Builds a fake-camera video for the end-to-end test "real hands on camera
# become puppets", from MediaPipe's own public sample photos:
#   0–5 s   the V sign ("victory.jpg"), which is the rabbit shadow;
#   5–10 s  two open hands side by side with their thumbs together (a
#           composite of "left_hands.jpg" and "right_hands.jpg"): the bird.
# Needs curl and ffmpeg. Usage: scripts/make-hand-video.sh [output.y4m]
set -euo pipefail
out="${1:-hands.y4m}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
for f in victory left_hands right_hands; do
  curl -sSfL -o "$work/$f.jpg" "https://storage.googleapis.com/mediapipe-assets/$f.jpg"
done
ffmpeg -loglevel error -y -i "$work/victory.jpg" \
  -vf "scale=-2:400,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=0xe9e6e1" "$work/rabbit.png"
ffmpeg -loglevel error -y -i "$work/left_hands.jpg" -i "$work/right_hands.jpg" \
  -filter_complex "[0]crop=345:382:0:0[a];[1]crop=345:382:375:0[b];[a][b]hstack=2,scale=600:-2,pad=640:480:(ow-iw)/2:(oh-ih)/2:color=white" \
  "$work/bird.png"
ffmpeg -loglevel error -y \
  -loop 1 -t 5 -i "$work/rabbit.png" -loop 1 -t 5 -i "$work/bird.png" \
  -filter_complex "[0]setsar=1[a];[1]setsar=1[b];[a][b]concat=n=2:v=1,fps=30,format=yuv420p" "$out"
echo "Wrote $out"
