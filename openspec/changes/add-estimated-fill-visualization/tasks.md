# Tasks

## 1. Progress model and local metadata

- [ ] 1.1 Create the pure fill-progress view model for target ratio, optional estimated volume, rounding, clamping, and stale-data flags; verify with `node --test tests/fill-progress.test.mjs`, including legacy and over-duration cases.
- [ ] 1.2 Derive per-step completed, filling, heating, paused, and upcoming states from snapshots; verify initial heating, active filling, transition, stop, abort, unknown, completion, and no-background-catch-up cases in `tests/fill-progress.test.mjs`.
- [ ] 1.3 Extend calibration validation and persistence with optional legacy-compatible `targetFillPercent` plus explicit new/recalibrated metadata and local detail editing; verify valid, invalid, reload, recalibration, and legacy-confirmation cases with `node --test tests/calibration-store.test.mjs` and confirm the repository path sends no BLE commands.

## 2. Calibration endpoint UX

- [ ] 2.1 Replace user-facing “Balloon full” and “Measured full fill” wording with target/endpoint language and show the overpressure warning; verify calibration and mocked app tests assert the new labels and the absence of the old labels, and update the affected README instructions.
- [ ] 2.2 Add explicit capacity and target inputs for new/recalibrated profiles and a local metadata-editing path for legacy profiles; verify blank universal defaults, invalid-input rejection, persistence, and metadata saving without runner or control activity in the app and repository tests.
- [ ] 2.3 Keep fractional target progress and liters hidden during initial endpoint measurement; verify with calibration and app tests that only elapsed time and pump state update before the endpoint is captured.

## 3. Run visualization

- [ ] 3.1 Add the accessible balloon and segmented step timeline using the progress view model, replacing the generic run bar while retaining textual schedule details; verify mocked DOM smoke tests for semantic progress text, temperatures, durations, step states, and estimate availability.
- [ ] 3.2 Wire dedicated live-region attributes to runner snapshots without adding a timer; verify filling, transition, stopping, stopped, aborted, unknown, stale, and successful-completion rendering, including no false “Target reached” state.
- [ ] 3.3 Add responsive styling and reduced-motion behavior with static numeric equivalents; verify syntax and mocked rendering checks and document the narrow-screen and reduced-motion manual browser checklist without claiming real-browser automation.

## 4. Integration and acceptance

- [ ] 4.1 Update README accuracy, privacy, calibration, and acceptance documentation and reconcile these OpenSpec artifacts with any implementation learning; verify links, commands, and documented behavior match the delivered code.
- [ ] 4.2 Run `npm test`, `npm run check`, `git diff --check`, and `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all`; verify every command passes and inspect the diff to confirm public presets and privacy boundaries are unchanged.
- [ ] 4.3 Pause for supervised iPhone/Bluefy acceptance with the user; record observed endpoint accuracy, step transitions, Stop, disconnect, and background behavior and verify the physical Volcano is off after every stop or abort, without marking this task complete from mocked tests.

## Workflow follow-up

- Keep the implementation PR draft until plan review and required physical acceptance are complete.
- Archive this OpenSpec change only after every tracked task is complete and explicit approval is given.
- Keep the deferred items in `proposal.md` out of this implementation unless a separate change is approved.
