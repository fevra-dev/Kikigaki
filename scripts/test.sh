#!/bin/sh
# Headless browser tests (needs: pip install playwright; Chrome at $CHROME or /usr/bin/google-chrome).
set -e
cd "$(dirname "$0")/.."
python3 -m http.server 8765 -d www >/dev/null 2>&1 & S=$!
trap 'kill $S' EXIT
sleep 1
node tests/features.mjs
if command -v ffmpeg >/dev/null; then                    # sample files for the audio-import test
  mkdir -p /tmp/imp && cd /tmp/imp
  ffmpeg -v error -y -f lavfi -i "sine=f=330:d=45" -f lavfi -i "anoisesrc=d=45:a=0.05" -filter_complex "[0][1]amix=2,pan=stereo|c0=c0|c1=c0" -c:a aac -b:a 128k recorder.m4a
  ffmpeg -v error -y -f lavfi -i "sine=f=880:d=5" -c:a libmp3lame -b:a 128k chirp.mp3
  ffmpeg -v error -y -f lavfi -i "anoisesrc=d=10:c=pink:a=0.2" -ar 44100 -ac 2 rain.wav
  echo "not audio" > notes.txt
  touch -t 202611010730 recorder.m4a; touch -t 202611041800 chirp.mp3
  cd - >/dev/null; IMPORT=import_audio
fi
for t in encoders web_fixes web_flow store native export_metadata place_touch tap_stop seal_settle location_off gap_width playhead_axis previews $IMPORT ${IMPORT:+ink_playhead}; do echo "== $t"; python3 tests/$t.py; done
