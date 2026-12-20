#!/usr/bin/env bash
#
# Prints what Logix Engine's catalog says about boards, as JSON: for each
# board ID, its get_catalog entry (resources, requires and ai_hints
# included), its FPGA and its FPGA family. It's the board input of the AI
# generator of the standard examples (spec/examples/README.md). Open Logix's
# tools read the catalog only through the engine, never from Logix
# Catalog's files.
#
#   scripts/board-info.sh <board id>...                                 # the engine in LOGIX_DEV_ENGINE_FOLDER
#   scripts/board-info.sh --engine-repo-dir <engine clone> <board id>... # a locally built engine
#   scripts/board-info.sh --list                                        # every board ID, one per line

set -e

export PATH=/opt/homebrew/opt/rustup/bin:$PATH

engine_repo_dir=""
args=()
while [ $# -gt 0 ]; do
  case "$1" in
    --engine-repo-dir)
      [ -n "$2" ] || { echo "--engine-repo-dir needs a folder" >&2; exit 2; }
      engine_repo_dir="$2"
      shift 2
      ;;
    *)
      args+=("$1")
      shift
      ;;
  esac
done
[ ${#args[@]} -gt 0 ] || { echo "Name one or more board IDs, or --list (see the top of $0)" >&2; exit 2; }

if [ -n "$engine_repo_dir" ]; then
  [ -f "$engine_repo_dir/Cargo.toml" ] || { echo "Not a logix-engine clone: $engine_repo_dir" >&2; exit 2; }
  (cd "$engine_repo_dir" && cargo build -q)
  LOGIX_DEV_ENGINE_FOLDER="$(cd "$engine_repo_dir" && pwd)/target/debug"
fi
engine="${LOGIX_DEV_ENGINE_FOLDER:-}/logix-engine"
[ -n "${LOGIX_DEV_ENGINE_FOLDER:-}" ] && [ -x "$engine" ] || { echo "Set LOGIX_DEV_ENGINE_FOLDER to a folder holding logix-engine, or use --engine-repo-dir" >&2; exit 2; }

# The engine needs its own folder, whose name contains "engine".
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/logix-engine"

# One request at a time: the engine answers requests side by side, and the
# catalog's version is known only once get_catalog has downloaded it.
python3 -I - "$engine" "$tmp" "${args[@]}" <<'EOF'
import json, subprocess, sys

engine, tmp, ids = sys.argv[1], sys.argv[2], sys.argv[3:]
err = open(f"{tmp}/err.txt", "w")
proc = subprocess.Popen(
    [engine, "--engine-folder", f"{tmp}/logix-engine", "--log-level", "warn"],
    stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=err, text=True,
)

def send(message):
    proc.stdin.write(json.dumps(message) + "\n")
    proc.stdin.flush()

def call(request_id, method, params):
    send({"jsonrpc": "2.0", "id": request_id, "method": method, "params": params})
    for line in proc.stdout:
        m = json.loads(line)
        if m.get("id") == request_id:
            if "error" in m:
                sys.exit(f"{method}: {m['error']}")
            return m["result"]
    sys.exit(open(f"{tmp}/err.txt").read() or "The engine stopped.")

def tool(request_id, name, arguments):
    r = call(request_id, "tools/call", {"name": name, "arguments": arguments})
    return r.get("structuredContent") or json.loads(r["content"][0]["text"])

call(1, "initialize", {"protocolVersion": "2025-06-18", "capabilities": {},
                       "clientInfo": {"name": "board-info", "version": "1"}})
send({"jsonrpc": "2.0", "method": "notifications/initialized"})
catalog = tool(2, "get_catalog", {"boards": {"fetch": True}, "fpgas": {"fetch": True},
                                  "families": {"fetch": True}})
info = tool(3, "get_engine_info", {})
proc.stdin.close()
proc.wait()

if ids == ["--list"]:
    print("\n".join(sorted(catalog["boards"])))
    sys.exit(0)
out = {"catalog": info.get("catalog"), "boards": {}}
for bid in ids:
    b = catalog["boards"].get(bid)
    if b is None:
        sys.exit(f"{bid!r} isn't a board in the engine's catalog (--list lists them)")
    fpga = catalog["fpgas"][b["fpga_id"]]
    # The family's libraries are paths into this machine's engine folder:
    # left out, so the output (spec/examples/CATALOG.json) is the same on
    # every machine and holds no local paths.
    family = {k: v for k, v in catalog["families"][fpga["family"]].items() if k != "libraries"}
    out["boards"][bid] = {"board": b, "fpga": fpga, "family": family}
print(json.dumps(out, indent=2, ensure_ascii=False))
EOF
