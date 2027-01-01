# Spec Delta

## Purpose

Prevents overlapping GATT work, late timed-out commands, and partial status snapshots from corrupting device control or UI state.

## ADDED Requirements

### Requirement: Serialized GATT operations
The system SHALL serialize application-issued discovery, reads, writes, and notification setup within each device connection.

#### Scenario: Complete status read
- **GIVEN** a status snapshot requires four characteristics
- **WHEN** the snapshot is requested
- **THEN** at most one application-issued GATT operation is in flight and the snapshot is published only after all required reads finish

#### Scenario: Connection initialization
- **GIVEN** a new device connection
- **WHEN** services, characteristics, and notifications are initialized
- **THEN** those operations run one at a time and any failure identifies its stage

### Requirement: Queued timeout cancellation
The system SHALL cancel queued work that times out before starting and SHALL NOT execute it when earlier work settles.

#### Scenario: Queued heater command times out
- **GIVEN** a blocked first write and a queued heater command
- **WHEN** the heater command times out before the first write is released
- **THEN** the caller receives a timeout and the heater command never writes after the first write is released

### Requirement: In-flight timeout invalidation
The system SHALL mark the connection generation uncertain after an in-flight timeout, ignore late results for current UI, and block routine commands until explicit recovery.

#### Scenario: Late write completion
- **GIVEN** an actuator write is in flight when its deadline expires
- **WHEN** that write later resolves
- **THEN** the late result is recorded as stale, the uncertain state remains visible, and no routine command starts automatically

#### Scenario: Explicit safe-stop recovery
- **GIVEN** a connection generation is uncertain after a timeout
- **WHEN** the user explicitly requests Stop or guided recovery
- **THEN** only the serialized safe-stop or recovery path may run and its pending or unconfirmed state remains visible

### Requirement: Atomic status snapshots
The system SHALL publish a polled status snapshot only after every required value succeeds and SHALL mark the whole snapshot stale or unknown if any required read fails.

#### Scenario: Partial status failure
- **GIVEN** three status values can be read but one required value fails
- **WHEN** the read sequence finishes
- **THEN** no partial result is presented as a fresh complete status and the affected UI state becomes stale or unknown

### Requirement: No automatic actuator retry
The system SHALL NOT automatically retry a timed-out actuator write or resume a sequence after transport recovery.

#### Scenario: Unconfirmed heater write
- **GIVEN** a heater write times out with an unknown device outcome
- **WHEN** the error is handled
- **THEN** no duplicate heater write or sequence continuation occurs without explicit user recovery
