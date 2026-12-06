#!/usr/bin/env bash
#
# Runs Logix IDE in development mode (live reload).
#
#   scripts/run.sh [options]
#
#     (no options)                   Run with the releases the remote config names
#     --engine-repo-dir <clone>      Build a logix-engine clone (cargo build) and use it
#                                    (LOGIX_DEV_ENGINE_FOLDER=<clone>/target/debug)
#     --core-repo-dir <clone>        Run a logix-core clone's scripts/build-dev.sh and use its
#                                    output (LOGIX_DEV_ENGINE_CORE_FOLDER)
#     --core-folder <folder>         Use an unpacked logix-core folder (LOGIX_DEV_ENGINE_CORE_FOLDER)
#     --catalog-repo-dir <clone>     Use a logix-catalog clone (LOGIX_DEV_CATALOG_FOLDER)
#     --examples-local               Use this repo's examples/ (LOGIX_DEV_IDE_EXAMPLES_FOLDER)
#     --print-env                    Prepare and print the LOGIX_* variables in effect, then exit
#     -h, --help                     Show this help
#
# Each option replaces one package with a local one, through its
# LOGIX_DEV_<PACKAGE>_FOLDER variable (the website repo's CLAUDE.md); give
# each clone's own path, wherever it is. Variables already set in the
# environment are passed on as they are. With every package local, nothing
# is downloaded.

# On macOS it runs without LANG, LC_ALL and LC_CTYPE, as an app started from
# Finder does (see the end of the script).
#
# A local engine keeps its packages in ~/.logix/ide/dev/engine-data, apart
# from the released engine's. Restart the script after changing the engine
# or logix-core.

set -e

usage() {
  cat <<'EOF'
scripts/run.sh [options]

  (no options)                   Run with the releases the remote config names
  --engine-repo-dir <clone>      Build a logix-engine clone (cargo build) and use it
                                 (LOGIX_DEV_ENGINE_FOLDER=<clone>/target/debug)
  --core-repo-dir <clone>        Run a logix-core clone's scripts/build-dev.sh and use its
                                 output (LOGIX_DEV_ENGINE_CORE_FOLDER)
  --core-folder <folder>         Use an unpacked logix-core folder (LOGIX_DEV_ENGINE_CORE_FOLDER)
  --catalog-repo-dir <clone>     Use a logix-catalog clone (LOGIX_DEV_CATALOG_FOLDER)
  --examples-local               Use this repo's examples/ (LOGIX_DEV_IDE_EXAMPLES_FOLDER)
  --print-env                    Prepare and print the LOGIX_* variables in effect, then exit
  -h, --help                     Show this help

Each option replaces one package with a local one; see the top of the script.
EOF
}

for dir in /opt/homebrew/bin "$HOME/.cargo/bin" /opt/homebrew/opt/rustup/bin; do
  if [ -d "$dir" ]; then
    case ":$PATH:" in
      *":$dir:"*) ;;
      *) PATH="$dir:$PATH" ;;
    esac
  fi
done
export PATH

caller_pwd="$(pwd)"
repo_root="$(cd "$(dirname "$0")/.." && pwd)"

resolve_user_path() {
  case "$1" in
    /*) printf '%s\n' "$1" ;;
    *) printf '%s/%s\n' "$caller_pwd" "$1" ;;
  esac
}

engine_repo_dir=""
core_repo_dir=""
core_folder=""
catalog_repo_dir=""
examples_local=0
print_env=0

while [ $# -gt 0 ]; do
  case "$1" in
    --engine-repo-dir)
      [ $# -ge 2 ] && [ -n "$2" ] || { echo "--engine-repo-dir needs a folder" >&2; exit 2; }
      engine_repo_dir="$(resolve_user_path "$2")"
      shift 2
      ;;
    --core-repo-dir)
      [ $# -ge 2 ] && [ -n "$2" ] || { echo "--core-repo-dir needs a folder" >&2; exit 2; }
      core_repo_dir="$(resolve_user_path "$2")"
      shift 2
      ;;
    --core-folder)
      [ $# -ge 2 ] && [ -n "$2" ] || { echo "--core-folder needs a folder" >&2; exit 2; }
      core_folder="$(resolve_user_path "$2")"
      shift 2
      ;;
    --catalog-repo-dir)
      [ $# -ge 2 ] && [ -n "$2" ] || { echo "--catalog-repo-dir needs a folder" >&2; exit 2; }
      catalog_repo_dir="$(resolve_user_path "$2")"
      shift 2
      ;;
    --examples-local)
      examples_local=1
      shift
      ;;
    --print-env)
      print_env=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown argument: $1 (try $0 --help)" >&2
      exit 2
      ;;
  esac
done

if [ -n "$core_repo_dir" ] && [ -n "$core_folder" ]; then
  echo "Use either --core-repo-dir or --core-folder, not both." >&2
  exit 2
fi

# One development run at a time. A second one would fail later with Vite's
# "Error: Port 1420 is already in use", after building the engine, so check
# first and say what's running and how to stop it. (An installed Logix IDE
# doesn't use the port: it can run next to this one. A second installed one
# brings the first forward instead, in lib.rs.)
port_in_use() {
  (exec 3<>"/dev/tcp/localhost/$1") 2>/dev/null
}
if [ "$print_env" -eq 0 ] && port_in_use 1420; then
  {
    echo "Logix IDE is already running in development: its port, 1420, is in use."
    if command -v lsof >/dev/null 2>&1; then
      for pid in $(lsof -nP -t -iTCP:1420 -sTCP:LISTEN 2>/dev/null | sort -u); do
        echo "  Process $pid: $(ps -o command= -p "$pid" 2>/dev/null | cut -c1-120)"
      done
    fi
    echo "Quit that Logix IDE (or press Ctrl+C in the terminal running its scripts/run.sh) and try again."
  } >&2
  exit 1
fi

# Run from the repo root, wherever the script is called from.
cd "$repo_root"

if [ "$print_env" -eq 0 ]; then
  set -x
fi

if [ -n "$engine_repo_dir" ]; then
  [ -f "$engine_repo_dir/Cargo.toml" ] || { echo "Not a logix-engine clone: $engine_repo_dir" >&2; exit 2; }
  (cd "$engine_repo_dir" && cargo build >&2)
  export LOGIX_DEV_ENGINE_FOLDER="$(cd "$engine_repo_dir" && pwd)/target/debug"
fi

if [ -n "$core_repo_dir" ]; then
  build_dev="$core_repo_dir/scripts/build-dev.sh"
  [ -x "$build_dev" ] || { echo "Not a logix-core clone with an executable $build_dev" >&2; exit 2; }
  core_out="$("$build_dev")"
  [ -n "$core_out" ] && [ -f "$core_out/logix-core.json" ] || {
    echo "build-dev.sh did not output an unpacked logix-core folder with logix-core.json: $core_out" >&2
    exit 2
  }
  export LOGIX_DEV_ENGINE_CORE_FOLDER="$(cd "$core_out" && pwd)"
fi

if [ -n "$core_folder" ]; then
  [ -f "$core_folder/logix-core.json" ] || {
    echo "Not an unpacked logix-core folder (missing logix-core.json): $core_folder" >&2
    exit 2
  }
  export LOGIX_DEV_ENGINE_CORE_FOLDER="$(cd "$core_folder" && pwd)"
fi

if [ -n "$catalog_repo_dir" ]; then
  [ -d "$catalog_repo_dir/boards" ] && [ -d "$catalog_repo_dir/fpgas" ] || {
    echo "Not a logix-catalog clone (missing boards/ or fpgas/): $catalog_repo_dir" >&2
    exit 2
  }
  export LOGIX_DEV_CATALOG_FOLDER="$(cd "$catalog_repo_dir" && pwd)"
fi

if [ "$examples_local" -eq 1 ]; then
  [ -d "$repo_root/examples" ] || { echo "Missing examples folder: $repo_root/examples" >&2; exit 2; }
  export LOGIX_DEV_IDE_EXAMPLES_FOLDER="$repo_root/examples"
fi

if [ "$print_env" -eq 1 ]; then
  env | awk '/^LOGIX_/' | LC_ALL=C sort
  exit 0
fi

# (Re)install the JS packages if they're missing (e.g. after ./clean.sh) or
# changed since the last install (e.g. a pull that added a package).
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules/.package-lock.json ]; then
  npm install
fi

# On macOS, run it as an app started from Finder runs, which has no
# LANG, LC_ALL or LC_CTYPE (a terminal sets them): what every user gets.
# A bug that showed only without them (copying "│" pasted as "‚îÇ") never
# showed in development (the user's request, 2026-11-17). Linux desktops
# do set LANG for apps, so it stays there.
if [ "$(uname)" = Darwin ]; then
  unset LANG LC_ALL LC_CTYPE
fi

npm run tauri dev
