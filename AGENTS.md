# AGENTS.md

Rules for any agent working in this repository. They exist because each was broken here, by an agent, in this repository. The common root of all of them: **A was changed and B was not** — the upstream list and the local list, the return type and the call site, the package layout and the loader's rules. Every rule below is a way of forcing the B side to be checked.

## 1. Never write a test input from memory

Every case in `test/cases.ts` must carry a provenance tag, and the tag must be true.

- `REAL` — you copied it from an `errorMessage` in a real session file. Not "it looked like this". Copied.
- `SEEN` — it exists in a log, but never as a model error.
- `SYNTHETIC` — you have not seen it. Say so.

`npm run provenance` checks this against `~/.pi/agent/sessions` and fails on a fabricated `REAL` case. Run it before claiming the suite is validated.

**Never write "each string came from a real session" in a CHANGELOG, README, commit message, or chat reply unless `npm run provenance` just passed.** An earlier release said exactly that when 8 of 21 strings were invented. The sentence was written in the same pass as the code, from the same mental model, and nothing executed it.

## 2. Distinguish what you ran from what you reasoned

When reporting status, keep these apart:

| Claim | What it requires |
|---|---|
| "verified" | A command ran and its output is in this session |
| "inferred" | Read from a log or a count, with the reasoning stated |
| "synthetic" | A testbed or a made-up input, named as such |

A testbed run proves the code executes. It does not prove the problem is real. Real-world evidence comes from `errorMessage` strings in actual sessions.

## 3. When an audit finds something, commit the audit

The Go-style and DNS holes were found by a throwaway script in `/tmp` that classified every real error string and printed the verdicts. It found two real bugs and was then deleted, so the same holes could have come back unnoticed.

That script is now `npm run provenance`. If you write a similar one-off audit, make it a target in `package.json` before you finish, or the finding is not durable.

## 4. The classifier is evidence-driven, not plausible

`classify` decides what counts as a same-cause failure and what to do about it. Do not add a pattern because it seems likely; add it because a real `errorMessage` needed it, or because you are adding it as `SYNTHETIC` and saying so.

Run `npm run provenance` and read the `stop` and `report` lists. A wrong verdict is visible there and nowhere else.

## 5. Diff against pi before writing a classifier

pi already has one: `RETRYABLE_PROVIDER_ERROR_PATTERN` in `@earendil-works/pi-ai`. Every pattern in it has a verdict in `test/pi-classification.ts`, and `npm run classification -- --check` fails when pi's list changes without one.

This rule exists because it was broken. The 0.1.0 classifier was written from memory after the same file — `packages/ai/src/utils/retry.ts` — had been read on screen 138 lines earlier. The list in front of us contained `connection.?refused`, `getaddrinfo`, `ENOTFOUND` and `EAI_AGAIN`. The regex written afterwards contained none of them. Reading for the question you have is not the same as reading what is there.

So: when writing something that classifies, filters, or parses, find the upstream implementation first and diff against it. Then record the diff somewhere a machine can re-check.

## 6. When a function's contract changes, check every caller

`classify()` was changed from returning `null` (not a wall) to returning `{ verdict: "ignore" }`. The `message_end` handler still checked `!verdict` — which could never fire — so **every error joined the same-cause count**. A real 429 `insufficient_quota` was reported as "1 transport failure".

The unit tests stayed green throughout, because they call `classify` directly and never walk the `message_end` path. Integration errors are only caught by integration tests. When a contract changes:

1. Grep for every caller of the changed function.
2. Walk each one against the new contract by hand.
3. Add the end-to-end case that would have caught it (here: an `ignore`-verdict error must produce no report).

## 7. Manual file copies bypass the loader's rules

Copying `classification.ts` and `observe.ts` — internal helper modules, no default export — flat into `~/.pi/agent/extensions/` made pi try to load each as an extension and fail to start at all: `Extension does not export a valid factory function`. The package's `pi.extensions` entry only points at the entry file; `pi install` cannot make this mistake.

Rules: use `pi install` from the package. If you copy by hand, know the loader's contract first — top-level `.ts` files are each loaded as an extension and must export a factory; multi-file extensions live in a subdirectory with the entry named `index.ts`.

## 8. Check the exit code, not the last line

`npm run provenance | tail -3` shows success text and hides the exit code. Pipe through `tail` and you lose the failure. Run it bare, or check `$?`. This has happened twice in this repository's short history.

## Where the details are

- [docs/EVIDENCE.md](docs/EVIDENCE.md) — both failures in full, and the shared root cause
- [docs/CLASSIFICATION.md](docs/CLASSIFICATION.md) — one verdict per pi pattern, with reason and basis
- [CONTRIBUTING.md](CONTRIBUTING.md) — the same rules for human contributors
