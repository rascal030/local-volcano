# Tasks

## 1. Manual view and command review

- [x] 1.1 Add the fifth Manual tab, responsive layout, live temperature/actuator status, target form, and command-specific confirmation action; verify rendering and no write before on/target confirmation with mocked app tests.
- [x] 1.2 Execute reviewed target/heater/pump-on commands and immediate off commands through existing confirmed control methods; verify captured values, complete-status updates, cancel/Escape/disconnect cleanup, and failure behavior with `node --test tests/app-recovery.test.mjs`.

## 2. Safety integration

- [x] 2.1 Add bidirectional preset/calibration/manual mutual exclusion and revalidation at confirmation; verify active sequences block manual controls and manual actuators block preset/calibration start.
- [x] 2.2 Preserve persistent Stop and add hidden-page Stop for manual actuators without automatic restart; verify pump-then-heater-off, uncertain-state recovery, and zero automatic reconnect writes with app tests.

## 3. Documentation and acceptance

- [x] 3.1 Update README Manual controls, mutual exclusion, background behavior, privacy, and acceptance documentation plus OpenSpec artifacts; verify no preset-time override or automatic actuation is introduced.
- [x] 3.2 Run `npm test`, `npm run check`, relative-import resolution, `git diff --check`, and `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all`; verify all checks pass and inspect the final diff for unrelated changes.
- [ ] 3.3 Supervise physical target/heater/pump-on/off commands, preset/calibration exclusion, global Stop, disconnect, and background Stop; physically verify the Volcano is off after every test and record app/iOS/Bluefy/firmware versions locally without marking completion from mocks.
