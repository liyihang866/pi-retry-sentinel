# Evidence

How this project decides what a failure is, and why that decision is not allowed to be a guess.

## The rule

Every string in `test/cases.ts` carries a provenance tag, and the tag is machine-checked.

| Tag | Means | Checked by |
|---|---|---|
| `REAL` | Copied from an `errorMessage` that pi wrote into a real session file. | `npm run provenance` — fails if the string is not in any session file. |
| `SEEN` | Exists in this machine's logs, but has never arrived as a model error. | `npm run provenance` — fails if it *is* in an `errorMessage`, because then it is `REAL`. |
| `SYNTHETIC` | Not observed anywhere. A plausible spelling, written from the provider's own message format. | `npm run provenance` — fails if it ever appears in an `errorMessage`. |

`REAL` and `SEEN` must name a source. `SEEN` and `SYNTHETIC` must say why they are still in the suite. `test/provenance.test.ts` enforces the shape in CI; `scripts/provenance.mjs` enforces the substance against the session files, locally, because those files are personal and are not in the repository.

Only `errorMessage` is safe to audit against. Every other field in a session file can contain text a human typed — including a discussion of the very strings being checked. A fuzzy "does it appear anywhere" test would pass on a fabrication, and did, once.

## Why this exists

Two failures, one month apart. Both were mine.

### 1. The classifier was written from memory, so it only knew one spelling

`0.1.0` and `0.1.1` shipped with no tests. `scripts.check` was `tsc`, which type-checks a regex without ever asking what the regex is supposed to match. The list of "hang-like" errors was:

```
timed out | aborted | timeout | \beconn | socket | network | fetch failed | ECONNRESET | ETIMEDOUT | EPIPE
```

Every one of those is Node's spelling. The project's own incident history, sitting in session files on the same machine, contained two other spellings:

- `ai-nexus: Post "…": dial tcp 10.37.241.159:443: connect: connection refused` — Go, four identical attempts, **342 seconds** wasted.
- `商汤小浣熊: getaddrinfo ENOTFOUND xiaohuanxiong.com` — DNS, three identical attempts.

Neither contains `ECONN`. Both are exactly as final as a refused socket. The extension did nothing, and nothing in the repository could have noticed.

The gap was found only by taking every `errorMessage` out of every session file and reading the classification verdict for each one. That audit was a throwaway script in `/tmp`. It found two real holes and was then deleted, which is its own lesson: **an audit that finds something real has to become a permanent artifact, or it will be rediscovered by a user.**

### 2. The first test suite lied about where its inputs came from

The suite written to fix failure 1 had 21 cases. The CHANGELOG said:

> 25 cases over the classifier and the signature, **each string lifted from a real pi session file**.

That was false. 8 were verbatim, 5 were truncated real strings, and **8 were invented** — written from memory of what providers say, then presented as evidence. Nobody was lied to on purpose; the sentence was written in the same pass as the code, from the same mental model, and nothing checked it.

The mechanism matters more than the mistake:

> A test that asserts *"this string is classified as X"* proves only that the regex agrees with the person who wrote the string. If the person wrote the string from the same mental model that produced the regex, the test is circular and cannot fail for the reason that matters.

The suite was green, and it was green for the wrong reason. `no route to host` was missing from the classifier; the invented cases did not cover it, so nothing caught it. The synthetic group, once it was actually labelled synthetic, found that hole on its first run.

### The shared root cause

Both failures are the same failure: **a claim about the world that nothing checked.**

- Failure 1: the claim was "these are the errors that happen" — checked by nothing, because there were no tests and the audit was temporary.
- Failure 2: the claim was "these strings came from real sessions" — checked by nothing, because prose in a CHANGELOG is not executed.

Green tests felt like validation in both cases. In the second case, the green tests were the problem.

## What changed

1. Inputs come from outside the author's head, or they say out loud that they do not. No untagged case exists.
2. The tag is verified against the source of truth — the session files — not against the test author's memory.
3. The audit is a `npm run` target in the repository, not a script in `/tmp`. It prints every distinct real error with its verdict, so a wrong classification is visible rather than buried in a pass/fail line.
4. The suite includes a smell test: any counted error that mentions quota, credits, billing, balance, plan, `402` or `429` is printed separately for a human to look at. Cheap, and it would have caught a different class of mistake.

## What this does not cover

- `npm run provenance` needs session files. It cannot run in CI, and on a fresh clone it exits 2 with an explanation rather than silently passing.
- `SEEN` and `SYNTHETIC` cases are, by definition, not evidence about the past. They are guards against a plausible future. They are labelled so nobody can cite them as if they were the former.
- The full-corpus report shows verdicts, not correctness. A human still has to read the counted list. That is the part that found the Go and DNS holes, and it is not automatable without encoding the same assumptions that caused the holes.
