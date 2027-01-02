# Design

## Context

`DEFAULT_STATUS_STALE_MS` is 10 seconds. The only recurring app timer currently performs stale checks and live-region updates; it does not read the device. Notifications are intermittent and notification-only snapshots are intentionally not complete fresh status. The supplied diagnostic report contains no idle `status.read` entries between connection and export, while an explicit recovery read succeeds.

## Decisions

### 1. Add a serialized foreground idle poll

Add a two-second interval that calls a dedicated idle-status function. It runs only when the current generation is connected and healthy, the page is visible, no preset/calibration workflow is active or stopping/unknown, and no Manual command is running. Pending reviews may remain open because a fresh read helps revalidate them.

The function uses `VolcanoControl.readStatus()` without recovery mode, so all four reads share the existing generation-scoped queue with other BLE work. An attempt ID stored while the read is in flight prevents overlapping idle polls. Disconnect resets that marker; late results from older generations are ignored.

### 2. Publish freshness without changing actuator state

A successful poll publishes only a complete status snapshot, updates current/target values, and dispatches `fresh-status` for the same attempt. It records the ordinary `status.read` diagnostics already produced by the control layer and does not show a success toast or overwrite the user’s workflow message on every poll.

Failures use the existing connection-health error path and render truthful uncertain state. The next idle poll is not allowed after uncertainty; explicit refresh/reconnect remains necessary. The 10-second stale check and all command timeouts remain unchanged.

### 3. Refresh read-only status on foreground return

When the page becomes visible, request the existing recovery status read if connected and no workflow owns the device. This clears simple staleness when possible but cannot clear timeout taint. It sends no actuator commands and never resumes a sequence or Manual actuator.

### 4. Make guidance state-accurate

Calibration guidance now has three states: disconnected users are told to connect; connected users without healthy complete status are told to refresh or reconnect; ready users see the heating/fill/full-endpoint instructions. This removes the contradictory permanent “Connect the Volcano first” message.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Polling interferes with active commands | Use the existing serialized queue and disable idle polls during every active workflow/Manual command |
| Overlapping interval callbacks | One in-flight marker per connection generation |
| Polling masks a dead connection | Retain stale detection, failure handling, uncertain state, and explicit recovery |
| Background radio use | No idle polling while hidden |
| False actuator activity | Poll is read-only and generation-checked; physical acceptance remains required |

## Verification Strategy

- Use captured interval callbacks and a controllable clock to prove the old stale transition and the keepalive preventing it while reads succeed.
- Verify complete-status publication, no overlapping polls, no hidden/active/Manual polls, no writes, and stale transition when polling stops.
- Verify foreground recovery reads and disconnected/stale/ready calibration guidance.
- Run the complete suite and strict OpenSpec validation; leave supervised Mac/iPhone acceptance open.
