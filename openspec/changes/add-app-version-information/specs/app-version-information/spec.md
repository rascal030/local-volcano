# Spec Delta

## Purpose

Identifies the semantic website version visibly and in diagnostic reports without inventing build or device metadata.

## ADDED Requirements

### Requirement: Package-consistent app version
The system SHALL expose one runtime semantic app version exactly matching `package.json`.

#### Scenario: Version consistency check
- **GIVEN** the runtime version constant and package manifest
- **WHEN** the version test runs
- **THEN** both values match exactly and the constant uses semantic-version format

### Requirement: Visible website version
The system SHALL display the app version in the website footer and Device view.

#### Scenario: Website inspection
- **GIVEN** the app has rendered
- **WHEN** a user views the footer or Device view
- **THEN** the same semantic app version is visible in both locations and the footer remains usable on narrow screens

### Requirement: Diagnostic app version
The system SHALL include the same `appVersion` in synchronously created and exported diagnostic reports.

#### Scenario: Copied failure report
- **GIVEN** a user copies a diagnostic report
- **WHEN** the report JSON is created
- **THEN** its `appVersion` equals the visible website version and no additional private metadata is introduced

### Requirement: Firmware version distinction
The system SHALL keep app version separate from the existing Volcano firmware and BLE firmware identity fields.

#### Scenario: Device view inspection
- **GIVEN** device identity is available
- **WHEN** the Device view renders
- **THEN** app, Volcano firmware, and BLE firmware versions remain separately labelled
