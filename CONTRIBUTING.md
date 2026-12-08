# Contributing

Thanks for the interest. This project is small on purpose, and it should stay that way.

## What this project does

Two things:

1. Counts consecutive hang-like failures and, when they share a cause, cancels pi's remaining retries.
2. Prints a structured report of those failures.

## What this project does not do

It does not send extra requests. It does not rewrite payloads. A pull request that adds either of those will be asked to go through an issue first, because they change the cost and the safety story of what runs on a user's machine.

Please do not open issues or pull requests against [earendil-works/pi](https://github.com/earendil-works/pi) on this project's behalf. Upstream has its own contribution process.

## How a change reaches main

Open an issue first for anything that changes behavior. Branch from `main` (`fix/…`, `feat/…`, `docs/…`), open a pull request, and wait for `check` to pass — it runs typecheck, unit tests, the end-to-end cases against a real pi process, and the classification drift check against the installed pi-ai. One review is required; the branch cannot be force-pushed.

`main` should always be in a releasable state. Releases follow [docs/RELEASE.md](docs/RELEASE.md).

## Setup

```bash
npm install
npm run check
npm test
npm run e2e                              # needs pi on PATH; skips otherwise
npm run classification -- --check        # verdicts vs the installed pi-ai
npm run provenance   # optional; needs ~/.pi/agent/sessions
```

There is no build. pi loads `extensions/retry-sentinel.ts` as TypeScript. `check` must pass against the published pi 1.6 types.

Behavior is configured with environment variables (`PI_RETRY_SENTINEL_MIN_FAILURES`, `PI_RETRY_SENTINEL_NO_STOP`, `PI_RETRY_SENTINEL_OFF`) and the `/retry-sentinel` command — see the README. Do not add a settings.json surface in a PR; that is a new feature.

## Test inputs

Every case in `test/cases.ts` carries a provenance tag, and `npm run provenance` checks that tag against real session files. Do not add a case without one, and do not label a case `REAL` because it looks like something a provider would say. If you have not seen it, it is `SYNTHETIC`, and saying so costs nothing.

The reason is in [docs/EVIDENCE.md](docs/EVIDENCE.md): this project once shipped a suite that claimed every string came from a real session when eight of twenty-one were invented, and the invention hid a real gap in the classifier. A test whose input came from the same head as the code proves nothing about the world.

If you find a misclassification, the useful artifact is not the patch. It is the `errorMessage` string, verbatim, from the session file where it happened.

## Classification

[docs/CLASSIFICATION.md](docs/CLASSIFICATION.md) holds one verdict for each pattern in pi's retry classifier, with the criterion behind it, the reason, and how confident that reason is (`evidence` / `semantics` / `none`).

```bash
npm run classification -- --check   # fails when pi's list changed
npm run classification              # regenerate the document
```

The check reads the list from the installed `@earendil-works/pi-ai`. When pi adds a pattern, CI fails until someone writes a verdict — which is the drift that cost two releases.

## Reporting a bug

Open an issue with:

1. `pi --version`
2. The `retry-sentinel` output from the TUI notification or stderr
3. What you expected, and whether the provider was actually down

Redact API keys. Do not paste a full session JSONL.

## Commits

Imperative, one topic per commit: `fix: …`, `feat: …`, `docs: …`.
