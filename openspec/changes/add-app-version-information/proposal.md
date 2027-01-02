# Proposal

## Why

The website and diagnostic reports do not identify the app version. This makes it difficult to know which deployed code produced a physical iPhone failure report.

## What Changes

- Add one semantic `APP_VERSION` constant synchronized with `package.json` by a regression test.
- Show that version in the website footer and Device view.
- Add the same `appVersion` field to diagnostic reports created for clipboard copying or export.
- Keep existing Volcano firmware and BLE firmware rows unchanged.

## Capabilities

### New Capabilities

- `app-version-information`: Visible semantic app version, package consistency, and diagnostic report identification.

## Impact

- Affected files: `version.js`, `app.js`, `ble-diagnostics.js`, `index.html`, `styles.css`, `package.json`, tests, README, and these OpenSpec artifacts.
- No BLE, actuator, preset, calibration, storage, backend, or runtime dependency changes.

## Non-Goals

- No fabricated commit SHA, build number, browser version, or firmware version.
- No automatic upload or new private data collection.
- No arbitrary release-version bump; the displayed value starts as the existing package version, 0.2.0.
