# Spec Delta

## Purpose

Makes the Bluetooth connection wait feel intentional and delightful through rotating status messages and animated visual indicators, reducing perceived wait time on slow connections (notably Bluefy on iPhone).

## ADDED Requirements

### Requirement: Rotating connection messages
The system SHALL display a sequence of lighthearted, domain-relevant status messages during Bluetooth connection, rotating every 2.2 seconds.

#### Scenario: Connection in progress
- **GIVEN** a connection attempt is active
- **WHEN** 2.2 seconds elapse
- **THEN** the message banner updates to the next message in the rotation

#### Scenario: Connection succeeds
- **GIVEN** a connection attempt is in progress with rotating messages
- **WHEN** the connection succeeds
- **THEN** message rotation stops and the success message is displayed

#### Scenario: Connection fails
- **GIVEN** a connection attempt is in progress with rotating messages
- **WHEN** the connection fails
- **THEN** message rotation stops and the error message is displayed

### Requirement: Animated connecting indicator
The system SHALL display a pulsing status dot and spinning ring in the connection pill during active connection attempts.

#### Scenario: Connecting state
- **GIVEN** a connection attempt is active
- **WHEN** the header renders
- **THEN** the connection pill shows a pulsing accent-colored dot and a spinning ring animation

#### Scenario: Reduced motion
- **GIVEN** reduced motion is enabled
- **WHEN** a connection attempt is active
- **THEN** the spinning ring is replaced by a static ring and the dot does not pulse

### Requirement: Message content guideline
Connection messages SHALL be lighthearted but domain-relevant, referencing Bluetooth, BLE, the Volcano device, or the connection process. Messages SHALL NOT reference unrelated topics or contain potentially offensive content.

#### Scenario: Message rotation content
- **GIVEN** the connection message rotation is active
- **WHEN** any message is displayed
- **THEN** the message references BLE, Bluetooth, Volcano, pumping, heating, or connection concepts
