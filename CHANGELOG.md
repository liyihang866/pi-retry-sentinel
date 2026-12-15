# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.3] - 2026-12-15

### Fixed

- The cancel notice now carries its reason. When retry-sentinel cancelled the remaining retries, pi's own UI showed only "Retry cancelled" — the error strings arrived seconds later at `agent_settled`, and in between the user was looking at a cancellation with no cause. The notify at the moment of cancelling now includes the per-attempt errors inline. The settle-time summary no longer repeats what was already shown; it is still recorded to the session.

### Added

- CI enforces the contribution standard, not just the code. A `branch-name` job rejects PR branches that do not match `<type>/<kebab-case>`. commitlint (conventional commits; the body line limit is lifted to 200 because dependabot's own commit bodies carry long URLs that cannot be edited) runs on every PR. Per-layer coverage floors in `scripts/coverage-floor.mjs` replace a single aggregate number that lied in both directions — `classification.ts` is held to 95%, the extension body to 30% because its wiring is driven by the e2e run rather than unit tests.
- CodeQL security scan on PRs and main. The classifier parses third-party error strings on user machines; the scan is on-topic, not ceremony.
- Stale bot (30 days to stale, 7 to close, `keep` label exempts), first-interaction greetings on issues and PRs, and `CODEOWNERS` so review assignment never silently falls through.
- CI enforces the contribution standard, not just the code. A `branch-name` job rejects PR branches that do not match `<type>/<kebab-case>`. commitlint (conventional commits; the body line limit is lifted to 200 because dependabot's own commit bodies carry long URLs that cannot be edited) runs on every PR. Per-layer coverage floors in `scripts/coverage-floor.mjs` replace a single aggregate number that lied in both directions — `classification.ts` is held to 95%, the extension body to 30% because its wiring is driven by the e2e run rather than unit tests.
- CodeQL security scan on PRs and main. The classifier parses third-party error strings on user machines; the scan is on-topic, not ceremony.
- Stale bot (30 days to stale, 7 to close, `keep` label exempts), first-interaction greetings on issues and PRs, and `CODEOWNERS` so review assignment never silently falls through.
- CI now publishes on a `v*.*.*` tag push, after `check` passes: tag↔package.json verification, `npm pack --dry-run` in the log, npm publish via the `NPM_TOKEN` secret in the `npm` environment, a registry verification step that fails loudly when a staged review is pending, and the GitHub release. Publishing no longer happens on a maintainer laptop.
- CI: `concurrency` cancels superseded runs, `permissions` is scoped to `contents: read` (write only in the publish job), node setup caches npm, the lock-free cache is keyed on `package.json`.
- [docs/RELEASE.md](https://github.com/liyihang866/pi-retry-sentinel/blob/main/docs/RELEASE.md): the release checklist. Every line of it exists because skipping it once cost something.
- `CONTRIBUTING.md` now states the branch → PR → review workflow that `main` already enforces.

### Fixed

- `SECURITY.md` claimed the extension never writes files. Since 0.2.0, `PI_RETRY_SENTINEL_LOG=1` writes a local observation log — off by default, nothing uploaded. The claim is now accurate.
- `CHANGELOG` for 0.2.0 now flags the four patterns whose behavior changed from cancel to report as breaking, filed late.

## [0.2.2] - 2026-12-08

### Fixed

- Every error was being counted as a transport failure. `classify` was changed to return an `ignore` verdict instead of `null` for non-wall errors, but the `message_end` handler still checked for `null` — so the check never fired and quota, rate-limit and auth errors all joined the same-cause count. One real occurrence: a 429 `insufficient_quota` from OpenCode Zen was reported as "1 transport failure".

## [0.2.1] - 2026-12-08

### Fixed

- Signatures no longer split one cause into several because of per-attempt identifiers. `request id …`, UUIDs, ISO timestamps and long random hex are now reduced to placeholders. Two real errors in `01a217d5` — `ZCode: Insufficient Start Plan balance …` with different request ids — were treated as different causes; they now group.

### Kept

- Request body sizes are **not** normalised. Three real `413` errors differed in byte count (161124 / 372052 / 758077), which is a meaningful difference: a smaller request may fit where a larger one did not. The new test suite asserts this so a future "normalise all numbers" change cannot silently merge them.
- Hosts and error classes remain distinct causes.

### Verified

Against all 48 distinct real `errorMessage` strings: 4 identifier-only pairs now group (the intended fix), 0 of the 11 counted errors are merged with a different cause. 68 tests pass.

## [0.2.0] - 2026-12-08

### ⚠ Breaking (filed late — see docs/RELEASE.md)

Four patterns previously **cancelled** pi's remaining retries and now only report them: `socket hang up`, `socket connection was closed`, `EAI_AGAIN`, `fetch failed`. If your workflow depended on retry-sentinel aborting those, set `PI_RETRY_SENTINEL_MIN_FAILURES` accordingly or pin 0.1.2. The verdicts themselves are the intended change; the version number should have flagged it.

### Changed

- **The classifier now has three verdicts, backed by one list.** `docs/CLASSIFICATION.md` gives one verdict for each of the 79 patterns in pi's retry classifier, using one criterion: would waiting make the *identical* retry more likely to succeed? `stop` cancels the remaining retries; `report` counts and shows the repetition but leaves the retry alone; `ignore` does nothing, because pi's own backoff is the right tool.
- The runtime regex and the documented verdicts are now derived from one file, `extensions/classification.ts`. Previously they were two lists that had to be kept in sync by hand — the shape of the bug this project exists to prevent.
- Patterns are checked in mechanism-first order. A DNS failure wrapped in `502:` is read as DNS, not as a busy gateway. A bare status code is now the last pattern checked.

### Fixed

- Four patterns were being cancelled that should only have been reported: `socket hang up`, `socket connection was closed`, `EAI_AGAIN`, `fetch failed`. A fresh connection may survive all four. They are now counted and shown, never cancelled.
- Three deterministic patterns that pi does not carry were being missed: `no route to host`, `host unreachable`, `no such host`. They are now in the list as `stop`.

### Added

- `npm run classification -- --check` reads the pattern list from the installed `@earendil-works/pi-ai` and fails when pi adds, removes or rewords a pattern without a verdict. CI runs it. On its first run it caught three new patterns in pi-ai 1.8.0 (`^throttling error:`, `upstream.?sse.?stream.?failed`, `provider stopped with: malformed_response`).
- `npm run provenance` now reports the three verdicts separately instead of collapsing them into a boolean. A boolean cannot express "counted but not cancelled".
- `AGENTS.md` rule 5: when writing something that classifies, find the upstream implementation first and diff against it, then record the diff where a machine can re-check it.

### Verified

- 57 tests pass; typecheck passes; provenance passes; CI green against pi-ai 1.8.0.
- End-to-end: a hung upstream still drops from 4 attempts to 2 (`stop`); a mid-stream cut keeps all 4 attempts and prints `Not cancelled: a mid-stream failure can survive a fresh connection` (`report`).
- All 45 distinct real `errorMessage` strings in the session files classify into 8 `stop`, 0 `report`, 37 `ignored` — no new false positives against the production corpus.

## [0.1.2] - 2026-12-07

- [docs/CLASSIFICATION.md](https://github.com/liyihang866/pi-retry-sentinel/blob/main/docs/CLASSIFICATION.md): one verdict for each of the 76 patterns in pi's own retry classifier, with the criterion behind it, a reason, and a basis (`evidence` / `semantics` / `none`). 10 rows cite a real `errorMessage`; 61 rest on the wording; 5 are marked as having no basis at all.
- `npm run classification -- --check` reads the pattern list from the installed `@earendil-works/pi-ai` and fails when pi adds, removes or rewords a pattern without a verdict. CI runs it.

### Why

The 0.1.0 classifier was written from memory after `packages/ai/src/utils/retry.ts` had been read on screen 138 lines earlier. That file contained `connection.?refused`, `getaddrinfo`, `ENOTFOUND` and `EAI_AGAIN`. The regex written afterwards contained none of them, and nothing compared the two for two releases.

The document records 35 places where the shipped code still disagrees with its own verdicts — almost all of them the new `report` verdict (count the repetition, never cancel the retry), which is not implemented yet. They are listed rather than quietly resolved, because a table that agrees with the code by editing the table is the same mistake in a new costume.

## [0.1.2] - 2026-12-07

### Fixed

- Two families of deterministic failures no longer slip past the count. Both were found by reading real sessions, and both had already cost minutes:
  - **Go-style gateway errors.** A gateway re-wrapping an upstream failure writes `dial tcp 10.37.241.159:443: connect: connection refused`, which does not contain `ECONN`. One session spent 342 seconds on four identical attempts. `dial tcp`, `connection refused`, `connection reset`, `connection closed`, `broken pipe` and `unexpected EOF` now count.
  - **Name resolution.** `getaddrinfo ENOTFOUND xiaohuanxiong.com` and `no such host` are as final as a refused connection; DNS does not heal in five minutes. `ENOTFOUND`, `EAI_AGAIN`, `getaddrinfo`, `no such host`, `EHOSTUNREACH`, `ENETUNREACH`, `i/o timeout` and `tls handshake timeout` now count.
- Auth failures are now explicitly excluded. `sign-in expired`, `authentication_error`, `unauthorized`, `invalid api key` and `not signed in` never join the count: the request never left, so there is no transport wall to report.

### Added

- `npm test`: 41 cases over the classifier and the signature. Every case is tagged by provenance and the tag is machine-checked — see [docs/EVIDENCE.md](docs/EVIDENCE.md). CI runs `check` and `test`.
- `npm run provenance`: audits the suite against the session files it claims to come from. A `REAL` case that is not in any session file fails the check. It also prints every distinct real error with its verdict, which is how the two holes below were found.

### Why this release is late by a version

The first draft of this release shipped a test suite whose CHANGELOG entry claimed every string came from a real session. Eight of twenty-one were invented. Nothing checked the claim, and the invented cases did not cover `no route to host`, which the classifier was missing. The suite is now tagged `REAL` / `SEEN` / `SYNTHETIC` and the tags are verified, because a test whose input came from the same head as the code cannot fail for the reason that matters.

## [0.1.1] - 2026-11-30

### Fixed

- The report now reaches RPC/structured-chat hosts (Orca chat, ACP). Previously the summary went only through `ui.notify`, which is a fire-and-forget JSON-RPC event those hosts discard — so the extension did its job invisibly. The summary is now also written to the session as a displayed custom message, which persists in the jsonl and renders in `agent read`. TUI and print/JSON behavior is unchanged.

## [0.1.0] - 2026-11-25

### Added

- Early stop. After two consecutive timeout-like failures that share a signature, remaining retries are cancelled. The same payload is not going to teach anyone anything new. Disable with `PI_RETRY_SENTINEL_NO_STOP=1`.
- Same-cause report on the way out: attempt count, total time, per-attempt duration and error, and whether the failures share a signature.
- Signature normalization. Durations are blanked so `aborted (20)` groups with `aborted (35)`.
- `/retry-sentinel` command: status, session-scoped threshold, early-stop on/off.
- TUI output via `ui.notify`. `--print` and JSON output via stderr. Never both.
- `PI_RETRY_SENTINEL_MIN_FAILURES` (default 2, minimum 2), `PI_RETRY_SENTINEL_NO_STOP=1`, `PI_RETRY_SENTINEL_OFF=1`.
- Hang-like counting only. Rate limits, quota, billing and context overflow are ignored; pi already routes those through its own retry and compaction.

### Not included

- Liveness probe (an extra billed request)
- Payload rewriting (drop images, shrink context)

Those change the cost and safety story and are not in this release.

[Unreleased]: https://github.com/liyihang866/pi-retry-sentinel/compare/v0.2.3...HEAD
[0.2.3]: https://github.com/liyihang866/pi-retry-sentinel/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/liyihang866/pi-retry-sentinel/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/liyihang866/pi-retry-sentinel/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/liyihang866/pi-retry-sentinel/compare/v0.1.2...v0.2.0
[0.1.2]: https://github.com/liyihang866/pi-retry-sentinel/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/liyihang866/pi-retry-sentinel/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/liyihang866/pi-retry-sentinel/releases/tag/v0.1.0
