# Tasks

## 1. Release manifest and cache identity

- [x] 1.1 Establish the `v0.2.0` baseline tag and bump the manifest to `0.2.1`; add the sync script and update `version.js`, production module/asset/preset queries without commit hashes or private data.
- [x] 1.2 Extend version tests to enforce semantic format, exact manifest equality, and every production version query; verify `npm run version:sync` is idempotent with `node --test tests/version.test.mjs`.

## 2. Rules and automation

- [x] 2.1 Add `AGENTS.md` and README semantic-version/release rules for patch, minor, major, PR bumps, annotated main tags, and Pages cache behavior.
- [x] 2.2 Add CI published-file bump enforcement and a concurrency-safe main workflow that tests and creates the exact annotated version tag only for changed releases; reject duplicates and missing bumps.

## 3. Verification and acceptance

- [x] 3.1 Run `npm test`, `npm run check`, sync/idempotence and import resolution, `git diff --check`, and strict OpenSpec validation; inspect workflows and the staged diff.
- [x] 3.2 Merge through the standing PR flow and verify the automated `v0.2.1` annotated tag targets the main merge and live Pages serves the new manifest/module graph.
- [ ] 3.3 Record the loaded `v0.2.1` tag during supervised Mac/iPhone acceptance without treating tagging as physical validation.
