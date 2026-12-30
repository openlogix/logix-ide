#!/usr/bin/env bash

# The app test: starts a test copy of the real Logix IDE, with the real
# Logix Engine and FPGA tools, clicks through it and checks what it does
# (ui/app-test/). It has its own data and projects folders, in
# src-tauri/target/app-test/, so your Logix IDE, which may be open, isn't
# touched. Not part of scripts/test.sh; GitHub runs it every day, without a
# board (.github/workflows/app-test.yaml). On Linux without a screen, start
# it with xvfb-run.
#
#   scripts/test-app.sh                 Everything that needs no board
#   scripts/test-app.sh --board <id>    Also upload, the Serial Monitor and the
#                                       debugger, on a connected board (its
#                                       catalog ID, such as icesugar-1-5).
#                                       REPLACES the board's design. Repeat
#                                       it for more boards.
#     --only-boards                   Only the board steps

set -e
cd "$(dirname "$0")/.."

boards=()
only=()
while [ $# -gt 0 ]; do
  case "$1" in
    --board)
      [ $# -ge 2 ] && [ -n "$2" ] || { echo "--board needs a board's catalog ID" >&2; exit 2; }
      boards+=("$2")
      shift 2
      ;;
    --only-boards)
      only=(--only-boards)
      shift
      ;;
    -h | --help)
      sed -n '3,20p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $1 (see --help)" >&2
      exit 2
      ;;
  esac
done
if [ ${#only[@]} -gt 0 ] && [ ${#boards[@]} -eq 0 ]; then
  echo "--only-boards needs --board" >&2
  exit 2
fi
for board in "${boards[@]}"; do
  for example in blinky serial debugger-demo; do
    if [ ! -d "examples/$board/$example" ]; then
      echo "The board steps need the $example example, which $board doesn't have." >&2
      exit 2
    fi
  done
done

export PATH=/opt/homebrew/opt/rustup/bin:$PATH
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm install
fi

# A build folder of its own: a Logix IDE that scripts/run.sh started keeps
# its program. The version is an old release's, so there's a newer one to
# tell about.
here=$PWD
exe=
case "$(uname)" in
  # Git's bash: a path that Node.js and Cargo understand.
  MINGW* | MSYS*)
    here=$(cygpath -m "$PWD")
    exe=.exe
    ;;
esac
work=$here/src-tauri/target/app-test
npm run build
LOGIX_IDE_BUILD_VERSION=2026-12-12 cargo build --manifest-path src-tauri/Cargo.toml \
  --features test-control --target-dir "$work/build"
node ui/app-test/run.mjs "$work/build/debug/logix-ide$exe" "$work" "${only[@]}" "${boards[@]}"
