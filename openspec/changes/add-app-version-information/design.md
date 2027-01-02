# Design

## Context

The static site has no build-time version injection. `package.json` currently declares 0.2.0, while diagnostic reports contain only `schemaVersion`, `exportedAt`, and events. Device identity already has separate Volcano firmware fields.

## Decisions

### 1. One runtime constant with a package consistency test

Add `version.js` exporting `APP_VERSION = "0.2.0"`. A Node test reads `package.json` and requires exact equality plus semantic-version format, so a future release cannot update only one side unnoticed. This does not claim to identify a commit or build SHA.

### 2. Visible website version

Import the constant in `app.js`. Set a dedicated footer element to `App v0.2.0` during the existing header render and add an **App version** row to the Device view. The footer wraps on narrow screens. No additional network request is needed.

### 3. Diagnostic report identification

Import the same constant in `ble-diagnostics.js` and add `appVersion` beside the existing report `schemaVersion`. Keeping report schema version 1 is additive and backward-compatible. Clipboard copy, synchronous report creation, and export all use the same `createReport()` path.

## Safety and Privacy

The semantic app version is public static information, not private device data. No user agent, serial number, calibration, or other new metadata is collected. Actuator and BLE behavior are unchanged.

## Verification Strategy

- Test package/constant equality and semantic-version format.
- Extend app smoke coverage for the footer and Device row.
- Assert synchronous and exported diagnostic reports contain the same app version.
- Run the complete test suite, syntax checks, import resolution, diff checks, and strict OpenSpec validation.
