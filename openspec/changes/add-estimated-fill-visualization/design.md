# Design

## Context

`PresetRunner.snapshot()` already exposes active-fill elapsed time, total duration, step index, and execution state. `calculatePresetSchedule()` provides step boundaries, and the app already refreshes live regions without re-rendering every frame. Calibration profiles currently store nominal capacity and `fullFillMs`, but not what portion of nominal capacity the manual endpoint represents.

The design is constrained by the evidence:

- The [official Technical Overview](https://support.storz-bickel.com/hc/en-us/articles/36238408543121-Technical-Overview) publishes 10 W pump power, not volumetric flow.
- The [Hybrid manual](https://www.storz-bickel.com/en-us/amfile/file/download/file/40/product/574) says half or less is often sufficient and warns against complete filling because of overpressure.
- The [official X-Pad page](https://support.storz-bickel.com/hc/en-us/articles/53694073749265-X-Pad) specifies approximately 5 L only for its smaller balloon.
- Independent [MagicVaporizers](https://magicvaporizers.com/volcano-hybrid) and [VapeExperts](https://vapeexperts.com/vaporizers/volcano-hybrid) observations of roughly 35 seconds are not flowmeter measurements.

## Goals / Non-Goals

**Goals:**

- Make active filling and program-step progress understandable at a glance.
- Separate target-relative progress from optional approximate liters.
- Preserve legacy profiles and all existing actuator safeguards.
- Provide accessible, reduced-motion, and narrow-screen equivalents.

**Non-Goals:**

- No measured-volume claim, universal capacity, fixed flow-rate constant, or physical-full indicator.
- No independent animation clock, actuator timing change, automatic resume, or background catch-up.
- No public calibration metadata, new runtime dependency, local preset editor, or flowmeter integration.

## Decisions

### 1. Use a pure progress view model

Add a dependency-free `fill-progress.js` module that accepts the schedule, runner snapshot, and active profile. It returns the clamped target ratio, display percentage, optional estimated milliliters, stale-data flag, and per-step view state.

- `targetRatio = clamp(elapsedMs / totalDurationMs, 0, 1)`.
- `targetVolumeMl = nominalCapacityMl × targetFillPercent / 100`.
- `estimatedMl = targetVolumeMl × targetRatio` only when target metadata is present; otherwise `null`.
- Calculate with full precision, round displayed percentage to a whole number, and round liters to one decimal.
- Flag elapsed values beyond the schedule as stale. Cap the visual value but never convert that state into successful completion.

Keeping this calculation pure allows boundary, legacy, transition, and misleading-100% tests without Bluetooth or a browser.

### 2. Add additive local target metadata

Add optional `targetFillPercent` to the calibration profile. New and recalibrated profiles must receive an explicit value greater than 0 and at most 100; legacy stored profiles may omit it and remain valid.

Retain `fullFillMs` internally to avoid unnecessary execution and migration changes, but render it as “endpoint fill time” in the interface. Add a repository operation for editing profile details and target metadata locally so a legacy user can enable estimates without heating or pumping.

New calibration forms must not default to 5000 mL. Capacity and target percentage are explicit inputs for new and recalibrated profiles. Public preset validation and `presets.json` remain unchanged.

### 3. Render only from execution snapshots

Replace the generic run progress bar with an inline balloon visualization and a segmented step timeline while retaining the textual schedule. Use the existing render and 250 ms live-region refresh paths; do not create another timer.

| Execution state | Visualization |
| --- | --- |
| Initial heating | First step heating; target ratio remains 0 |
| Filling | Current step filling; ratio follows active-fill elapsed time |
| Transition | Completed step remains full; next step is heating; ratio remains at the boundary |
| Stopping, stopped, aborted, unknown | Current incomplete step is paused; last confirmed ratio remains visible with the warning |
| Complete | All steps complete and 100% of target only after successful completion |

Short CSS transitions may interpolate between snapshot values, but must not advance progress independently. Decorative SVG is hidden from assistive technology; a separate semantic progress element exposes the value.

### 4. Keep initial calibration measurement indeterminate

Rename the manual action to **Target reached** and profile text to **endpoint** terminology. During the first measurement, show elapsed active-fill time and pump state only: the total endpoint duration is unknown, so a fractional balloon or liter estimate would be fabricated.

Leave the calibration actuator state machine unchanged. Legacy internal names such as `markFull` may remain where renaming would add risk without changing external behavior.

### 5. Provide accessible and reduced-motion equivalents

Use a labelled progressbar with numeric value text, visible percentage and estimate labels, and a textual step list. Do not put per-frame updates in a live region. Layout must remain usable at the existing mobile breakpoint.

The reduced-motion media query must disable both transitions and keyframe animations while preserving immediate numeric and static segment updates.

### 6. Preserve privacy and actuator safety

This change does not modify `volcano-ble.js`, `control.js`, `execution.js`, command confirmation, Stop, or background-abort behavior. It adds no backend, analytics, telemetry, runtime dependency, or public user data. Mocked DOM tests are not physical acceptance.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Actual flow differs from the calibration estimate | Label liters as approximate, keep target progress primary, support local correction and recalibration |
| Users interpret the target as physical fullness | Use “% of target” and “Target reached” everywhere and show the manual’s overpressure warning |
| Legacy metadata is guessed | Hide liters until explicit local confirmation; never infer a target from the old 5 L default |
| Transition or stale snapshots look like active filling | Centralize step-state derivation and test transition, stop, abort, unknown, and stale cases |
| Frequent SVG updates affect phone performance | Update only dedicated attributes and text; retain full renders for state or step changes |
| Additive profile data limits rollback | Document the local cleanup required before reverting to a schema that rejects the new field |

## Migration Plan

1. Load existing profiles unchanged; missing `targetFillPercent` disables only liter estimates.
2. Save new metadata locally after explicit user input or confirmed recalibration.
3. Deliver through a draft PR; do not merge, publish Pages, or archive automatically.
4. Roll back code only after a one-time local migration removes `targetFillPercent` if the older profile validator rejects unknown fields. Timing data and public presets require no migration.

## Verification Strategy

- Unit-test calculations, rounding, clamping, every step state, legacy metadata, and local persistence.
- Extend mocked DOM smoke tests for labels, semantic values, and hidden liters; do not claim real-browser coverage.
- Run the complete Node.js suite, syntax checks, diff checks, and strict OpenSpec validation.
- Pause for supervised iPhone/Bluefy acceptance before marking physical verification complete or archiving the change.
