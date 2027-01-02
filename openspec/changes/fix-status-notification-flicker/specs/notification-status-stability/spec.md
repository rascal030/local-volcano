# Spec Delta

## Purpose

Keeps control readiness stable across routine notifications and complete polls without weakening freshness or actuator safeguards.

## ADDED Requirements

### Requirement: Independent complete and notification state
The system SHALL store the last complete polled status separately from newer PRJSTAT notifications and SHALL NOT mark the complete poll incomplete merely because a notification arrived.

#### Scenario: Routine notification after a complete poll
- **GIVEN** a healthy connection with fresh complete status
- **WHEN** a routine actuator-off notification arrives
- **THEN** Manual controls remain enabled and the source is labeled “Polled + notifications” rather than “Stale or incomplete”

#### Scenario: Notification before any complete poll
- **GIVEN** no complete poll has arrived
- **WHEN** notification-only state is rendered
- **THEN** Start remains disabled and the source requests a complete poll

### Requirement: Latest-state actuator safeguards
The system SHALL use the newest notification or complete state for actuator-active, fault, and service-mode Start exclusion, Stop visibility, background Stop, Manual fault checks, and actuator displays.

#### Scenario: Heater-active notification
- **GIVEN** the last complete poll reported off and a newer notification reports heater requested
- **WHEN** Run or Calibrate renders
- **THEN** Start is blocked and Stop is visible immediately while Manual off remains available with healthy complete-poll evidence

#### Scenario: Service-mode notification
- **GIVEN** a newer notification reports service mode
- **WHEN** preset, calibration, or Manual on is requested
- **THEN** the command is rejected before any actuator write while explicit off remains available

#### Scenario: Complete off poll
- **GIVEN** a newer complete poll confirms both actuators off
- **WHEN** it supersedes older notification state
- **THEN** Start readiness may resume and Stop may hide according to the other existing guards

### Requirement: Freshness and uncertain-state preservation
The system SHALL continue to require healthy, untainted, fresh complete-poll evidence and SHALL disable Starts when that evidence becomes stale or uncertain.

#### Scenario: Real stale interval
- **GIVEN** no fresh transport or complete status within the existing stale interval
- **WHEN** the stale check runs
- **THEN** the connection becomes uncertain and Start controls disable regardless of earlier complete status

### Requirement: Stable source rendering
The system SHALL distinguish complete, mixed polled-plus-notification, notification-only, and unhealthy sources and SHALL avoid full-page renders for repeated equivalent notifications.

#### Scenario: Repeated equivalent notifications
- **GIVEN** repeated notifications report the same actuator and fault state
- **WHEN** live regions update
- **THEN** controls do not alternate disabled state and the page is not unnecessarily rebuilt
