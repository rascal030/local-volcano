# Proposal

## Why

The Mac workflow remains connected, while the iPhone reports repeated BLE timeouts or disconnects and uncertain UI state. Local reproduction confirmed that timed-out commands can execute later and that status reads overlap. Code inspection also found that unexpected disconnects erase active session state and command failures do not necessarily change the healthy-connected indicator.

## What Changes

- Serialize all application-issued GATT discovery, reads, writes, and notification setup within each connection, and publish only complete status snapshots.
- Cancel queued work on timeout, invalidate uncertain in-flight operations, prevent late results from updating current UI, and block routine commands until explicit recovery.
- Replace the binary connection presentation with explicit health, freshness, and last-confirmed session state.
- Preserve unexpected-disconnect context, ignore stale connection callbacks, require explicit reconnect, and keep Stop or guided recovery available when actuator state is active or unknown.
- Add sanitized, local-only diagnostics with user-gesture clipboard copy, failure-only manual fallback, and confirmed clearing so the physical iPhone failure can be localized without uploading private data.

## Capabilities

### New Capabilities

- `ble-operation-queue`: Serialized GATT work, timeout invalidation, late-result handling, and complete status snapshots.
- `connection-state-recovery`: Truthful connection health, stale session context, explicit reconnect, and safe Stop recovery.
- `ble-diagnostics`: Sanitized local failure events and user-controlled diagnostic export.

## Impact

- Affected application files: `volcano-ble.js`, `control.js`, `app.js`, `store.js`, potentially the runner/calibration adapters, and their tests.
- Documentation: `README.md` and these OpenSpec artifacts.
- No UUID, BLE command encoding, preset schema, calibration schema, backend, or runtime dependency change is proposed.

## Evidence and Limits

- A local deferred-write reproduction produced two `BLE command timed out.` outcomes, then executed `heaterOn` after the first write was released; the heater changed to true. The same harness observed four concurrent status reads.
- The [Web Bluetooth specification](https://bluetooth.spec.whatwg.org/) says sites need to serialize API use and/or provide retry behavior because concurrent operations can fail.
- The physical iPhone root cause is not yet confirmed. Bluefy version, iOS version, exact errors, operation timings, foreground state, and other connected clients must be captured before attributing the issue to Bluefy, the Volcano, or timeout values.

## Non-Goals

- No automatic reconnection, sequence resumption, or automatic actuator-write retry.
- No blind timeout increase, keepalive traffic, or claim that serialization alone proves an iPhone fix.
- No automatic diagnostic upload, public logs, serial numbers, calibration data, or raw device-status payloads.

## Prioritization

Implement this recovery change before the estimated fill visualization. Animation and liter estimates are misleading if the underlying connection and actuator state are uncertain.
