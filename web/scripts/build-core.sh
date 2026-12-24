#!/usr/bin/env bash
# The C++ core as an ES module, dropped where src/core/load.ts imports it.
# Needs emsdk on PATH (source emsdk_env.sh), or at ~/emsdk.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
if ! command -v emcmake >/dev/null; then
	# shellcheck disable=SC1090
	source "${EMSDK:-$HOME/emsdk}/emsdk_env.sh" >/dev/null 2>&1
fi
build="$here/../cpp/build-core"
emcmake cmake -S "$here/../cpp" -B "$build" -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build "$build" --target forcetris_web -j4
mkdir -p "$here/src/core/wasm"
cp "$build/forcetris_web.mjs" "$build/forcetris_web.wasm" "$here/src/core/wasm/"
ls -la "$here/src/core/wasm"
