#!/bin/bash
# End-to-end assertions, run against a real pi process.
#
#   stop    a hung upstream: pi's 4 attempts must drop to 2, with a report
#   ignore  a 429 upstream: pi retries natively; sentinel must print nothing
#
# The ignore case is the 0.2.2 regression: classify() returned an ignore
# verdict but message_end still checked for null, so a real 429 was reported
# as "1 transport failure". Unit tests missed it because they call classify()
# directly and never walk the handler.
#
# Usage: bash test/e2e.sh   (exit 0 = all pass)
# Needs `pi` on PATH and Node 20+ for pi's loader.
set -u
cd "$(dirname "$0")/.."

if ! command -v pi >/dev/null 2>&1; then
  echo "SKIP e2e: pi is not on PATH"
  exit 0
fi

ROOT=/tmp/pi-sentinel-e2e
REQDIR="$ROOT/reqs"
FAIL=0
PID=

cleanup() { [ -n "$PID" ] && kill "$PID" 2>/dev/null; wait "$PID" 2>/dev/null; true; }
trap cleanup EXIT

make_png() { python3 - <<'PYEOF'
import struct, zlib
w = h = 64
rows = []
for y in range(h):
    row = b"\x00"
    for x in range(w):
        row += bytes([(x * 4) % 256, (y * 4) % 256, 128])
    rows.append(row)
raw = b"".join(rows)
def chunk(t, d):
    c = struct.pack(">I", len(d)) + t + d
    return c + struct.pack(">I", zlib.crc32(t + d) & 0xFFFFFFFF)
png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0))
       + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b""))
open("/tmp/pi-sentinel-e2e/test.png", "wb").write(png)
PYEOF
}

# $1 = fakeup mode. Starts the fake upstream, configures an isolated agent,
# runs one real pi process with the extension loaded.
run_case() {
  rm -rf "$ROOT"
  mkdir -p "$ROOT/agent" "$ROOT/sessions" "$REQDIR"
  make_png
  MODE="$1" HANG_SECONDS=8 python3 test/fakeup.py >"$ROOT/fakeserver.out" 2>&1 &
  PID=$!
  sleep 1

  cat > "$ROOT/agent/models.json" <<'EOF'
{"providers":{"fake":{
  "api":"openai-completions","apiKey":"fake","baseUrl":"http://127.0.0.1:3500/v1","name":"fake",
  "models":[{"id":"fake-text-vision","name":"Fake Text+Vision","contextWindow":128000,
    "maxTokens":8192,"input":["text","image"],
    "cost":{"input":0.15,"output":0.6,"cacheRead":0.003,"cacheWrite":0}}]}}}
EOF
  echo '{"defaultProvider":"fake","defaultModel":"fake-text-vision","theme":"dark","httpIdleTimeoutMs":6000}' > "$ROOT/agent/settings.json"
  echo '{}' > "$ROOT/agent/auth.json"

  env -u PI_SESSION_ID -u PI_SESSION_FILE -u PI_PROVIDER -u PI_MODEL -u PI_REASONING_LEVEL \
    PI_CODING_AGENT_DIR="$ROOT/agent" PI_OFFLINE=1 PI_SKIP_VERSION_CHECK=1 \
    PI_RETRY_SENTINEL_MIN_FAILURES=2 \
    timeout 90 pi -p -nc -ns -ne -np --no-mcp --session-dir "$ROOT/sessions" \
    --provider fake --model fake-text-vision \
    -e "$PWD/extensions/retry-sentinel.ts" \
    @/tmp/pi-sentinel-e2e/test.png "What is in this image? Answer with one word." \
    > "$ROOT/pi.out" 2> "$ROOT/pi.err" || true
  kill "$PID" 2>/dev/null; wait "$PID" 2>/dev/null; PID=
}

# ── stop: a hung upstream, 4 attempts must be cancelled at 2 ──────────────
# The cancel notice must carry the reason with it — pi's own UI shows only
# "Retry cancelled", so the error strings have to be in our notify. A bare
# "Stopped after 2" with no error line was a real gap, reported from a live
# session. Exactly one report: the settle-time summary must not repeat it.
run_case hang_all
REQS=$(ls "$REQDIR" 2>/dev/null | wc -l | tr -d ' ')
NOTICES=$(grep -c "Stopped after" "$ROOT/pi.err" || true)
if [ "$REQS" -ne 2 ] || ! grep -q "Stopped after 2" "$ROOT/pi.err"; then
  echo "FAIL stop: attempts=$REQS (want 2), or no cancel notice"
  cat "$ROOT/pi.err"
  FAIL=1
elif ! grep -A 2 "Stopped after" "$ROOT/pi.err" | grep -q "timed out"; then
  echo "FAIL stop: cancel notice carries no error strings"
  cat "$ROOT/pi.err"
  FAIL=1
elif [ "$NOTICES" -ne 1 ]; then
  echo "FAIL stop: $NOTICES cancel notices (want 1 — settle must not repeat)"
  cat "$ROOT/pi.err"
  FAIL=1
else
  echo "PASS stop: $REQS attempts, cancelled, reason inline, reported once"
fi

# ── ignore: 429s everywhere; sentinel must print nothing ──────────────────
run_case rate_limit
REQS=$(ls "$REQDIR" 2>/dev/null | wc -l | tr -d ' ')
if grep -q "retry-sentinel" "$ROOT/pi.err"; then
  echo "FAIL ignore: sentinel spoke on a 429 (the 0.2.2 regression)"
  cat "$ROOT/pi.err"
  FAIL=1
elif [ "$REQS" -lt 2 ]; then
  echo "FAIL ignore: pi made only $REQS attempts"
  cat "$ROOT/pi.err"
  FAIL=1
else
  echo "PASS ignore: $REQS attempts, sentinel silent"
fi

exit $FAIL
