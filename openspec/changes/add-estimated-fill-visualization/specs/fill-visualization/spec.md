# Spec Delta

## Purpose

Gives users an accuracy-safe view of target-fill progress and program steps using existing execution snapshots.

## ADDED Requirements

### Requirement: Target-relative progress
The system SHALL present fill progress as a percentage of the calibrated endpoint and SHALL NOT present it as measured physical fullness.

#### Scenario: Legacy profile at half endpoint time
- **GIVEN** a profile with an endpoint duration but no volume metadata
- **WHEN** active-fill elapsed time reaches half of that duration
- **THEN** the interface shows 50% of target and hides liter values

#### Scenario: Completed target
- **GIVEN** a run whose elapsed time equals its schedule duration
- **WHEN** the run completes successfully
- **THEN** the interface shows 100% of target and “Target reached”, not “Balloon full”

### Requirement: Snapshot-driven filling
The system SHALL derive visual fill changes from active-fill execution snapshots and SHALL NOT advance them during heating, temperature transitions, stopping, or background suspension.

#### Scenario: Temperature transition
- **GIVEN** a completed fill step and an unreached next temperature
- **WHEN** the runner is in its transition state
- **THEN** the balloon and step segments remain at the step boundary and identify the heating pause

#### Scenario: Background abort
- **GIVEN** an active fill that is aborted when the app moves to the background
- **WHEN** the app returns to the foreground
- **THEN** the visualization retains the last confirmed progress and shows the abort warning without catching up

### Requirement: Program step segments
The system SHALL visualize every schedule step with its temperature, duration, and completed, filling, heating, paused, or upcoming state.

#### Scenario: Active first step
- **GIVEN** a two-step schedule whose first step is filling
- **WHEN** the snapshot lies inside the first step
- **THEN** the first segment is filling and the second is upcoming with the correct temperature and duration

#### Scenario: Heating the next step
- **GIVEN** a completed first step and a transition to the second temperature
- **WHEN** the transition snapshot is rendered
- **THEN** the first segment is completed, the second is heating, and neither segment advances

#### Scenario: Stopped during a step
- **GIVEN** a run stopped before its current step boundary
- **WHEN** the stopped snapshot is rendered
- **THEN** the current segment is paused and no segment advances

### Requirement: Approximate volume disclosure
The system SHALL display liters only when local endpoint-volume metadata exists, label the value as estimated, and cap it at the calibrated endpoint.

#### Scenario: Calibrated endpoint metadata
- **GIVEN** a 4000 mL nominal capacity, a 50% target, a 40000 ms endpoint duration, and 20000 ms elapsed
- **WHEN** the progress view is rendered
- **THEN** it shows 50% of target and approximately 1.0 L estimated

#### Scenario: Missing endpoint metadata
- **GIVEN** a legacy profile without confirmed endpoint-volume metadata
- **WHEN** the progress view is rendered
- **THEN** liter values remain hidden and the interface explains how to confirm the endpoint locally

#### Scenario: Stale elapsed value
- **GIVEN** an elapsed value greater than the schedule duration
- **WHEN** progress is calculated
- **THEN** displayed progress and estimated volume do not exceed the target and the state is not presented as successful completion

### Requirement: Accessible progress equivalent
The system SHALL expose numeric progress and step states as text and SHALL NOT announce every visual frame through a live region.

#### Scenario: Assistive technology review
- **GIVEN** an active run with multiple steps
- **WHEN** progress updates
- **THEN** assistive technology can read the current percentage, estimate availability, and step state without continuous frame announcements

### Requirement: Reduced-motion equivalent
The system SHALL disable nonessential fill and segment motion when reduced motion is requested while preserving numeric updates.

#### Scenario: Reduced motion enabled
- **GIVEN** reduced motion is enabled
- **WHEN** active-fill progress changes
- **THEN** text and static visual indicators update without animated transitions
