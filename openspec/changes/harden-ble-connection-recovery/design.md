# Design

## Context

The current command queue races each operation against a timeout but leaves the underlying operation in the promise tail (`control.js:64-71`). A timed-out entry can therefore run later, and a blocked entry can make subsequent callers time out while waiting. Status reads issue four reads through `Promise.all` (`control.js:74-80`), while service discovery also overlaps operations (`volcano-ble.js:82-86`).

A local deferred-write harness against the current code produced:

```json
{"firstOutcome":"BLE command timed out.","secondOutcome":"BLE command timed out.","writesBeforeRelease":["target"]}
{"writesAfterFirstReleased":["target","heaterOn"],"heater":true,"maxConcurrentStatusReads":4}
```

The UI has separate state-accuracy problems. The header is derived from a boolean (`app.js:100-110`), unexpected disconnect calls `clearConnection()` and resets active sessions (`app.js:321-333`, `app.js:360-363`), and Stop visibility does not directly consider fresh device-reported actuator bits. Temperature and status values have no freshness timestamp (`app.js:266-288`).

The [Web Bluetooth specification](https://bluetooth.spec.whatwg.org/) permits concurrent-operation failures and advises sites to serialize API use and/or offer retries. The [official S&B troubleshooting guidance](https://support.storz-bickel.com/hc/en-us/articles/35848047118097-S-B-Web-App) also recommends ensuring no other Bluetooth device is connected. These are diagnostic inputs, not proof of the physical iPhone root cause.

## Goals / Non-Goals

**Goals:**

- Prevent late or overlapping application-issued GATT operations.
- Make timeout, disconnect, stale data, and unknown actuator state explicit.
- Preserve a safe, explicit Stop and recovery path.
- Capture sanitized evidence for Mac/iPhone comparison.

**Non-Goals:**

- No automatic reconnect, resume, actuator retry, or keepalive.
- No timeout tuning before measurements justify it.
- No claim of a Bluefy fix until supervised on-device evidence demonstrates it.
- No automatic log transmission or private diagnostic payloads.

## Decisions

### 1. Use one generation-scoped GATT queue

Share a queue between `VolcanoReadonlyClient` and `VolcanoControl` for each connection generation. Route service and characteristic discovery, reads, writes, and notification setup through it; notification callbacks also carry their generation but are not themselves GATT requests.

Each queue entry records its generation, operation stage, enqueue time, start time, deadline, and cancellation state.

- If an entry times out while queued, mark it cancelled so it cannot start when the tail settles.
- If an entry times out while running, taint that connection generation as uncertain. JavaScript cannot cancel the underlying GATT promise, so its late settlement is diagnostic-only and cannot update current UI or release routine work.
- Block routine commands on a tainted generation. Only an explicit safe-stop or guided-recovery operation may be queued behind earlier work; its pending or unconfirmed state must remain visible.
- On disconnect, invalidate the generation and cancel every entry that has not started. A reconnect creates a new generation and queue, and callbacks from older generations are ignored.
- Never automatically retry an actuator write. A safe-stop operation remains serialized behind earlier work so a late earlier write cannot be followed by an unordered routine command.

Track queue-wait and execution durations separately. An overall deadline still protects callers, but diagnostics must show whether time was spent waiting or executing.

### 2. Publish complete, timestamped status snapshots

Read required status characteristics sequentially through the shared queue. Publish a polled snapshot only after all required values succeed, with a completion timestamp. If any required read fails, invalidate the whole snapshot rather than combining partial data with older values.

Notifications may update individual last-known values with source and receipt timestamps, but must not mark a complete polled snapshot fresh. The UI must distinguish live fresh data from last-confirmed stale data.

Preserve browser error name, message, and numeric code at the failing stage instead of converting every failure to a generic timeout or silently treating it as an absent optional field.

### 3. Derive UI from a connection-health state machine

Add a pure reducer with explicit `connecting`, `healthy`, `uncertain`, and `disconnected` states. Healthy requires a current generation, GATT connection, no timeout taint, and a fresh complete status. Command timeouts and stale status move the presentation to uncertain even if `device.gatt.connected` remains true. Simple staleness can be cleared by an explicit complete read; a timeout-tainted generation cannot and requires reconnecting.

Notification-only values are marked `complete: false`, labeled as non-complete, and excluded from Start eligibility until a complete polled status arrives.

Unexpected disconnect must preserve the last confirmed runner or calibration snapshot and timestamp, marked stale, rather than calling the idle-reset path. A user-initiated disconnect may clear session context only after the requested stop outcome is confirmed or explicitly acknowledged as unknown.

Derive Stop and guided-recovery visibility from connection health plus fresh or last-confirmed actuator bits, not only from runner state. After reconnect, a fresh status showing an active heater or pump must expose an explicit Stop action.

### 4. Make recovery explicit and generation-safe

Reconnect requires a user action, a new generation, and a fresh complete status before new calibration or preset execution. No sequence resumes automatically. Old notifications, late command completions, and late disconnect events cannot mutate the new generation.

Example presentations:

- “Connection uncertain — last confirmed status 8 seconds ago. Verify the heater and pump physically.”
- “Disconnected during step 2 — last confirmed filling at 12:03:04. Current device state is unknown.”
- “Stop pending behind an earlier BLE operation. Do not assume the actuators are off.”

Existing visibility-change abort behavior remains intact, and foregrounding never catches up elapsed time.

### 5. Add bounded, sanitized local diagnostics

Store a bounded diagnostic event buffer under a separate local IndexedDB key. Use a field whitelist containing timestamps, generation, operation type and stage, queue wait, execution duration, visibility state, and sanitized error classification. Exclude serial numbers, identity values, calibration profiles, raw status payloads, temperatures, and characteristic contents. Redaction history persists after the active identity is cleared, and events are flushed at connection, error, visibility, export, and clearing transitions.

Provide an explicit Copy report action and confirmed clearing. Create the report synchronously and invoke `navigator.clipboard.writeText()` directly from the button gesture before awaiting storage, preserving iOS user activation. Successful copies do not render a report textarea. If clipboard access is unavailable or denied, show a manual-copy fallback containing the same sanitized report. There is no automatic upload, analytics, or remote logging. The supervised acceptance record separately captures user-supplied iOS, Bluefy, app, and Volcano firmware versions plus other-client and Auto-Lock conditions; those values are never committed to Git.

### 6. Implement in evidence-preserving order

First retain the late-write and concurrency reproductions as regression tests. Add diagnostics, then replace the transport queue and status publication, then introduce the UI health reducer and recovery flow. Complete Mac and iPhone comparison before claiming resolution. Only a separate reviewed change should adjust timeout values if the resulting measurements show that they are inappropriate.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Serialization increases latency | Measure queue and execution time; never reintroduce overlapping GATT calls to hide latency |
| A safe stop remains stuck behind a hung operation | Show pending/unconfirmed state, request physical verification, and offer explicit disconnect/reconnect recovery |
| Late promises mutate new UI state | Generation-check every completion and callback; late results are diagnostic-only |
| Diagnostics expose private data | Whitelist fields, bound retention, require manual export and confirmed clearing, and test redaction |
| The physical cause is external to the queue | Capture Bluefy/iOS/firmware, other-client, distance, and visibility evidence before claiming a fix |
| State-machine complexity introduces new UI bugs | Keep the health reducer pure and test every transition and stale-callback case |

## Migration Plan

- Existing calibration, presets, and device settings require no migration.
- Add only a separate local diagnostic store; clearing it must not affect calibration or presets.
- Planning PR #6 is merged. Deliver the implementation through a ready PR for CI and merge after automated checks pass under the user’s standing iPhone delivery instruction; do not claim physical acceptance from that merge.
- Rollback must retain the regression tests and must not restore the known late-write behavior without an explicit safety review.

## Verification Strategy

- Prove the current late-write and four-read reproductions, then verify the fixed queue permits at most one operation in flight and no cancelled write executes.
- Test in-flight late completion, partial status failure, stale callbacks, unexpected disconnect, reconnect, active-actuator Stop, and background abort.
- Inspect diagnostic exports for private fields and verify no network path exists.
- Run all Node.js, syntax, diff, privacy, and strict OpenSpec checks.
- Pause for supervised Mac and iPhone/Bluefy acceptance with physical actuator verification after every failure; mocked tests are insufficient.
