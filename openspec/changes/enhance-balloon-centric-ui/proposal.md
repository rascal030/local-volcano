# Proposal

## Why

The Run view treated balloon filling as a generic progress bar buried below temperature metrics, preset selectors, and a prominent deflation-compensation card. The core use case — watching a balloon fill — was visually secondary. Users also had no haptic confirmation of critical actions (Stop, errors, completion), no at-a-glance preset temperature profile, and a bare "Connecting…" message during long Bluefy connection times.

## What Changes

- Redesign the Run view around a balloon-fill SVG hero that shows percent-of-target, with a segmented step timeline colored by temperature.
- Add haptic feedback via the Vibration API for key actions (tap, confirm, stop, error, complete, connect, disconnect, step transitions), with a local settings toggle.
- Add proportional temperature-timeline bars to preset cards.
- Add rotating Claude Code-style connection messages and an animated connecting indicator during Bluetooth setup.
- Demote deflation compensation from a prominent card to a compact collapsible row.

## Capabilities

### New Capabilities

- `balloon-fill-visualization`: SVG balloon hero with target-relative fill, segmented step timeline, and idle/active/heating states.
- `haptic-feedback`: Vibration API patterns wired to app events with a persistent local toggle.
- `connection-experience`: Rotating connection messages and animated connecting indicator.

### Modified Capabilities

- `deflation-compensation`: UI presentation changed from prominent card to compact collapsible details row. Behavior unchanged.

## Impact

- Affected files: `app.js`, `styles.css`, `settings.js`, `settings-store.js`, `index.html`, `package.json`, `version.js`, new `haptics.js`, new `fill-progress.js`, and their tests.
- No BLE protocol, actuator timing, public preset schema, backend, or runtime dependency changes.
- Version bumped from 0.2.1 to 0.3.0 (minor: backward-compatible features).

## Non-Goals

- No measured-volume claim, physical-full indicator, or fixed flow-rate assumption.
- No independent animation clock, actuator timing change, automatic resume, or background catch-up.
- No changes to safety-critical confirmation, Stop, mutual exclusion, or background-abort behavior.
