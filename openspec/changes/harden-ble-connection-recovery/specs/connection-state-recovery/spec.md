# Spec Delta

## Purpose

Keeps connection health, session context, and recovery controls truthful during BLE timeouts, disconnects, and reconnects.

## ADDED Requirements

### Requirement: Explicit connection health
The system SHALL distinguish connecting, healthy connected, uncertain or degraded, and disconnected states using GATT events, command outcomes, and status freshness.

#### Scenario: Timeout while GATT reports connected
- **GIVEN** the browser still reports a GATT connection
- **WHEN** a required command times out
- **THEN** the interface shows an uncertain or degraded connection rather than a healthy-connected indicator

### Requirement: Last-confirmed session context
The system SHALL preserve the last confirmed run or calibration state and its timestamp on unexpected disconnect and label it stale rather than resetting it to idle or presenting it as live.

#### Scenario: Disconnect during active filling
- **GIVEN** a preset is actively filling when an unexpected disconnect occurs
- **WHEN** the disconnect is rendered
- **THEN** the last confirmed step and progress remain visible with their timestamp, current device state is marked unknown, and physical verification is requested

### Requirement: Explicit generation-scoped recovery
The system SHALL require explicit reconnect and a fresh complete status before new calibration or preset execution and SHALL ignore callbacks from older connection generations.

#### Scenario: Old notification after reconnect
- **GIVEN** a user explicitly reconnects after a disconnect
- **WHEN** a notification from the older connection arrives
- **THEN** it is ignored and cannot alter the new connection or session state

#### Scenario: No automatic resumption
- **GIVEN** an interrupted sequence and a successful explicit reconnect
- **WHEN** a fresh status arrives
- **THEN** the sequence remains stopped or unknown until the user explicitly starts a new action

### Requirement: Available Stop and guided recovery
The system SHALL expose Stop or guided recovery whenever fresh or last-confirmed state reports active actuators or the device state is unknown.

#### Scenario: Active actuator after reconnect
- **GIVEN** a fresh status after reconnect reports the heater or pump requested
- **WHEN** the connection view is rendered
- **THEN** an explicit Stop or guided recovery action is available

#### Scenario: Unknown state after disconnect
- **GIVEN** an unexpected disconnect leaves actuator state unconfirmed
- **WHEN** the disconnect view is rendered
- **THEN** physical-verification and guided-recovery instructions remain available instead of only an idle Run view

### Requirement: Background abort preservation
The system SHALL preserve background abort behavior and require explicit restart without catching up elapsed time.

#### Scenario: Return after backgrounding
- **GIVEN** an active sequence was aborted or left unknown when the app was hidden
- **WHEN** the app returns to the foreground
- **THEN** no elapsed-time catch-up or automatic restart occurs and the recorded outcome remains visible
