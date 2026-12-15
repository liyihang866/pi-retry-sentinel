# Release

Every step here exists because skipping it once cost something: a version published with the changelog unfiled, a registry left five versions behind, a package whose security claims no longer matched its behavior. The checklist is the scar tissue.

## Branch and gate

1. Work on `fix/…`, `feat/…`, or `docs/…`; `main` is protected (status check `check`, one review, no force pushes).
2. PR → `check` green → reviewed → squash merge. Nothing lands on `main` any other way.
3. `tag` and `release` are cut from `main` only, after merge — never from a feature branch.

## Before tagging

- [ ] `npm run check` — typecheck
- [ ] `npm test` — unit: classifier, signature, metadata
- [ ] `npm run e2e` — real pi process; **the 0.2.2 regression (a 429 reported as a transport failure) is only caught here**
- [ ] `npm run classification -- --check` — verdicts match the installed pi-ai
- [ ] `npm run provenance` — every `REAL` case still exists in the session files
- [ ] `CHANGELOG.md`: the `[Unreleased]` section is empty and every change is filed under a version with a date
- [ ] `README.md` behavior section matches what the code does — run `npm run classification` and diff the generated table if verdicts moved
- [ ] `SECURITY.md` "What it never does" list still holds — 0.2.0 added the observation log, which writes a local file, and the list had to be corrected in the same release
- [ ] semver: bug fix → patch, backwards-compatible feature → minor, **any behaviour change to an existing verdict → major** (0.2.0 changed four patterns from cancel to report; that should have been called out as breaking)

## Tagging

- [ ] `npm version <same-as-package.json>` or an annotated tag: `git tag -a vX.Y.Z -m "…"`
- [ ] `git push origin main --follow-tags`

## Push the tag; CI does the rest

A `v*.*.*` tag push triggers the `publish` job in `.github/workflows/check.yml`. It runs only after `check` passes on the tag, and it:

1. Verifies the tag matches `package.json` — a mismatched tag fails before publishing anything.
2. `npm pack --dry-run` so the file list is in the log.
3. Publishes to npm with the `NPM_TOKEN` secret (repo → Settings → Secrets → Actions; the same token as `~/.pi-npm-token`, which stays only on this machine).
4. **Verifies the registry actually has the version** — 30 s after publish, `npm view pi-retry-sentinel version` must match the tag. A staged-but-unconfirmed publish fails here instead of being discovered five versions later.
5. Creates the GitHub release with generated notes if one does not exist.

The job runs in the `npm` **environment** (repo → Settings → Environments → create `npm`), so publishes can require a manual approval before the token is ever used. Create that environment and add the secret there.

- [ ] `NPM_TOKEN` secret exists in the `npm` environment
- [ ] watch the publish job; it is the last human step for the registry

## After publishing

- [ ] README install command still resolves (`pi install npm:pi-retry-sentinel`)
- [ ] Local machine installs the published version — `pi install npm:pi-retry-sentinel` — rather than a hand-copied tree, which once put helper modules flat into `~/.pi/agent/extensions/` and broke pi at startup
- [ ] If the publish job failed at the verify step, the registry is holding a staged review: confirm it at https://www.npmjs.com/package/pi-retry-sentinel, then re-run the failed job.
