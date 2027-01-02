# Spec Delta

## Purpose

Defines a private, local-first preset library that can be bootstrapped explicitly from the unchanged public Git catalog.

## ADDED Requirements

### Requirement: Local preset persistence and editing
The system SHALL store up to five local presets in IndexedDB and SHALL support create, rename, step editing, and deletion with stable IDs and the existing name, step-count, temperature, ID, and exact-100.00%-share validation.

#### Scenario: Create and reload
- **GIVEN** no local preset library exists
- **WHEN** the user creates a valid local preset and reloads the app
- **THEN** the same ID, name, temperatures, and shares are restored from IndexedDB without a Git write or upload

#### Scenario: Rename preserves identity
- **GIVEN** an existing local preset
- **WHEN** the user renames it or changes its steps
- **THEN** its ID remains stable and the validated candidate is persisted before success is shown

#### Scenario: Invalid preset rejected
- **GIVEN** more than five presets, zero or more than twelve steps, an invalid name/ID/temperature/share, or shares not totaling exactly 100.00%
- **WHEN** the candidate is loaded or saved
- **THEN** it is rejected and the previous valid local catalog remains unchanged

#### Scenario: Delete last preset
- **GIVEN** a local library containing one preset
- **WHEN** the user confirms deletion
- **THEN** the existing local library remains valid but empty and the selected preset becomes null

### Requirement: Explicit bootstrap import and local authority
The system SHALL use the public Git catalog only when no local library exists and SHALL provide one-tap copy of that catalog into local storage; after a local library exists, it SHALL remain authoritative even when empty or Git is unavailable.

#### Scenario: First landing
- **GIVEN** no local library and an available valid Git catalog
- **WHEN** the app initializes
- **THEN** the Git catalog is usable as a read-only bootstrap and no local copy is made without user action

#### Scenario: One-tap import
- **GIVEN** a valid Git bootstrap catalog and no local library
- **WHEN** the user chooses Copy Git to local
- **THEN** the validated catalog is persisted locally, becomes active, and remains available after reload

#### Scenario: Git unavailable with local library
- **GIVEN** a valid existing local library and a failed Git request
- **WHEN** the app initializes or reloads
- **THEN** the local catalog and schedule previews remain usable and the Git failure does not prevent startup

### Requirement: Truthful source failures and selection
The system SHALL surface local-load and write failures, SHALL NOT overwrite an unreadable local library through import/create, and SHALL reconcile the selected preset after initialization, import, or deletion.

#### Scenario: Local load failure
- **GIVEN** IndexedDB cannot read the local preset library
- **WHEN** the app initializes
- **THEN** the error is visible, local creation/import is disabled, and any usable Git catalog remains read-only

#### Scenario: Failed persistence
- **GIVEN** an IndexedDB write fails
- **WHEN** the user imports, creates, edits, or deletes a preset
- **THEN** no success is reported and neither stored nor in-memory state is presented as changed

#### Scenario: Selected preset deleted
- **GIVEN** the selected local preset is deleted
- **WHEN** deletion completes
- **THEN** the first remaining local preset is selected, or null when none remains, and the fallback is saved in local settings

### Requirement: Editing lock, privacy, and unchanged timing
Local preset editing SHALL be locked during active, stopping, unknown, or reviewed workflows and Manual commands, SHALL send no BLE commands, and SHALL preserve calibration/share timing plus deflation compensation without per-step duration overrides.

#### Scenario: Editor during active workflow
- **GIVEN** a preset/calibration workflow is active, stopping, unknown, or under review, or a Manual command/review is pending
- **WHEN** the Presets view renders or an edit is submitted
- **THEN** local editing is disabled/rejected and no target, heater, or pump command is sent

#### Scenario: Private local edit
- **GIVEN** the user saves a local preset
- **WHEN** persistence completes
- **THEN** only IndexedDB and local previews change, with no public-file change, diagnostic content, analytics, upload, or actuator command
