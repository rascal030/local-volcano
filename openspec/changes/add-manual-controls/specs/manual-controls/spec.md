# Spec Delta

## Purpose

Provides direct manual actuator control without bypassing confirmation, freshness, mutual exclusion, Stop, or recovery safeguards.

## ADDED Requirements

### Requirement: Reviewed on and target commands
The system SHALL require explicit review before target-temperature, heater-on, or pump-on commands and SHALL NOT write before confirmation.

#### Scenario: Heater-on review
- **GIVEN** a healthy connected Manual view
- **WHEN** the user requests heater-on but has not confirmed
- **THEN** the review shows the command and no heater write occurs

#### Scenario: Confirmed target
- **GIVEN** a reviewed target of 190 °C
- **WHEN** the user confirms
- **THEN** the existing confirmed target method receives 190 °C and only its complete confirmed status updates the UI

### Requirement: Explicit immediate off commands
The system SHALL execute heater-off and pump-off directly from an explicit off action without requiring an on-style review.

#### Scenario: Pump off
- **GIVEN** a healthy Manual view with the pump active
- **WHEN** the user presses pump-off
- **THEN** the existing confirmed pump-off method runs immediately and no success is shown unless confirmation completes

### Requirement: Fresh status and mutual exclusion
The system SHALL require healthy complete fresh status and SHALL block manual commands during active, stopping, unknown, or reviewed preset/calibration workflows and SHALL block preset/calibration start while manual actuators are active. On/target commands SHALL reject faults and service mode; explicit off commands SHALL remain available for a healthy connection reporting a device fault.

#### Scenario: Active preset
- **GIVEN** a preset is filling
- **WHEN** the Manual view renders
- **THEN** manual command controls are disabled

#### Scenario: Manual actuator active
- **GIVEN** a manually enabled heater or pump
- **WHEN** preset or calibration start is requested
- **THEN** the request is rejected until Stop confirms both actuators are off

### Requirement: Confirmation revalidation and cleanup
The system SHALL revalidate availability at confirmation and clear pending manual review on cancel, Escape, disconnect, or backgrounding.

#### Scenario: Connection lost during review
- **GIVEN** a manual command is reviewed but the connection becomes unhealthy before confirmation
- **WHEN** confirmation is attempted
- **THEN** no actuator command is sent and the existing uncertain/recovery UI is shown

### Requirement: Persistent and background Stop
The system SHALL keep Stop available and attempt pump-then-heater-off when a hidden page reports manual actuator activity, without automatic restart.

#### Scenario: Background with manual heater active
- **GIVEN** no preset/calibration owns the session and the heater is manually active
- **WHEN** the page becomes hidden
- **THEN** the existing Stop path is attempted, no restart occurs on return, and physical verification remains required

### Requirement: Actuator-free automatic reconnect
The system SHALL NOT invoke Manual commands during automatic landing reconnection.

#### Scenario: Automatic reconnect with Manual tab present
- **GIVEN** a saved granted device reconnects on landing
- **WHEN** connection and initial status complete
- **THEN** no target, heater, or pump write occurs and Manual commands still require explicit actions
