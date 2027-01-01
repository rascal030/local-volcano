# Proposal

## Why

Users cannot see how active pump time maps to balloon filling or to individual temperature steps. The current “Balloon full” wording and 5 L default can imply a measurement or encourage complete filling even though no BLE volume reading or official volumetric pump-flow specification is available.

## What Changes

- Add a snapshot-driven balloon visualization showing percentage of the calibrated target, plus segmented program-step progress.
- Add optional, locally stored target-endpoint metadata so the app can show approximate liters without assuming a universal balloon capacity or pump-flow rate.
- Keep legacy profiles usable for timing and target progress while hiding liter estimates until their endpoint metadata is confirmed.
- Replace user-facing “full” terminology with “target” or “endpoint” and require explicit capacity and target inputs for new volume estimates.
- Preserve explicit Start, safe Stop, transition pauses, background abort, and the public-preset privacy boundary.

## Capabilities

### New Capabilities

- `fill-visualization`: Accessible target-fill and program-step visualization driven by execution state.
- `calibration-endpoints`: Local target-endpoint metadata, legacy compatibility, and accuracy-safe calibration wording.

## Impact

- Affected application files: `app.js`, `styles.css`, `calibration-store.js`, `calibration.js`, a pure fill-progress view module, and their tests.
- Documentation: `README.md` and these OpenSpec artifacts.
- No BLE protocol, actuator timing, public preset schema, backend, or runtime dependency changes are proposed.

## Non-Goals

- No claim of measured volume, physical fullness, or a fixed 30 L/min balloon-fill rate.
- No automatic actuator commands, independent animation clock, or catch-up after backgrounding.
- No local preset editor, cloud sync, session history, or external flowmeter integration in this change.

## Deferred Backlog

| Priority | Item | Exit condition |
| --- | --- | --- |
| Next | Supervised iPhone/Bluefy acceptance of calibration and actuator timing | Observed endpoints, transitions, Stop, disconnect, and background behavior recorded |
| Later | Local preset editing/source and optional Git bootstrap | Local catalog workflow approved after the current workflow is accepted |
| Research | True volume measurement through an external flowmeter or officially documented BLE characteristic | Reliable measurement method and accuracy requirements identified |
