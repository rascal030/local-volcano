# Design

## Context

`VolcanoReadonlyClient.connect()` currently always calls `navigator.bluetooth.requestDevice()`. The app resets to the first preset on initialization, while calibration profiles already persist their active ID. Local settings currently contain only deflation compensation. There is no saved device metadata repository.

## Decisions

### 1. Add a validated local device repository

Add `device-store.js` and `LOCAL_KEYS.deviceMetadata`. A single record contains `schemaVersion: 1`, `deviceId`, nullable `name`, `model`, `serialNumber`, `firmware`, `bleFirmware`, and an ISO `lastConnectedAt`. Validate types, lengths, control characters, and timestamps. Persist before updating memory; `clear()` writes null and clears memory.

A load failure is nonfatal: show a local metadata warning and retain manual Connect. Saved serial/device names join the existing diagnostic redaction history so disconnecting does not expose them in later reports.

### 2. Persist the last preset without changing calibration storage

Add nullable `lastPresetId` to local settings with the existing preset-ID format. Older records receive null through normalization. `SettingsRepository.setLastPreset()` uses the same validate/write-then-update pattern as compensation.

Initialization selects the saved preset when it still exists, otherwise the first catalog preset. Existing `CalibrationRepository` active-profile persistence remains authoritative for profile restoration; no duplicate profile store is introduced.

### 3. Allow an already-granted device in the client

Change `VolcanoReadonlyClient.connect()` to accept an optional device. When supplied, skip `requestDevice()` and use that object for the existing generation-scoped GATT discovery and notification flow. Manual calls retain the current device chooser and filters.

### 4. Attempt one actuator-free landing reconnect

After catalog, settings, calibration, diagnostics, and device metadata load, render the restored defaults. If a saved device exists, the page is visible, and `getDevices()` is a function, make one attempt:

1. Call `getDevices()` and find an exact saved `device.id` match.
2. If found, call the app connection flow with that device and an automatic trigger marker.
3. If unsupported, hidden, missing, denied, or failed, leave manual Connect available and show a concise fallback status. Do not call `requestDevice()` and do not retry automatically.

The existing connection performs discovery, identity reads, notifications, and one status read only. Tests must assert zero target/heater/pump writes. A manual click during an automatic attempt wins through the existing connection guards; no second connection is created.

### 5. Save defaults only after a confirmed connection

After the initial complete status succeeds, save device metadata and the selected preset independently so one failed write does not block the other or disconnect the device. The active profile is already persisted by its repository. Metadata/write failures produce a visible warning but do not turn a working manual connection into a failure.

Device view shows saved metadata, last-connected time, and auto-connect status. Forget requires confirmation, clears only device metadata, and disables future automatic attempts; calibration, presets, compensation, and diagnostics are not cleared.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Bluefy lacks `getDevices()` or returns no saved ID | Feature-detect and retain manual Connect; physical acceptance remains open |
| Saved device is out of range or powered off | One failed GATT attempt falls back to manual without retry |
| Automatic connection is mistaken for automatic operation | No actuator calls; explicit Start/manual controls remain separate |
| Serial metadata leaks | IndexedDB only, diagnostic redaction history, confirmed Forget |
| Restored preset was removed | Fall back to the first valid public preset |
| Metadata storage fails | Keep the working connection and show a warning; manual behavior remains available |

## Verification Strategy

- Unit-test metadata validation, persistence, clearing, failed writes, settings migration, and last-preset persistence.
- Test the client’s supplied-device path without `requestDevice()` and with generation cleanup intact.
- Mock landing scenarios for first run, supported automatic reconnect, unsupported API, missing/denied device, restored preset/profile, hidden page, and zero actuator writes.
- Test metadata display, redaction, Forget, and independent storage failures.
- Run all tests, syntax/import/diff checks, and strict OpenSpec validation. Require supervised Bluefy acceptance before claiming automatic reconnect works physically.
