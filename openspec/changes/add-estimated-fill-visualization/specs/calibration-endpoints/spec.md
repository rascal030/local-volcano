# Spec Delta

## Purpose

Defines local target-endpoint calibration metadata and accuracy-safe wording without assuming universal balloon capacities or flow rates.

## ADDED Requirements

### Requirement: Explicit endpoint metadata
The system SHALL enable liter estimates only from explicit user input with positive nominal capacity and a target percentage greater than 0 and at most 100.

#### Scenario: Valid endpoint metadata
- **GIVEN** a user-entered 4000 mL nominal capacity and 50% target
- **WHEN** the endpoint calibration is saved
- **THEN** the local profile retains both values and supports estimated liters

#### Scenario: Invalid endpoint metadata
- **GIVEN** a nonpositive capacity or a target outside the allowed range
- **WHEN** the user attempts to enable estimated liters
- **THEN** the input is rejected and no estimate is enabled

### Requirement: No universal fill assumptions
The system SHALL NOT prefill a universal balloon capacity or calculate balloon filling from published tube-airflow figures.

#### Scenario: New calibration form
- **GIVEN** a user creating a calibration profile
- **WHEN** the form opens
- **THEN** nominal capacity and target percentage require explicit input and no 5 L or 30 L/min filling assumption is presented

### Requirement: Legacy profile compatibility
The system SHALL keep profiles without target metadata valid for timing and target-relative progress and SHALL allow metadata confirmation without actuator commands.

#### Scenario: Legacy profile reload
- **GIVEN** a stored profile without target metadata
- **WHEN** the application loads
- **THEN** the profile remains selectable for timing and target progress while liter estimates stay hidden

#### Scenario: Confirm metadata locally
- **GIVEN** a legacy profile and user-confirmed capacity and target values
- **WHEN** the user saves the metadata locally
- **THEN** estimates become available and no heater or pump command is sent

### Requirement: Endpoint wording and warning
The system SHALL use target or endpoint terminology and warn users not to fill the balloon completely because of overpressure.

#### Scenario: Manual endpoint capture
- **GIVEN** guided calibration is actively filling
- **WHEN** the endpoint controls are rendered
- **THEN** the action reads “Target reached” and the overpressure warning is visible without “Balloon full” wording

### Requirement: Unknown endpoint during measurement
The system SHALL NOT show target percentage or estimated liters during initial endpoint measurement because the total endpoint duration is not yet known.

#### Scenario: First calibration fill
- **GIVEN** a new calibration before its endpoint has been captured
- **WHEN** active-fill elapsed time updates
- **THEN** only elapsed time and pump state are shown without fractional target progress or liters

### Requirement: Local metadata privacy
The system SHALL keep target metadata in local browser storage and SHALL NOT add it to the public preset catalog or transmit it through the app.

#### Scenario: Profile metadata saved
- **GIVEN** a user saves target metadata
- **WHEN** the save completes
- **THEN** only local browser storage changes and the public preset catalog remains unchanged
