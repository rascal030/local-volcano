# Proposal

## Why

Users want a Manual page for direct Volcano interaction instead of only guided calibration and presets. Direct actuator control increases risk, so it must not bypass the existing confirmation, fresh-status, Stop, or recovery safeguards.

## What Changes

- Add a fifth **Manual** tab with current/target temperature and heater/pump state.
- Require fresh healthy status and explicit review before target-temperature, heater-on, or pump-on commands. Heater-off and pump-off execute directly from an explicit button press.
- Revalidate the reviewed command at confirmation and publish only confirmed complete status snapshots.
- Block manual commands during presets, calibration, stopping, uncertain state, or another review. Block preset/calibration start while manual actuators are active.
- Keep Stop available and attempt to stop manual actuators when the page becomes hidden. Never resume them automatically.
- Preserve actuator-free automatic reconnect and calibration-based preset timing.

## Capabilities

### New Capabilities

- `manual-controls`: Reviewed direct actuator commands, mutual exclusion, confirmed status, persistent Stop, and background protection.

## Impact

- Affected files: `app.js`, `index.html`, `styles.css`, app recovery/smoke tests, README, and OpenSpec artifacts.
- Existing `VolcanoControl` command methods and BLE encoding are reused without protocol changes.

## Safety and Non-Goals

- No automatic manual command on landing or reconnect, no bypass of confirmation for on/target commands, and no manual control during an active sequence.
- No preset-time override editor, automatic reconnection of actuators, sequence resumption, or claim of physical safety from mocked tests.
- Backgrounding attempts Stop but cannot guarantee RF delivery; users must always verify the heater and pump physically after failures.
