# Tasks

## 1. Regression coverage

- [x] 1.1 Add a delayed-discovery control regression where each discovery fits the timeout but the old aggregate batch does not; verify successful ready initialization, exact discovery count, and active queue state with `node --test tests/control.test.mjs`.
- [x] 1.2 Extend the fake client integration coverage to verify all eight control/status characteristics are discovered before notifications, supplied to control, and not discovered again by the initial status read; verify with `node --test tests/volcano-ble.test.mjs`.

## 2. Implementation

- [x] 2.1 Store and clean up the connection-scoped characteristic map and discover actuator characteristics through the existing granular client path; verify generation cleanup and existing client tests with `node --test tests/volcano-ble.test.mjs`.
- [x] 2.2 Remove the aggregate control initialization queue entry, reuse supplied characteristics, and queue only missing discoveries individually; verify fallback, timeout, serialization, and recovery behavior with `node --test tests/control.test.mjs tests/ble-queue.test.mjs`.

## 3. Delivery and acceptance

- [x] 3.1 Update README initialization and diagnostic documentation plus these OpenSpec artifacts; verify the documented behavior matches the diff and no private report data or unrelated feature changes are included.
- [x] 3.2 Run `npm test`, `npm run check`, `git diff --check`, relative-import resolution, the original delayed-discovery reproduction, and `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all`; verify every check passes.
- [ ] 3.3 Perform supervised iPhone/Bluefy connection, calibration, preset, Stop, disconnect, and reconnect acceptance and physically verify actuators after every failure; record versions and exact observations locally and do not mark this task complete from CI or mocks.
