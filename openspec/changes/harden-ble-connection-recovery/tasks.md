# Tasks

## 1. Regression evidence and diagnostics

- [x] 1.1 Add regression tests for cancelled queued writes and one-in-flight status reads; run `node --test tests/control.test.mjs` before the fix and record the current late `heaterOn` and four-concurrent-read failures as the baseline.
- [x] 1.2 Add a bounded local diagnostic event store with manual copy/export and confirmed clearing; verify persistence, retention, clearing, redaction, and absence of private fields with `node --test tests/ble-diagnostics.test.mjs`.
- [x] 1.3 Instrument connect, discovery, subscription, read, write, confirmation, timeout, disconnect, and visibility paths with sanitized stage and duration events; verify chronological mocked failures and export redaction with the diagnostics and app tests.

## 2. Serialized transport and timeout safety

- [x] 2.1 Introduce a shared generation-scoped queue for discovery, reads, writes, and notification setup; verify with `node --test tests/control.test.mjs tests/volcano-ble.test.mjs` that the maximum application-issued GATT concurrency is one and the baseline regression passes.
- [x] 2.2 Implement queued-timeout cancellation, in-flight generation tainting, late-result suppression, and the explicit serialized safe-stop path; verify that no cancelled or routine late write executes and pending or unknown Stop states remain visible with `node --test tests/control.test.mjs tests/execution.test.mjs tests/calibration.test.mjs`.
- [x] 2.3 Publish only complete timestamped status snapshots and preserve stage-specific browser errors; verify sequential reads, partial-read invalidation, freshness metadata, and opaque Bluefy-style error reporting with `node --test tests/control.test.mjs tests/volcano-ble.test.mjs`.

## 3. Connection health and recovery UI

- [x] 3.1 Add a pure connection-health reducer and derive the header from GATT state, command outcomes, and status freshness; verify connecting, healthy, uncertain, disconnected, and timeout-while-GATT-connected transitions with `node --test tests/connection-health.test.mjs` and app smoke tests.
- [x] 3.2 Preserve last-confirmed session context on unexpected disconnect and generation-check every callback and late completion; verify stale timestamps, no idle reset, no old-generation mutation, and no automatic resume with app and runner tests.
- [x] 3.3 Add explicit reconnect and Stop/guided-recovery behavior based on fresh or last-confirmed actuator state while preserving background abort; verify active-actuator Stop visibility, unknown-state instructions, explicit restart, and no foreground catch-up with app and execution tests.

## 4. Integration and physical acceptance

- [x] 4.1 Update README recovery, diagnostics, privacy, and acceptance documentation and reconcile these OpenSpec artifacts with implementation learning; verify links, commands, and documented behavior match the code.
- [x] 4.2 Run `npm test`, `npm run check`, `git diff --check`, and `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all`; verify all checks pass and inspect the diff for private data, unrelated changes, and automatic network logging.
- [ ] 4.3 When physical access is available, perform supervised Mac and iPhone/Bluefy comparison with the user; record exact errors, operation timings, app/iOS/Bluefy/firmware versions, other clients, distance, Auto-Lock and visibility transitions, and verify the physical Volcano is off after every failure. Leave unchecked until that evidence exists; never mark completion from mocks.

## 5. Direct report-copy follow-up

- [x] 5.1 Create diagnostic reports synchronously and invoke clipboard writing directly from the Copy report gesture; verify successful copy hides the textarea, clipboard denial reveals only the manual fallback, synchronous report creation does not flush storage, and confirmed clearing removes fallback content with `node --test tests/ble-diagnostics.test.mjs tests/app-smoke.test.mjs`.
- [x] 5.2 Update diagnostic privacy and acceptance documentation and run `npm test`, `npm run check`, `git diff --check`, and `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all`; verify all checks pass and no report content is uploaded automatically.

## Workflow follow-up

- Implement this change before the estimated fill visualization because progress UI depends on trustworthy state.
- Do not add automatic reconnection, actuator retries, keepalives, or timeout tuning without a separately reviewed decision and evidence.
- Merge after CI passes under the user’s standing iPhone delivery instruction; this does not complete physical acceptance task 4.3.
- Archive only after all tracked tasks and supervised physical acceptance are complete.
