# Design

## Context

`package.json` and `version.js` already have a consistency test, but no git tags exist and nothing requires a bump when published files change. GitHub Pages responds with `cache-control: max-age=600`. The current screenshot shows the older four-tab interface, demonstrating that a semantic footer alone cannot identify a mixture of cached modules.

## Decisions

### 1. Use ordinary semantic versioning

Establish `v0.2.0` at the current published main baseline. This change is a backward-compatible bug fix and releases as `v0.2.1`. Future patch releases contain fixes, minor releases add backward-compatible functionality, and major releases contain breaking changes. The user-facing form is only `vX.Y.Z`; commit hashes are not displayed.

Maintainers run `npm version --no-git-tag-version patch|minor|major` and then `npm run version:sync` in the same PR. The sync script updates `version.js`, root production relative-module query strings, `index.html` asset URLs, and the public preset URL from `package.json`.

### 2. Make the loaded module graph release-identifiable

Root production relative imports use `?v=X.Y.Z`, and the HTML entry script/stylesheet use the same query. This prevents a newly loaded entry point from silently reusing previous-release modules during the Pages cache window. The preset fetch also carries the release query. Node tests resolve these URL queries and verify every production reference matches the manifest version.

The footer, Device view, and diagnostics continue to show the semantic app version. The corresponding git tag is exactly `v${APP_VERSION}`; no SHA or build metadata is added.

### 3. Enforce bumps before merge

CI checks out history and compares the PR with its base. If a root published JS/HTML/CSS file, `presets.json`, or `package.json` changed while the version stayed equal, the PR fails. README, OpenSpec, tests, scripts, and workflow-only changes do not require an app release. Existing tests enforce semantic format and exact `package.json`/`version.js` equality.

### 4. Tag the exact main release automatically

A `push` workflow on `main` runs tests and syntax checks, compares the merged manifest with its first parent, and applies the same published-file bump rule. When the version changed, it creates an annotated `vX.Y.Z` tag at `GITHUB_SHA` and pushes that tag. When only unpublished files changed, it exits without tagging. Existing tags, invalid versions, or unversioned published changes fail the workflow. A concurrency group prevents competing main releases.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Cached modules report mixed versions | Version every root production module/asset/preset URL and test the references |
| Published change ships without a new tag | PR and main workflows reject missing bumps; main tags only changed versions |
| Duplicate or moved release | Fail on an existing tag; rules prohibit moving/reusing tags |
| Query imports break Node or browsers | Use standard URL queries, run the full Node suite, and verify live Pages files |
| Release automation exposes data | Workflows use only public package/version files and GitHub’s contents permission |

## Verification Strategy

- Test manifest equality, semantic format, every production query, HTML asset queries, and preset URL.
- Run the sync script and require a clean diff afterward.
- Exercise CI locally through the full suite and inspect both workflow definitions.
- After merge, verify the annotated main tag points to the merged release and live Pages serves the new versioned entry/assets. Physical acceptance remains separate.
