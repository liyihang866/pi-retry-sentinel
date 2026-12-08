#!/bin/bash
# 端到端断言：两类判定的行为，用真实 pi 进程跑。
#
#   stop    挂死上游：4 次尝试应在 2 次时被取消，且有报告
#   ignore  429 限流：pi 原生处理，sentinel 必须零输出（0.2.2 的回归就是这个）
#
# 用法: bash test/e2e.sh   （exit 0 = 全过）
set -u
cd "$(dirname "$0")/.."
ROOT=/tmp/pi-e2e
FAIL=0
PID=

cleanup() { [ -n "$PID" ] && kill $PID 2>/dev/null; wait $PID 2>/dev/null; true; }
trap cleanup EXIT

make_png() { python3 - <<'PYEOF'
import struct, zlib
w=h=64; rows=[]
for y in range(h):
    row=b'\x00'
    for x in range(w): row+=bytes([(x*4)%256,(y*4)%256,128])
    rows.append(row)
raw=b''.join(rows)
def chunk(t,d):
    c=struct.pack('>I',len(d))+t+d
    return c+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')
open('/tmp/pi-e2e/test.png','wb').write(png)
PYEOF
}

# $1 = fakeup mode；起服务，配置 agent，跑 pi，收尾
run_case() {
  rm -rf "$ROOT" /tmp/pi-rescue/reqs
  mkdir -p "$ROOT/agent" "$ROOT/sessions"
  make_png
  MODE="$1" HANG_SECONDS=8 RATE_N=4 python3 ../testbed/fakeup.py >"$ROOT/fakeserver.out" 2>&1 &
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
    @/tmp/pi-e2e/test.png "What is in this image? Answer with one word." \
    > "$ROOT/pi.out" 2> "$ROOT/pi.err" || true
  kill $PID 2>/dev/null; wait $PID 2>/dev/null; PID=
}

# ── stop：挂死，4 次应在 2 次被取消 ─────────────────────────────────────────
run_case hang_all
REQS=$(ls /tmp/pi-rescue/reqs 2>/dev/null | wc -l | tr -d ' ')
if [ "$REQS" -ne 2 ] || ! grep -q "Stopped after 2" "$ROOT/pi.err"; then
  echo "FAIL stop: attempts=$REQS (want 2), or no cancel notice"
  cat "$ROOT/pi.err"; FAIL=1
else
  echo "PASS stop: $REQS attempts, cancelled, reported"
fi

# ── ignore：429 限流，sentinel 零输出（0.2.2 回归现场）─────────────────────
run_case rate_limit
REQS=$(ls /tmp/pi-rescue/reqs 2>/dev/null | wc -l | tr -d ' ')
if grep -q "retry-sentinel" "$ROOT/pi.err"; then
  echo "FAIL ignore: sentinel spoke on a 429 (the 0.2.2 regression)"
  cat "$ROOT/pi.err"; FAIL=1
elif [ "$REQS" -lt 2 ]; then
  echo "FAIL ignore: pi made only $REQS attempts"
  cat "$ROOT/pi.err"; FAIL=1
else
  echo "PASS ignore: $REQS attempts, sentinel silent"
fi

exit $FAIL
