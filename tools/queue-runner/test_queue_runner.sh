#!/usr/bin/env bash
# Self-test: old local-folder dry-run behaviour, then the Python unittest
# suite (fake clock/load, fake hermes, local bare git repo, temp folders).
set -euo pipefail
export PYTHONDONTWRITEBYTECODE=1

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RUNNER="$HERE/queue_runner.py"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/queue" "$TMP/work"
cat > "$TMP/runner-config.json" <<EOF
{
  "provider": "deepseek",
  "model": "deepseek-flash",
  "yolo": false,
  "allowed_roots": ["$TMP"],
  "workspaces": {"work": "$TMP/work"},
  "port_min": 4000,
  "port_max": 4999
}
EOF
for i in 1 2 3; do
  cat > "$TMP/queue/dummy-$i.md" <<EOF
---
type: implement
piece: dummy-piece-$i
branch: dummy-$i
base: l2/next
workspace: work
files: src/a.ts
port: 4310
---
EOF
done

echo "=== dry-run output ==="
OUT="$(python3 "$RUNNER" --queue "$TMP/queue" --config "$TMP/runner-config.json" --parallel 3 --dry-run --once)"
echo "$OUT"

# Output must list all 3 briefs as would-start.
for i in 1 2 3; do
  echo "$OUT" | grep -q "would start piece=dummy-piece-$i" \
    || { echo "FAIL: dry-run output missing dummy-piece-$i"; exit 1; }
done

# Nothing moved or started.
[ -f "$TMP/queue/dummy-1.md" ] && [ -f "$TMP/queue/dummy-2.md" ] && [ -f "$TMP/queue/dummy-3.md" ] \
  || { echo "FAIL: dry-run moved briefs out of queue/"; exit 1; }
[ ! -d "$TMP/running" ] || { [ -z "$(ls -A "$TMP/running" 2>/dev/null)" ] || { echo "FAIL: files in running/"; exit 1; }; }
[ ! -d "$TMP/done" ] || { [ -z "$(ls -A "$TMP/done" 2>/dev/null)" ] || { echo "FAIL: files in done/"; exit 1; }; }
[ ! -d "$TMP/failed" ] || { [ -z "$(ls -A "$TMP/failed" 2>/dev/null)" ] || { echo "FAIL: files in failed/"; exit 1; }; }

# status.json checks.
[ -f "$TMP/status.json" ] || { echo "FAIL: status.json missing"; exit 1; }
python3 - "$TMP" <<'PY'
import json, sys
from pathlib import Path

tmp = Path(sys.argv[1])
st = json.loads((tmp / "status.json").read_text())
for key in ("running", "queued", "done", "failed", "cpu", "mem"):
    assert key in st, f"status.json missing key {key}"
assert st["counts"]["queued"] == 3, st["counts"]
assert st["counts"]["running"] == 0, st["counts"]
assert st["counts"]["done"] == 0, st["counts"]
assert st["counts"]["failed"] == 0, st["counts"]
assert len(st["queued"]) == 3, st["queued"]
assert isinstance(st["cpu"], (int, float)) and 0 <= st["cpu"] <= 100, st["cpu"]
assert isinstance(st["mem"], (int, float)) and 0 <= st["mem"] <= 100, st["mem"]
assert st["dry_run"] is True
assert st["gates"]["parallel"] == 3
assert st["gates"]["n_max"] == 12

claims_path = tmp / "claims.json"
assert claims_path.exists(), "claims.json missing"
claims = json.loads(claims_path.read_text())
assert claims == {"claims": {}}, f"dry-run must not claim anything: {claims}"
print("status.json OK:", json.dumps(st["counts"]))
print("claims.json OK: empty")
PY

echo "PASS: dry-run --once on 3 dummy briefs"

echo "=== python unittest suite ==="
python3 "$HERE/test_queue_runner.py"
python3 "$HERE/test_queue_runner_safety.py"
