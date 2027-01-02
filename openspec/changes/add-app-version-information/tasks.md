# Tasks

## 1. Version source and website display

- [x] 1.1 Add the runtime app-version constant and package consistency test; verify semantic format and exact equality with `node --test tests/version.test.mjs`.
- [x] 1.2 Render the version in the footer and Device view with narrow-screen wrapping; verify both locations with `node --test tests/app-smoke.test.mjs` and syntax checks.

## 2. Diagnostics and delivery

- [x] 2.1 Add `appVersion` to the shared synchronous/exported diagnostic report path; verify it with `node --test tests/ble-diagnostics.test.mjs` and clipboard app tests.
- [x] 2.2 Update README and OpenSpec artifacts, then run `npm test`, `npm run check`, relative-import resolution, `git diff --check`, and `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all`; verify all checks pass and no unrelated files change.
