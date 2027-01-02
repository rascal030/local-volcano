# Tasks

## 1. Local setting and schedule model

- [x] 1.1 Add the validated IndexedDB settings repository with a 500 ms default, 0–10,000 ms bounds, reload persistence, and failed-write safety; verify default, partial, invalid, unknown-field, reload, and storage-isolation cases with `node --test tests/settings-store.test.mjs`.
- [x] 1.2 Extend preset scheduling with calibrated base durations plus fixed per-step compensation and exact execution boundaries/totals; verify zero, 500 ms, cumulative-rounding, and invalid-input cases with `node --test tests/presets.test.mjs`.

## 2. Execution and app integration

- [x] 2.1 Pass compensation through `PresetRunner.start()` without changing monotonic timing, transition pauses, Stop, or abort behavior; verify executed durations/totals and rerun `node --test tests/execution.test.mjs`.
- [x] 2.2 Add the local Run-view setting, tenth-second duration display, base-plus-top-up previews, overfill warning, active/review locking, and captured Start-review inputs; verify default rendering, local save, preview totals, selector changes behind review, reviewed-value handoff, and review/active locks with mocked app tests while asserting no settings network upload or BLE command occurs.
- [x] 2.3 Add responsive styling for the timing form and schedule breakdown; verify syntax, narrow-screen rules, and mocked markup without claiming physical browser validation.

## 3. Documentation and acceptance

- [x] 3.1 Update README timing, privacy, safety, and on-device instructions plus these OpenSpec artifacts; verify documented formulas and controls match the implementation and public presets remain unchanged.
- [x] 3.2 Run `npm test`, `npm run check`, `git diff --check`, and `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all`; verify every command passes and inspect the final diff for private data or unrelated changes.
- [ ] 3.3 Perform supervised iPhone/Bluefy acceptance at 0 ms and 500 ms, observe actual balloon endpoints and every transition/Stop, and physically verify the heater and pump are off afterward; record versions and observations locally without marking this task complete from CI or mocked tests.
