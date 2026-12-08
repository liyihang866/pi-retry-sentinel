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

## Tagging and the GitHub release

- [ ] `npm version <same-as-package.json>` or an annotated tag: `git tag -a vX.Y.Z -m "…"`
- [ ] `git push origin main --follow-tags`
- [ ] CI green on the tag push
- [ ] `gh release create vX.Y.Z --notes-file …` — the release notes are a short human summary, not a paste of the diff

## npm publish

- [ ] `npm pack --dry-run` — inspect the file list; extensions, README, LICENSE, CHANGELOG only
- [ ] Publish from the tag, with the token from `~/.pi-npm-token` (600, never in git):

```bash
echo "//registry.npmjs.org/:_authToken=$(cat ~/.pi-npm-token)" > /tmp/npmrc-publish
NPM_CONFIG_USERCONFIG=/tmp/npmrc-publish npm publish --access public --registry https://registry.npmjs.org
rm /tmp/npmrc-publish
```

- [ ] Accounts without 2FA put the publish into **staged review** — it will not appear on the registry until confirmed on the web. Check https://www.npmjs.com/package/pi-retry-sentinel and the account's packages page; tell whoever owns the account.
- [ ] Verify: `npm view pi-retry-sentinel version` matches the tag. **This step is where a staged-but-unconfirmed publish gets caught.**
- [ ] `latest` dist-tag points at the new version; old versions remain in the list, that is normal.

## After publishing

- [ ] README install command still resolves (`pi install npm:pi-retry-sentinel`)
- [ ] Local machine installs the published version — `pi install npm:pi-retry-sentinel` — rather than a hand-copied tree, which once put helper modules flat into `~/.pi/agent/extensions/` and broke pi at startup
