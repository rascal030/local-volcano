# Proposal

## Why

The current schedule divides the calibrated endpoint time into shares, but the pump pauses between temperature steps. The balloon can deflate while the pump is off, so the same calibrated total can finish below the intended endpoint. The user wants a configurable minimum top-up added to every step.

## What Changes

- Add one app-wide `deflationCompensationMs` setting, stored only in IndexedDB and defaulting to 500 ms per step.
- Let the user edit the setting locally from 0 to 10,000 ms per step; lock editing while a run or calibration is active, stopping, unknown, or under start review.
- Preserve each calibrated share as the base duration, then add the fixed top-up to every step. Show base time, top-up, step total, and program total before execution.
- Capture the preset, calibration endpoint, and compensation value at Start review so the confirmed schedule is the schedule executed.
- Keep the default visible as a starting value, not a measured deflation rate, and warn that excessive top-up can overfill the balloon.

## Capabilities

### New Capabilities

- `deflation-compensation`: Local timing-setting persistence, explicit per-step schedule top-up, truthful preview, and execution with the reviewed value.

## Impact

- Affected application files: `app.js`, `presets.js`, `execution.js`, `styles.css`, `settings.js`, `settings-store.js`, and their tests.
- Documentation: `README.md` and these OpenSpec artifacts.
- Public `presets.json`, its schema, calibration profiles, BLE commands, and device protocol remain unchanged.

## Safety and Privacy

The 500 ms default is user-selected, not experimentally validated. It adds real pump runtime and can overfill a balloon if too high. The app must show the added total, require the existing explicit Start confirmation, preserve Stop and abort behavior, and require supervised physical acceptance. The setting is private local data and must never be added to public presets, diagnostics, analytics, or uploads.

## Non-Goals

- No measured deflation or volume claim, automatic compensation tuning, flow-rate assumption, or physical-full indicator.
- No per-preset or per-balloon setting, public preset metadata, automatic actuator adjustment, or changes during an active sequence.
- No automatic reconnection, sequence resumption, background catch-up, or new BLE behavior.
