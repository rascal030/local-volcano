# Proposal

## Why

The app displays 0.2.0 but the repository has no version tags or release rules, so a screenshot or report cannot be tied to a main-branch release. GitHub Pages also caches static files for 10 minutes; the supplied screenshot shows an older four-tab UI. Updating only a footer constant would not prevent cached modules from misidentifying the loaded release.

## What Changes

- Establish `v0.2.0` as the baseline tag for the currently published main branch and release this bug fix as `v0.2.1`.
- Add repository rules for semantic MAJOR.MINOR.PATCH bumps: patch for fixes, minor for backward-compatible features, major for breaking changes.
- Synchronize `package.json`, `version.js`, static entry assets, production module URLs, and the preset URL with the release version.
- Require a version bump in CI whenever published app files change; documentation, tests, and repository-tooling-only changes do not require a release.
- Automatically create an annotated `vX.Y.Z` tag at the exact main merge commit after tests pass and the version changes. Reject duplicate tags and unversioned published changes.
- Document the release command, tag workflow, and Pages cache/reload behavior.

## Capabilities

### New Capabilities

- `semver-release-tags`: Enforced semantic release manifests, cache-identifying URLs, and main-branch tags.

## Impact

- Affected files: `AGENTS.md`, `README.md`, `package.json`, `version.js`, `index.html`, production JS imports, `presets.js`, version tests, `scripts/sync-version.mjs`, CI/release workflows, and OpenSpec artifacts.

## Safety and Non-Goals

- No commit hashes or build metadata in the user-facing version.
- No retroactive rewriting of history or moving/reusing release tags.
- No private calibration, serial, device, or diagnostic data in release manifests.
- A tag identifies source code; supervised physical acceptance remains separate.
