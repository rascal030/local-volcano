# Proposal

## Why

On both Mac and iPhone, an idle connection becomes uncertain after the 10-second stale interval and disables Review & start. The supplied report shows a successful connection and status read at 00:42:04, no subsequent status read before export at 00:44:25, and a successful manual recovery read in an earlier session. GATT therefore remains connected while the app incorrectly allows its only freshness evidence to expire. Calibrate also always says “Connect the Volcano first,” even when connected.

## What Changes

- Poll complete status every two seconds while a healthy connection is foregrounded and idle, using the existing serialized routine read queue.
- Publish only complete generation-matched snapshots and refresh connection health without sending actuator commands.
- Avoid overlapping polls and polling while hidden, during preset/calibration/manual activity, or after connection health becomes uncertain.
- Refresh read-only status when returning to the foreground; never restart actuators or sequences.
- Make calibration guidance distinguish disconnected, connected-but-not-fresh, and ready states.
- Preserve the 10-second stale detector and all existing BLE timeouts.

## Capabilities

### New Capabilities

- `idle-status-keepalive`: Read-only foreground status freshness and state-accurate guidance.

## Impact

- Affected files: `app.js`, app recovery/smoke tests, README, and OpenSpec artifacts.
- No BLE protocol, actuator, preset-timing, or timeout changes.

## Safety and Non-Goals

- No automatic target/heater/pump writes, sequence resumption, or manual actuator restart.
- No polling in the background and no automatic routine retry after uncertainty or timeout taint.
- Mocked freshness tests do not replace supervised physical acceptance.
