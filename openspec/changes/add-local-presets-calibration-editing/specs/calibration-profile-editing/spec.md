# Spec Delta

## Purpose

Defines direct local editing of calibration metadata and estimated full-fill time while retaining guided BLE recalibration.

## ADDED Requirements

### Requirement: Direct calibration field editing
The system SHALL allow editing an existing calibration profile’s name, nominal capacity, reference temperature, and full-fill milliseconds in IndexedDB while preserving its ID and creation timestamp and setting a valid update timestamp.

#### Scenario: Edit known values
- **GIVEN** an existing calibration profile
- **WHEN** the user saves valid changed details directly
- **THEN** all edited fields persist after reload, ID and createdAt remain unchanged, updatedAt changes, and the profile remains active

#### Scenario: Invalid direct edit
- **GIVEN** an empty/over-80-character name, nonpositive capacity, reference temperature outside 40–230 °C, or nonpositive/noninteger full-fill milliseconds
- **WHEN** the candidate is saved
- **THEN** it is rejected and the previous valid profile remains unchanged

#### Scenario: Failed calibration write
- **GIVEN** IndexedDB rejects the updated profile
- **WHEN** the user attempts a direct edit, creation, recalibration save, or active-profile selection
- **THEN** no success is reported and in-memory state is not presented as changed

### Requirement: Guided recalibration remains separate
Direct detail editing SHALL NOT start heating, pumping, or a calibration session, and the existing guided Recalibrate workflow SHALL remain available with its confirmed manual endpoint and safety behavior.

#### Scenario: Direct edit while disconnected
- **GIVEN** the Volcano is disconnected
- **WHEN** the user edits and saves calibration details
- **THEN** only local storage and schedule previews change and no BLE connection or actuator command is attempted

#### Scenario: Guided recalibration chosen
- **GIVEN** an existing profile and a ready safe connection
- **WHEN** the user chooses Recalibrate rather than Edit details
- **THEN** the existing guided calibration workflow starts only through its established guards and confirmation steps

### Requirement: Preview refresh and workflow locking
Saving valid calibration details SHALL refresh schedule previews using the new full-fill time, and all calibration editors SHALL be locked during active, stopping, unknown, or reviewed workflows, Manual commands, and pending calibration saves.

#### Scenario: Full-fill preview update
- **GIVEN** a selected preset and active calibration profile
- **WHEN** the user directly changes full-fill time
- **THEN** calibrated base durations, per-step compensation, and total active time are recalculated with the existing timing formula

#### Scenario: Editor during uncertain workflow
- **GIVEN** a preset/calibration workflow is active, stopping, or unknown, Start/Manual review is open, a Manual command is running, or a measured calibration awaits saving
- **WHEN** the Calibrate view renders or an edit is submitted
- **THEN** direct editing and guided starts are disabled/rejected and no actuator command is sent by the editor

### Requirement: Calibration privacy
Calibration names, capacities, temperatures, endpoints, and edits SHALL remain local and SHALL NOT be added to public presets, diagnostics, analytics, Git, or automatic uploads.

#### Scenario: Local calibration save
- **GIVEN** a user saves direct calibration details
- **WHEN** the save completes
- **THEN** only the existing local calibration record and local UI change, with no network upload, public-file modification, diagnostic event, or BLE command
