# Design

## Context

`state.live.status` currently represents both the last complete four-characteristic poll and a composite updated by PRJSTAT notifications. `onStatus` writes `complete: false` into that object and calls `render()`. `pollIdleStatus()` subsequently replaces it with `complete: true` and renders again. The supplied screenshots and a failing app regression confirm the resulting disabled/enabled oscillation.

## Decisions

### 1. Separate complete-poll and notification state

Keep `state.live.status` as the last complete polled snapshot. Add `state.live.notificationStatus` for newer PRJSTAT notification data and its receipt timestamp. Notifications update only the latter plus existing live temperature/target fields; they no longer mutate the complete poll’s `complete` flag.

`hasFreshCompleteStatus()` therefore continues to require healthy, untainted connection health and a complete poll. Before the first complete poll, notification-only state cannot enable starts. After a valid poll, routine notifications do not revoke that evidence; the existing 10-second stale detector can still revoke it.

### 2. Use newest state for safety, not for flicker

A `latestStatus()` selector returns notification state when present, otherwise the complete poll. Preset/calibration Start exclusion for active actuators, faults, and service mode, global Stop visibility, background Stop, Manual fault checks, and actuator displays use this newest state.

A heater/pump-active notification therefore blocks Starts and exposes Stop immediately even when the last poll reported off. Manual off remains available with healthy complete-poll evidence. A later complete poll supersedes older notifications; notifications received after that poll’s capture time remain visible until a newer poll.

### 3. Render source truthfully and avoid DOM churn

Manual and Device views distinguish “Complete status,” “Polled + notifications,” “Notification only; complete poll required,” and unhealthy/stale sources. A routine notification no longer produces a “Stale or incomplete” badge solely because it is partial.

Actuator, fault, or service-mode changes render the affected controls. Routine notifications and notification supersession update source labels and live regions without rebuilding the page; Device raw-register views may still render to show raw values. Complete polls render when they change actuator/health state or when Device raw values need refresh. Buttons and page structure therefore remain stable instead of alternating on every poll/notification pair.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| A newer active actuator is missed | Latest notification state blocks Starts and drives Stop/background safeguards immediately |
| Notification-only state enables Start | Complete-poll evidence is still mandatory before the first poll and after stale/uncertain health |
| Mixed source looks fully polled | Explicit “Polled + notifications” source labels and timestamps |
| Full-page renders still flicker or reset input | Repeated equivalent notifications use targeted live-region updates |
| Late notification is cleared by an older poll | Clear notification state only when the complete poll is newer |

## Verification Strategy

- Retain the new regression that failed before the fix: complete poll → routine notification → repeated notification → complete poll must not disable Manual controls.
- Verify active notification blocks Run/Calibrate, exposes Stop, leaves Manual off available, and a complete off poll restores Start.
- Update existing notification-source recovery tests and run all app/connection/control suites.
- Run strict OpenSpec, version sync, syntax/import/diff checks, then supervised physical acceptance remains open.
