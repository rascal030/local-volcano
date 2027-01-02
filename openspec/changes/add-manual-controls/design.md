# Design

## Context

`VolcanoControl` already provides confirmed target, heater, pump, and Stop operations. The app has one confirmation modal for presets, connection-health/freshness checks, and background abort only for runner/calibration sessions. Manual actuators need the same guards plus mutual exclusion and background coverage.

## Decisions

### 1. Add a Manual view with explicit command review

Add a fifth navigation item and a Manual template showing current/target temperature and heater/pump state. A target form accepts 40–230 °C. Heater-on, pump-on, and target submission open the existing modal with command-specific text and a captured command object. The modal confirm action is switched between preset and manual handlers.

Heater-off and pump-off skip the modal because the user explicitly requested the off command. Every command requires a connected, healthy, complete fresh status and no active/stopping/unknown preset or calibration, no pending preset review, and no other manual review or command. On/target commands also reject faults and service mode; off commands remain available during a reported device fault when the connection is healthy.

### 2. Revalidate and confirm before publishing

Confirmation clears the pending review and revalidates availability before calling the existing control method. Target, heater, and pump methods already poll for confirmation. Only the returned complete status updates live values and the success message. Failure follows the existing error/health/diagnostic path and never shows a false success.

The modal cancel, Escape, and disconnect paths clear pending manual review. Timing compensation remains locked during either preset or manual review.

### 3. Make workflows mutually exclusive

`manualReady()` blocks manual commands during active or uncertain preset/calibration sessions and pending reviews. Preset Start and calibration additionally reject active manual heater/pump state, and their buttons are disabled in that state. This prevents two state machines from issuing conflicting commands.

The existing global Stop remains available. Manual off commands use the same confirmed control methods; uncertain connections retain guided Stop/recovery rather than pretending a manual off succeeded.

### 4. Cover manual actuators on backgrounding

On `visibilitychange` to hidden, clear any unconfirmed manual review. If no preset/calibration session owns the actuators but last confirmed status reports heater or pump activity, call the existing `stopActiveSessions()` path, which commands pump off then heater off and polls for confirmation.

Runner/calibration background abort remains unchanged and takes ownership when those sessions are active. Manual actuators are never restarted on return. The UI warns that background Stop can fail and physical verification is required.

### 5. Preserve automatic reconnect as read-only

The new commands are reachable only through explicit Manual view actions. The landing auto-connect path does not call them and existing tests continue to assert zero automatic actuator writes.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Accidental heater/pump activation | Review on/target commands, explicit off buttons, clear warning text |
| Preset and manual commands conflict | Bidirectional mutual exclusion and revalidation at confirmation |
| Background manual actuator remains on | Hidden-page Stop attempt plus physical-verification warning |
| UI shows success after failed command | Publish only confirmed complete status; retain uncertain/recovery state |
| Modal action confusion | Switch confirm action and label explicitly for preset versus manual review |
| Manual off is assumed to work during uncertainty | Require healthy fresh status for manual page commands and retain safe Stop recovery |

## Verification Strategy

- Mock Manual navigation, on/target review with no write before confirmation, confirmed on/target writes, immediate off, and status labels.
- Verify preset/calibration mutual exclusion, cancel/Escape/disconnect cleanup, and no command during active sequences.
- Verify hidden-page manual Stop, no automatic restart, persistent global Stop, and zero actuator writes during auto reconnect.
- Run all tests, syntax/import/diff checks, and strict OpenSpec validation. Require supervised physical acceptance for every manual command and background Stop.
