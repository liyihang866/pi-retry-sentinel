"""Minimal fake OpenAI-completions upstream for the e2e test.

Two modes, one per verdict under test:

  hang_all    every request hangs for HANG_SECONDS, then answers 502 —
              pi retries, retry-sentinel should cancel after 2 (stop)
  rate_limit  every request answers 429 immediately — pi retries,
              retry-sentinel must stay silent (ignore)

Requests are counted in /tmp/pi-sentinel-e2e/reqs so the assertions can see
how many attempts pi actually made.
"""

import json, os, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MODE = os.environ.get("MODE", "hang_all")
HANG_SECONDS = float(os.environ.get("HANG_SECONDS", "8"))
REQDIR = "/tmp/pi-sentinel-e2e/reqs"
os.makedirs(REQDIR, exist_ok=True)
counter = [0]


class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def do_POST(self):
        with open(f"{REQDIR}/{counter[0] + 1:03d}.json", "wb") as f:
            f.write(self.rfile.read(int(self.headers.get("content-length", 0))))
        counter[0] += 1
        idx = counter[0]

        if MODE == "rate_limit":
            out = {
                "error": {
                    "message": "HTTP 429 Too Many Requests: rate limit exceeded, retry later",
                    "type": "rate_limit_error",
                    "code": "429",
                }
            }
            b = json.dumps(out).encode()
            self.send_response(429)
            self.send_header("content-type", "application/json")
            self.send_header("content-length", str(len(b)))
            self.end_headers()
            self.wfile.write(b)
            print(f"[fakeup] REQ#{idx} -> 429", flush=True)
            return

        # hang_all: hold the connection, then 502
        time.sleep(HANG_SECONDS)
        out = {"error": {"message": "fake upstream hung", "type": "api_error"}}
        b = json.dumps(out).encode()
        self.send_response(502)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(b)))
        self.end_headers()
        self.wfile.write(b)
        print(f"[fakeup] REQ#{idx} hung {HANG_SECONDS:.0f}s -> 502", flush=True)


ThreadingHTTPServer(("127.0.0.1", 3500), H).serve_forever()
