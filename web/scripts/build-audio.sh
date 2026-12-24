#!/usr/bin/env bash
# The repository's wav and ogg as AAC, which every phone can decode, into
# src/audio/files. The result is committed: nobody needs ffmpeg to build.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
out="$here/src/audio/files"
mkdir -p "$out"
rm -f "$out"/*.m4a
for wav in "$here"/../sound/*.wav; do
	name="$(basename "$wav" .wav)"
	# Nothing in the game rings these.
	case "$name" in finesse | pressure) continue ;; esac
	ffmpeg -v error -y -i "$wav" -ac 1 -ar 44100 -c:a aac -b:a 72k -map_metadata -1 -movflags +faststart "$out/$name.m4a"
done
ffmpeg -v error -y -i "$here/../music/tetris.ogg" -ac 1 -ar 32000 -c:a aac -b:a 48k -map_metadata -1 -movflags +faststart "$out/music.m4a"
du -ch "$out"/*.m4a | tail -1
