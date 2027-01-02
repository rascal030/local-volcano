# Spec Delta

## Purpose

Keeps healthy foreground connections fresh using read-only serialized status polls and accurate connection guidance.

## ADDED Requirements

### Requirement: Foreground idle status keepalive
The system SHALL read complete status every two seconds while a healthy connection is visible and idle and SHALL prevent overlapping idle reads.

#### Scenario: Idle beyond the former stale interval
- **GIVEN** a healthy idle connection and successful status reads
- **WHEN** more than 10 seconds elapse with foreground keepalive active
- **THEN** complete fresh status renews transport health and Review & start remains available

#### Scenario: Keepalive stops
- **GIVEN** no fresh transport activity and no further successful reads
- **WHEN** the existing stale interval elapses
- **THEN** the connection becomes uncertain and start controls disable

### Requirement: Serialized read-only polling
The system SHALL use the existing generation-scoped status queue, ignore late old-generation results, and SHALL NOT poll while hidden, during active/stopping/unknown workflows or Manual commands, or after uncertainty.

#### Scenario: Active preset
- **GIVEN** a preset owns the connection
- **WHEN** the idle interval fires
- **THEN** no additional idle read or actuator write occurs

#### Scenario: Hidden page
- **GIVEN** a healthy idle connection
- **WHEN** the page is hidden and the idle interval fires
- **THEN** no background status read occurs

### Requirement: Fresh complete publication
The system SHALL publish only complete current-generation poll results and SHALL NOT send target, heater, or pump commands as part of keepalive or foreground refresh.

#### Scenario: Successful foreground return
- **GIVEN** a connected idle app returns to the foreground
- **WHEN** its recovery status read completes
- **THEN** simple staleness may clear, no actuator command is sent, and no sequence resumes

### Requirement: State-accurate calibration guidance
The system SHALL distinguish disconnected, connected without fresh healthy status, and ready states in Calibrate guidance.

#### Scenario: Connected but stale
- **GIVEN** GATT remains connected but status is stale
- **WHEN** Calibrate renders
- **THEN** guidance requests refresh or reconnect instead of claiming the user must initially connect
