# Spec Delta

## Purpose

Provides enough sanitized local evidence to localize iPhone BLE failures without exposing private device or calibration data.

## ADDED Requirements

### Requirement: Structured local failure events
The system SHALL record sanitized connection and GATT events locally with timestamp, connection generation, operation stage, queue wait, execution duration, and error classification.

#### Scenario: Numeric browser error during confirmation
- **GIVEN** a browser returns a numeric or otherwise opaque error during confirmation
- **WHEN** the failure is recorded
- **THEN** the event preserves the error name, message or code, connection generation, and confirmation stage without raw characteristic payloads

### Requirement: Diagnostic coverage
The system SHALL capture connect, discovery, subscription, read, write, confirmation, timeout, disconnect, visibility, and recovery transitions needed to localize a failure.

#### Scenario: Repeated timeout report
- **GIVEN** a user reports repeated timeouts
- **WHEN** the recorded event sequence is reviewed
- **THEN** queue waiting, execution, confirmation, disconnect, and foreground or background transitions can be distinguished chronologically

### Requirement: Diagnostic privacy
The system SHALL exclude serial numbers, calibration profiles, raw identity values, and device-status payloads from diagnostic exports and SHALL NOT transmit logs automatically.

#### Scenario: Diagnostic report inspected
- **GIVEN** a diagnostic report is prepared for manual sharing
- **WHEN** its fields and network behavior are inspected
- **THEN** private values are absent and no upload occurs without an explicit user action outside the app

### Requirement: User-controlled copy and clearing
The system SHALL copy a sanitized report directly to the clipboard from an explicit button gesture, provide a manual fallback only when clipboard copying fails, and require confirmation before clearing local diagnostics.

#### Scenario: Successful report copy
- **GIVEN** diagnostic events are stored locally
- **WHEN** the user taps Copy report and clipboard writing succeeds
- **THEN** the sanitized report is written to the clipboard, no report textarea is revealed, and no upload occurs

#### Scenario: Clipboard denial and clearing
- **GIVEN** clipboard writing is unavailable or denied
- **WHEN** the user taps Copy report and then confirms Clear diagnostics
- **THEN** a manual-copy fallback is shown after the failure and both the fallback and local diagnostic events are removed after confirmed clearing
