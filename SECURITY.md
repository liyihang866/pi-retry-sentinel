# Security Policy

## What it does

- Reads three environment variables and listens to pi extension events; when consecutive hang-like failures share a cause it aborts the run and emits a diagnostic summary
- With `PI_RETRY_SENTINEL_LOG=1` (off by default), appends verdicts for errors with no real sample to a **local** jsonl under the pi agent dir — `retry-sentinel-observations.jsonl`, path overridable with `PI_RETRY_SENTINEL_LOG_PATH`. Nothing is uploaded.

## What it never does

- Makes network requests
- Executes tools
- Reads API keys or session payloads
- Changes request bodies

## Reporting a vulnerability

If you find something that looks like credential leakage, arbitrary code execution, or a way this extension could be tricked into a network call, open a GitHub private security advisory. Do not open a public issue.

For anything else, a regular issue is fine. This extension is not a security boundary and does not protect you from a malicious model provider.
