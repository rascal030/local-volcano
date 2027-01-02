# Spec Delta

## Purpose

Reduces the visual prominence of the deflation compensation setting from a standalone card to a compact collapsible row, keeping the core run workflow focused on balloon filling. All behavioral requirements (persistence, validation, locking, truthful preview) are unchanged.

## ADDED Requirements

### Requirement: Compact settings presentation
The system SHALL present the deflation compensation setting as a collapsible details row showing the current value and total top-up in the summary line, rather than as a prominent standalone card.

#### Scenario: Default view
- **GIVEN** the Run view is idle with a selected preset
- **WHEN** the setup card renders
- **THEN** the compensation setting appears as a single-line collapsible row showing "Top-up: 0.5 s/step · +2.5 s total" with an Adjust badge

#### Scenario: Expanded editing
- **GIVEN** the compensation details row is collapsed
- **WHEN** the user taps the summary line
- **THEN** the form expands to show the input field and save button

#### Scenario: Locked during active workflow
- **GIVEN** a run or calibration is active
- **WHEN** the compensation row renders
- **THEN** the summary shows a "Locked" badge and the form inputs are disabled
