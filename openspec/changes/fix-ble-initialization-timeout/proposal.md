# Proposal

## Why

Two iPhone connection attempts in the supplied diagnostic report completed GATT connection, service/characteristic discovery, identity reads, and notification setup, then failed in the same `initialize` queue entry. Both timed out at approximately 5.00 seconds and emitted `late_error` at approximately 5.02 seconds. The report shows many individual discoveries taking about 1 second.

`VolcanoControl.getReady()` currently wraps eight sequential `getCharacteristic()` calls in one queue entry with a 5-second timeout. A local reproduction with eight 200 ms discoveries and a 500 ms timeout produced the same `initialize: BLE command timed out`, all eight discoveries, and an uncertain queue. This is a confirmed aggregate-timeout software bug; it does not yet prove that every physical iPhone disconnect has the same cause.

## What Changes

- Discover every required control and status characteristic during `VolcanoReadonlyClient` setup, using the existing individually queued and generation-checked discovery path before notifications start.
- Pass the discovered characteristic map to `VolcanoControl` so initialization reuses it instead of repeating successful discovery.
- For callers that do not supply discovered characteristics, initialize each missing characteristic in its own queue entry and diagnostic stage rather than one aggregate five-second batch.
- Preserve the existing 5-second per-operation timeout, serialized actuator commands, explicit reconnect, Stop recovery, and late-result suppression.

## Capabilities

### New Capabilities

- `ble-initialization-discovery`: Granular characteristic initialization, reuse of connection-scoped discoveries, and actionable diagnostics without aggregate batch timeouts.

## Impact

- Affected application files: `volcano-ble.js`, `control.js`, and their tests.
- Documentation: `README.md` and these OpenSpec artifacts.
- No UUID, BLE encoding, actuator command, public preset, calibration, settings, backend, or runtime dependency changes.

## Safety and Non-Goals

- No blind timeout increase, automatic retry, automatic reconnection, sequence resumption, or keepalive traffic.
- No claim of physical iPhone resolution from mocked tests; supervised Bluefy acceptance remains required.
- No private diagnostic report, serial number, calibration, or selected setting is committed or uploaded.
- The separate deflation-compensation work is explicitly out of scope.
