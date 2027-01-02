# Spec Delta

## Purpose

Reconnects only a previously granted saved Volcano when supported, restores local defaults, and preserves manual control and privacy.

## ADDED Requirements

### Requirement: First connection remains manual
The system SHALL NOT call `requestDevice()` or attempt automatic reconnection when no saved device metadata exists.

#### Scenario: First landing
- **GIVEN** no saved Volcano metadata exists
- **WHEN** the app initializes
- **THEN** no device scan or connection occurs and the manual Connect action remains available

### Requirement: Granted-device automatic reconnect
The system SHALL use `getDevices()` only when available and reconnect only an exact saved device ID match without calling `requestDevice()`.

#### Scenario: Supported landing with saved device
- **GIVEN** a saved device ID and a browser whose `getDevices()` returns that granted device
- **WHEN** the visible app landing initializes
- **THEN** the existing connection flow uses the supplied device without a device chooser or automatic retry

#### Scenario: Unsupported or unavailable automatic reconnect
- **GIVEN** `getDevices()` is unavailable, denied, hidden, or returns no matching device
- **WHEN** landing initialization finishes
- **THEN** manual Connect remains available, no `requestDevice()` call occurs automatically, and a fallback status is shown

### Requirement: Actuator-free landing
The system SHALL NOT send target-temperature, heater, or pump commands during automatic landing reconnection.

#### Scenario: Automatic connection completes
- **GIVEN** an automatic reconnect completes discovery and initial status reading
- **WHEN** the connected view renders
- **THEN** no actuator write has occurred and calibration, presets, and manual controls still require explicit user action

### Requirement: Last-default restoration
The system SHALL restore the last valid preset and persisted active calibration profile before attempting reconnection and SHALL save the selected preset after a confirmed connection.

#### Scenario: Reload with saved defaults
- **GIVEN** local settings name an existing preset and calibration storage names an active profile
- **WHEN** the app initializes
- **THEN** both selections are restored before any automatic connection attempt

#### Scenario: Removed preset
- **GIVEN** the saved preset no longer exists in the public catalog
- **WHEN** the app initializes
- **THEN** the first valid catalog preset is selected without blocking manual use

### Requirement: Local metadata and redaction
The system SHALL store device ID, name, model, serial number, firmware, BLE firmware, and last-connected time only in IndexedDB and SHALL redact saved private values from diagnostics.

#### Scenario: Metadata saved and report exported
- **GIVEN** a successful connection saved identity metadata
- **WHEN** the device disconnects and a diagnostic report is created
- **THEN** saved private values remain redacted and no metadata is uploaded

### Requirement: Confirmed Forget
The system SHALL provide a confirmed Forget action that clears only saved device metadata and disables subsequent automatic attempts.

#### Scenario: Forget saved Volcano
- **GIVEN** saved device metadata exists
- **WHEN** the user confirms Forget
- **THEN** device metadata is cleared while calibration, presets, compensation, and diagnostics remain unchanged

### Requirement: Metadata failure preserves manual use
The system SHALL keep a confirmed manual connection usable when metadata or preset persistence fails and SHALL show a local warning.

#### Scenario: Metadata write fails
- **GIVEN** the device connected and initial status succeeded but metadata storage fails
- **WHEN** the connection flow finishes
- **THEN** the device remains manually usable, no automatic retry occurs, and the persistence warning is visible
