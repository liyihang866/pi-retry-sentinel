# AGENTS.md

Rules for any agent working in this repository. They exist because both were broken once, by an agent, in this repository.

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

`isTransportFailure` decides what counts as a same-cause hang. Do not add a pattern because it seems likely; add it because a real `errorMessage` needed it, or because you are adding it as `SYNTHETIC` and saying so.

Run `npm run provenance` and read the `counted` list. A wrong verdict is visible there and nowhere else.

## 5. Check the exit code, not the last line

`npm run provenance | tail -3` shows success text and hides the exit code. Pipe through `tail` and you lose the failure. Run it bare, or check `$?`.

## Where the details are

- [docs/EVIDENCE.md](docs/EVIDENCE.md) — both failures in full, and the shared root cause
- [CONTRIBUTING.md](CONTRIBUTING.md) — the same rules for human contributors
