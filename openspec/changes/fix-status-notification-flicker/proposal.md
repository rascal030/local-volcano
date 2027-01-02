# Proposal

## Why

After the idle keepalive release, controls continually alternate between clickable and greyed out. Two supplied Manual screenshots show the same connection alternating between “Complete status” and “Stale or incomplete.” A new regression reproduces the failure on the first routine PRJSTAT notification.

The cause is shared-state overwrite: every notification sets `complete: false` and renders disabled controls; the next complete poll sets `complete: true` and renders them enabled again. Notification arrival is not a connection failure and must not repeatedly revoke a still-fresh complete poll.

## What Changes

- Store the last complete polled status separately from newer PRJSTAT notifications.
- Keep readiness based on healthy, fresh, complete poll evidence; routine notifications no longer mark that poll incomplete.
- Use the newest notification for actuator-active Start exclusion, Stop visibility, displayed actuator state, and Manual fault checks.
- Preserve disabled starts when no complete poll has arrived or when health is stale/uncertain.
- Label mixed sources truthfully as “Polled + notifications” and avoid unnecessary full-page renders for repeated routine notifications.
- Release the backward-compatible fix as `v0.2.2` with synchronized static URLs.

## Capabilities

### New Capabilities

- `notification-status-stability`: Stable readiness with separate complete-poll and notification state.

## Impact

- Affected files: `app.js`, app recovery tests, README, version manifests/static URLs, and OpenSpec artifacts.

## Safety and Non-Goals

- No weaker stale timeout, no automatic actuator commands, and no Start during active/stopping/unknown workflows.
- Heater/pump-active notifications still block preset/calibration starts and expose Stop immediately; fault and service-mode notifications also block Starts and Manual on/target commands.
- Mocked rendering tests do not replace supervised physical acceptance.
