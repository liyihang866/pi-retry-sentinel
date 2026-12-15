<div align="center">

# pi-retry-sentinel

**Stop burning retries on the same dead request.**

[![License: MIT](https://img.shields.io/github/license/liyihang866/pi-retry-sentinel)](LICENSE)
[![Release](https://img.shields.io/github/v/tag/liyihang866/pi-retry-sentinel?label=version)](https://github.com/liyihang866/pi-retry-sentinel/releases)
[![pi](https://img.shields.io/badge/works%20with-pi%201.6%2B-blue)](https://pi.dev)
[![Node](https://img.shields.io/badge/node-%E2%89%A520-brightgreen)](package.json)

A [pi](https://github.com/earendil-works/pi) extension.

When two consecutive failures look like the same hang, cancel the rest of the retry budget and show what actually happened — instead of waiting out four 300-second timeouts for one line of `Request timed out`.

[Install](#install) · [What you see](#what-you-see) · [How it decides](#how-it-decides) · [Configuration](#configuration)

</div>

## Why

pi already retries timeouts. Two things it does not do:

1. **Stop when retrying is pointless.** The same payload, sent again into the same gateway, does not succeed because you waited another 300 seconds. That is wasted minutes and wasted tokens.
2. **Show the attempt history.** You get the last error and nothing else. Whether it failed four times the same way, recovered on attempt two, or was actually three different errors — that lives in the session file, which you then go read by hand.

This extension does both, and nothing else.

## What you see

While things work: nothing.

When the last two `stop`-class failures share a signature, remaining retries are cancelled and you get:

```
[retry-sentinel] Stopped after 2 same-cause timeouts. Remaining retries cancelled.
[retry-sentinel] 2 transport failures in 14.1s
2 × Request timed out.: This operation was aborted
6.0s — Request timed out.: This operation was aborted (20)
6.0s — Request timed out.: This operation was aborted (20)
Stopped early: 2 failures share one signature. Remaining retries were cancelled.
```

In the TUI this is a notification. In `--print` and JSON mode it goes to stderr. In
RPC/structured-chat hosts (Orca chat, ACP) it is written into the session as a visible
message, so it stays in the transcript and survives in the jsonl.

If the failures do not match, pi keeps its normal retry. If you pressed Escape, or the run recovered — silence.

There is a third outcome. A mid-stream cut — the reply started and then stopped — is counted and shown, but the retry is **not** cancelled: a fresh connection may land somewhere healthy. The report says so explicitly:

```
Not cancelled: a mid-stream failure can survive a fresh connection, so pi's retry was left to finish.
```

The full decision table, one verdict per pattern in pi's own retry classifier, is [docs/CLASSIFICATION.md](https://github.com/liyihang866/pi-retry-sentinel/blob/main/docs/CLASSIFICATION.md).

## How it decides

**What counts as a hang.** Assistant errors that look like a dead connection, in either spelling providers use:

| Family | Examples |
|---|---|
| Timeouts and aborts | `timed out`, `operation was aborted`, `i/o timeout`, `tls handshake timeout` |
| Node socket errors | `ECONNREFUSED`, `ECONNRESET`, `EPIPE`, `ETIMEDOUT`, `EHOSTUNREACH`, `ENETUNREACH` |
| Name resolution | `getaddrinfo`, `ENOTFOUND`, `EAI_AGAIN`, `no such host` |
| Go-style gateway errors | `dial tcp`, `connection refused`, `connection reset`, `connection closed`, `broken pipe`, `unexpected EOF` |
| Unreachable route | `no route to host`, `host unreachable`, `network` |
| Prose | `fetch failed`, `socket` |

The Go and DNS rows are not decoration. A gateway that re-wraps an upstream failure writes `dial tcp 10.37.241.159:443: connect: connection refused`, which never contains `ECONN`; a dead resolver writes `getaddrinfo ENOTFOUND host`. Both are exactly as final as a refused socket, and both used to slip past this count.

**What does not.** Rate limits, quota, billing, expired credentials, context overflow. pi already has a retry path and a compaction path for those. Mixing a normal 429 backoff into this count would invent a hang that is not there; counting a signed-out provider would report a transport wall that was never reached.

**Same cause.** Per-attempt noise is blanked into a signature: durations, request ids, UUIDs, timestamps and random hex. So `aborted (20)` and `aborted (35)` group together, and two failures that differ only by `request id …` are still one cause. Hosts, error classes and request body sizes are **not** blanked — those are real differences.

**Then it stops.** Confirmed same-cause → the run is aborted. The point is to not pay for attempts four, five, and six of a request that already died the same way twice.

**Counter reset.** A successful reply, or a new user prompt. Not on `agent_start` — in pi, every retry is a new low-level run, and resetting there would forget the previous attempts.

## Install

```bash
pi install npm:pi-retry-sentinel
# or
pi install git:github.com/liyihang866/pi-retry-sentinel
```

Try it once without saving it to settings:

```bash
pi -e npm:pi-retry-sentinel
```

Requires pi 1.6 or later. No runtime dependencies.

## Configuration

Defaults come from environment variables, read when pi starts — your shell, `~/.zshrc`, or whatever launcher starts pi.

```bash
# stop after 3 same-cause failures instead of 2
export PI_RETRY_SENTINEL_MIN_FAILURES=3

# do not cancel retries; only print the report
export PI_RETRY_SENTINEL_NO_STOP=1

# turn the extension off
export PI_RETRY_SENTINEL_OFF=1

# collect errors whose verdict has no real sample behind it (local file only)
export PI_RETRY_SENTINEL_LOG=1
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `PI_RETRY_SENTINEL_MIN_FAILURES` | `2` | Same-signature failures before it stops. Minimum 2. |
| `PI_RETRY_SENTINEL_NO_STOP` | unset | `1` = keep pi's retries, only print the report. |
| `PI_RETRY_SENTINEL_OFF` | unset | `1` = extension off. |
| `PI_RETRY_SENTINEL_LOG` | unset | `1` = append errors with an unverified verdict to `retry-sentinel-observations.jsonl` under the pi agent dir. Nothing is sent anywhere. |

Of the 79 patterns in [docs/CLASSIFICATION.md](https://github.com/liyihang866/pi-retry-sentinel/blob/main/docs/CLASSIFICATION.md), 69 have no real error string on this machine. Their verdict rests on the wording alone. `PI_RETRY_SENTINEL_LOG=1` writes those cases locally so the guesses can be replaced with evidence. Use `PI_RETRY_SENTINEL_LOG_PATH` to put the file elsewhere.

### Slash command

In the TUI, `/retry-sentinel` changes the current session without touching env vars:

```
/retry-sentinel            status
/retry-sentinel min 3     same-cause threshold for this session
/retry-sentinel stop      early stop on (default)
/retry-sentinel resume    early stop off, report only
```

The command is a no-op in `--print` / JSON mode.

## What it will not do

- Send a probe request
- Rewrite the payload (drop images, shrink context, anything)
- Change `retry.maxRetries` in your settings — that stays yours

## Compatibility

Wherever pi loads extensions: TUI, `--print`, JSON, Orca.

Does not touch provider selection, tools, skills, or session format.

## Development

```bash
npm install
npm run check                          # typecheck
npm test                               # unit: classifier, signature, metadata
npm run e2e                            # real pi process; needs pi on PATH (skips otherwise)
npm run classification -- --check      # verdicts vs the installed pi-ai
npm run provenance                     # optional; needs ~/.pi/agent/sessions
```

Changes go through a pull request: branch, PR, `check` green, merge. `main` is protected — required status check `check`, one review, no force pushes. Tags and releases are cut from `main` only.

`check` type-checks against the published pi 1.6 declaration files. There is no build; pi loads the TypeScript source.

`npm test` runs 49 cases: the classifier, the signature, and the metadata rules below.

**Inputs are tagged.** Every case says where it came from — `REAL`, `SEEN` or `SYNTHETIC` — and `npm run provenance` checks the tag against real session files, so a fabricated `REAL` case fails the build. It also prints every distinct real error with its verdict.

**Verdicts are diffed against pi.** [docs/CLASSIFICATION.md](https://github.com/liyihang866/pi-retry-sentinel/blob/main/docs/CLASSIFICATION.md) holds one verdict for each of the 76 patterns in pi's own retry classifier, with a reason and a basis. `npm run classification -- --check` reads the pattern list from the *installed* `@earendil-works/pi-ai` and fails when pi adds, removes or rewords one. The list is a spelling list; the document records the criterion behind it.

Both rules exist because both were broken here. [docs/EVIDENCE.md](https://github.com/liyihang866/pi-retry-sentinel/blob/main/docs/EVIDENCE.md) has the account: a test suite that claimed every string came from a real session when eight of twenty-one were invented, and a classifier that ignored `dial tcp … connection refused` and `getaddrinfo ENOTFOUND …` for two releases because nobody diffed it against pi's own list — a list that had been on screen.

## Origin

Out of a real incident: an image request into a gateway that hung, pi retried the identical 288 KB payload twelve times at 300 seconds each, and the only record was the session JSONL. This extension is the part of that problem a user-space extension can fix without sending extra requests or mutating payloads.

The first release knew only Node's spelling of a dead connection (`ECONNREFUSED`, `ECONNRESET`). The incident history on the same machine also held Go's (`dial tcp … connection refused`) and DNS's (`getaddrinfo ENOTFOUND …`), which the classifier ignored for two versions. That gap is why the evidence rules above exist.

## License

[MIT](LICENSE)
