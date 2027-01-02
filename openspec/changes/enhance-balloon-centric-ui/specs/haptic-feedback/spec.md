# Spec Delta

## Purpose

Provides tactile confirmation of key app events through the Vibration API, with a user-controlled local toggle.

## ADDED Requirements

### Requirement: Haptic patterns for key events
The system SHALL play distinct vibration patterns for tap, confirm, stop, error, complete, connect, disconnect, and step-complete events when haptic feedback is enabled and the Vibration API is available.

#### Scenario: Stop button pressed
- **GIVEN** haptic feedback is enabled and the device supports vibration
- **WHEN** the user presses any Stop button
- **THEN** the stop pattern (4 pulses) plays

#### Scenario: Run completes
- **GIVEN** haptic feedback is enabled
- **WHEN** a preset run transitions to complete state
- **THEN** the complete pattern (ascending pulses) plays

#### Scenario: Error occurs
- **GIVEN** haptic feedback is enabled
- **WHEN** any error is handled by `handleError`
- **THEN** the error pattern (three long pulses) plays

#### Scenario: Step transition
- **GIVEN** haptic feedback is enabled and a run is active
- **WHEN** the runner advances to the next step
- **THEN** the stepComplete pattern (short double pulse) plays

### Requirement: Haptic settings toggle
The system SHALL provide a toggle in Device → Settings to enable or disable haptic feedback, persisted in IndexedDB, defaulting to enabled.

#### Scenario: Toggle persisted
- **GIVEN** the user disables haptic feedback
- **WHEN** the app reloads
- **THEN** haptic feedback remains disabled and no vibration plays

#### Scenario: Unsupported device
- **GIVEN** the Vibration API is not available
- **WHEN** the Device view renders
- **THEN** the toggle is disabled with explanatory text "Not supported on this device"

### Requirement: Graceful degradation
The system SHALL NOT raise errors when the Vibration API is unavailable or when a vibration call fails.

#### Scenario: Vibration call throws
- **GIVEN** the Vibration API exists but throws on call
- **WHEN** a haptic pattern is triggered
- **THEN** the error is silently caught and app behavior continues normally
