# Spec Delta

## Purpose

Prevents control initialization from applying one timeout to an entire batch of slow characteristic discoveries and avoids repeating successful connection-scoped discovery.

## ADDED Requirements

### Requirement: Granular initialization timeout
The system SHALL apply the configured BLE timeout to each missing characteristic discovery independently rather than to the complete initialization batch.

#### Scenario: Slow individual discoveries
- **GIVEN** eight discoveries that each complete within the configured timeout but whose total duration exceeds it
- **WHEN** control initializes without a supplied characteristic map
- **THEN** every missing characteristic is discovered in its own queue entry and initialization can complete without an aggregate-batch timeout

### Requirement: Connection-scoped discovery reuse
The system SHALL discover all required control and status characteristics during client setup and SHALL supply them to control without repeating successful discoveries.

#### Scenario: Initial status read after client connection
- **GIVEN** a client has completed connection setup
- **WHEN** control performs its initial status read
- **THEN** the already discovered characteristics are reused and no duplicate characteristic discovery occurs

#### Scenario: Incomplete supplied map
- **GIVEN** a control received only some required characteristics
- **WHEN** initialization runs
- **THEN** only the missing characteristics are discovered and all required keys are returned

### Requirement: Discovery before notifications and generation cleanup
The system SHALL complete required characteristic discovery before starting notifications and SHALL NOT reuse characteristics after their connection generation is cleaned up.

#### Scenario: Client setup ordering
- **GIVEN** a new connection attempt
- **WHEN** required characteristics and notifications are initialized
- **THEN** all required discovery completes before the first notification subscription

#### Scenario: Disconnect cleanup
- **GIVEN** a connection with a discovered characteristic map
- **WHEN** the connection is disconnected or invalidated
- **THEN** the map is cleared and a later generation must discover its own characteristics

### Requirement: Existing recovery and actuator behavior
The system SHALL preserve the configured per-operation timeout, serialized high-level actuator operations, late-result suppression, explicit reconnect requirement, and Stop recovery behavior.

#### Scenario: Discovery failure
- **GIVEN** an individual characteristic discovery fails or times out
- **WHEN** the error reaches the queue
- **THEN** routine work remains blocked, late results remain suppressed, and no automatic retry or reconnection occurs

### Requirement: Actionable sanitized diagnostics
The system SHALL record missing fallback discoveries under characteristic-specific initialization stages and SHALL NOT add raw characteristic values or private identity data to diagnostics.

#### Scenario: Fallback discovery event
- **GIVEN** control must discover a missing characteristic
- **WHEN** the queue records the operation
- **THEN** the diagnostic stage identifies that characteristic and contains no raw value or serial number
