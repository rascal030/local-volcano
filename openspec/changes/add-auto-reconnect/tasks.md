# Tasks

## 1. Local metadata and defaults

- [x] 1.1 Add the validated device metadata repository and storage key; verify save/reload, nullable identity fields, invalid records, failed writes, and confirmed clearing with `node --test tests/device-store.test.mjs`.
- [x] 1.2 Add nullable last-preset settings with legacy normalization and persisted updates; verify old records, valid/invalid IDs, reload, and failed writes with `node --test tests/settings-store.test.mjs`.

## 2. Granted-device connection path

- [x] 2.1 Allow the BLE client to accept an already-granted device without calling `requestDevice()` while preserving manual discovery and generation cleanup; verify both paths with `node --test tests/volcano-ble.test.mjs`.
- [x] 2.2 Restore saved preset/profile defaults and attempt at most one visible, feature-detected landing reconnect with manual fallback; verify first run, supported, unsupported, missing, denied, hidden, and removed-preset cases with mocked app tests and zero actuator writes.
- [x] 2.3 Save metadata and preset only after confirmed connection, preserve manual behavior on independent write failures, and add saved-value redaction plus confirmed Forget; verify Device rendering and storage isolation with app and diagnostics tests.

## 3. Documentation and acceptance

- [x] 3.1 Update README auto-connect, defaults, metadata privacy, and fallback documentation plus OpenSpec artifacts; verify links and behavior match the implementation and no preset-timing override is introduced.
- [x] 3.2 Run `npm test`, `npm run check`, relative-import resolution, `git diff --check`, and `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all`; verify all checks pass and inspect the final diff for private data or unrelated changes.
- [ ] 3.3 On a supervised iPhone/Bluefy device, verify first manual connection, metadata reload, supported or unsupported automatic reconnect behavior, restored defaults, Forget, and zero automatic actuator activity; record app/iOS/Bluefy/firmware versions locally and do not mark completion from mocks.
