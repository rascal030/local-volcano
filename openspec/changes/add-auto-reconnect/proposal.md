# Proposal

## Why

Users currently repeat device selection and preset selection on every landing. The user wants the last Volcano, preset, and calibration profile restored, with automatic reconnection after the first manual connection.

[MDN’s `getDevices()` documentation](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/getDevices) describes devices the origin is already allowed to access, including devices that are out of range or powered off. The [Web Bluetooth specification](https://bluetooth.spec.whatwg.org/) still requires user activation for scanning with `requestDevice()`. Bluefy’s support for `getDevices()` is not clearly documented, so support must be detected rather than assumed.

## What Changes

- Keep first connection and every unsupported/unavailable automatic attempt on the explicit manual Connect path.
- After a successful connection, store the origin-scoped device ID, device name, model, serial number, firmware, BLE firmware, and last-connected timestamp only in IndexedDB.
- On later landings, feature-detect `navigator.bluetooth.getDevices()`, find the saved device ID, and pass that already-granted device directly to the existing connection flow without calling `requestDevice()`.
- Restore the last preset through local settings and retain the existing persisted active calibration profile before attempting reconnection.
- Show automatic-connect status and saved metadata in Device view, with an explicit Forget action and diagnostic redaction for saved private values.
- Never automatically start heating, pumping, calibration, a preset, or a target-temperature write.

## Capabilities

### New Capabilities

- `auto-reconnect`: Granted-device reuse, manual fallback, local Volcano metadata, last-default restoration, and actuator-free landing behavior.

## Impact

- Affected files: `app.js`, `volcano-ble.js`, `store.js`, `settings.js`, `settings-store.js`, a new device metadata repository, Device view, tests, README, and OpenSpec artifacts.
- No public preset, calibration timing, BLE encoding, actuator command, backend, or runtime dependency changes.

## Safety and Privacy

Automatic connection performs only the existing discovery, identity reads, notifications, and status read. It never sends an actuator command. Saved serial/device metadata is private local data, is redacted from diagnostics, and can be erased with Forget. A failed metadata write must not disable manual connection.

## Non-Goals

- No scanning or `requestDevice()` call without a user gesture, no automatic retry loop, no background reconnect, and no claim that Bluefy supports `getDevices()` until physically verified.
- No automatic actuator action, sequence resumption, manual-control page, or preset-time override editor.
