# Spec Delta

## Purpose

Defines explicit, local, per-step pump-time compensation for passive balloon deflation without claiming measured volume or changing public presets.

## ADDED Requirements

### Requirement: Local compensation setting
The system SHALL provide one app-wide deflation-compensation setting stored in IndexedDB, defaulting to 500 ms per step and accepting integer values from 0 through 10,000 ms.

#### Scenario: First application load
- **GIVEN** no local settings record exists
- **WHEN** the application loads
- **THEN** deflation compensation is 500 ms per step and remains local to the browser

#### Scenario: Setting reload
- **GIVEN** the user previously saved 750 ms per step
- **WHEN** the application reloads
- **THEN** the restored setting is 750 ms and is not fetched from GitHub or another remote service

#### Scenario: Invalid setting
- **GIVEN** a negative, fractional-millisecond, over-10,000 ms, or otherwise invalid value
- **WHEN** the setting is loaded or saved
- **THEN** the value is rejected rather than silently replaced with unexpected actuator timing

### Requirement: Calibrated base plus fixed top-up
The system SHALL preserve calibrated share durations and cumulative rounding, then add the configured compensation to every step and include all top-ups in execution boundaries and total active pump time.

#### Scenario: Current Program 1 with default top-up
- **GIVEN** a 33,000 ms calibration, five 20% steps, and 500 ms compensation
- **WHEN** the schedule is calculated
- **THEN** each step has a 6,600 ms base and 7,100 ms executed duration, total compensation is 2,500 ms, and total active pump time is 35,500 ms

#### Scenario: Compensation disabled
- **GIVEN** a valid preset and calibration with compensation set to 0 ms
- **WHEN** the schedule is calculated
- **THEN** step durations and total active pump time exactly match the previous calibrated schedule

### Requirement: Truthful timing preview and warning
The system SHALL show base duration, per-step top-up, executed step duration, and total added time before Start and SHALL warn that excessive compensation can overfill the balloon.

#### Scenario: Start review with top-up
- **GIVEN** a schedule with nonzero deflation compensation
- **WHEN** the user opens Start review
- **THEN** the reviewed rows and total include the top-up, the added total is visible, and an overfill warning is shown

### Requirement: Reviewed-value execution
The system SHALL execute the preset, calibration endpoint, and compensation value captured at Start review rather than mutable values selected afterward.

#### Scenario: Confirmation after preview
- **GIVEN** the user reviewed a preset with 500 ms compensation
- **WHEN** the user confirms Start
- **THEN** the runner receives that same preset, endpoint time, and 500 ms value and calculates the reviewed schedule

### Requirement: Timing-setting lock
The system SHALL prevent compensation edits while a run or calibration is active, stopping, or unknown and while Start review is open.

#### Scenario: Active filling
- **GIVEN** a preset is actively filling
- **WHEN** the Run view renders
- **THEN** the compensation input and Save action are disabled and no setting change sends an actuator command

### Requirement: Local privacy and unchanged public presets
The system SHALL NOT add compensation settings to public preset files, diagnostics, analytics, or automatic uploads and SHALL NOT change BLE protocol behavior.

#### Scenario: Local setting saved
- **GIVEN** the user saves a new compensation value
- **WHEN** the save completes
- **THEN** only local browser storage and the local preview change, with no network upload, diagnostic event, or BLE command
