# Spec Delta

## Purpose

Makes balloon filling the primary visual focus of the Run view, replacing a generic progress bar with a target-relative balloon visualization and segmented step timeline.

## ADDED Requirements

### Requirement: Balloon fill hero
The system SHALL present fill progress as a balloon SVG that fills proportionally to elapsed active-fill time relative to the calibrated target, and SHALL display the percentage of target inside the balloon.

#### Scenario: Idle run view
- **GIVEN** no active run and a selected preset with calibration
- **WHEN** the Run view renders
- **THEN** the balloon shows 0% fill, is visually dimmed, and the setup card is visible below

#### Scenario: Active filling
- **GIVEN** an active run at 60% of total duration
- **WHEN** the Run view renders
- **THEN** the balloon shows 60% fill with the current step's temperature color, the setup card is replaced by the balloon hero, and a secondary metrics row shows current temp, target temp, and step X/Y

#### Scenario: Live fill update
- **GIVEN** an active run receiving snapshot updates
- **WHEN** the elapsed time increases
- **THEN** the balloon fill rect and percentage text update without a full page re-render

### Requirement: Segmented step timeline
The system SHALL display each schedule step as a timeline segment with width proportional to its share, colored by temperature, and styled by execution state.

#### Scenario: Step states during run
- **GIVEN** a 5-step schedule with step 3 currently filling
- **WHEN** the timeline renders
- **THEN** steps 1-2 show as completed (full color), step 3 shows as filling (pulsing), steps 4-5 show as upcoming (dimmed)

#### Scenario: Heating transition
- **GIVEN** a completed step and an unreached next temperature
- **WHEN** the runner is in transition state
- **THEN** the next step segment shows a striped heating pattern and the fill ratio remains at the step boundary

#### Scenario: Temperature color mapping
- **GIVEN** steps at 40°C and 230°C
- **WHEN** timeline segments render
- **THEN** the 40°C segment is blue (rgb(56,189,248)) and the 230°C segment is red (rgb(251,113,133)), with intermediate temperatures interpolated

### Requirement: Reduced-motion equivalent
The system SHALL disable fill transitions and segment pulse animations when reduced motion is requested while preserving numeric updates.

#### Scenario: Reduced motion enabled
- **GIVEN** reduced motion is enabled
- **WHEN** active-fill progress changes
- **THEN** the balloon fill and percentage text update immediately without animated transitions
