# Design

## Context

`calculatePresetSchedule()` currently distributes `fullFillMs` by cumulative share rounding, and `PresetRunner` executes those step durations. The app already has an unused local `settings` IndexedDB key. Compensation changes actuator runtime, so preview, confirmation, persistence, and execution must use the same value.

## Goals / Non-Goals

**Goals:**

- Add a clear, editable local top-up with a 500 ms default.
- Preserve calibrated base timing and make every added millisecond visible.
- Execute exactly the reviewed schedule without changing public presets or BLE behavior.
- Retain all existing Stop, fault, disconnect, and background-abort safeguards.

**Non-Goals:**

- No claim that 500 ms corrects measured deflation or that the resulting volume is known.
- No automatic tuning, active-run edits, public settings, or physical acceptance inferred from mocks.

## Decisions

### 1. Add top-up after calibrated share rounding

Extend `calculatePresetSchedule(preset, fullFillMs, options)` with `deflationCompensationMs`, defaulting to zero for backward-compatible pure calls. Validate it as an integer from 0 through 10,000 ms.

Calculate each base duration exactly as today, including cumulative rounding and the positive-duration check. Then add the same compensation to each step:

- `step.baseDurationMs`: calibrated share duration before top-up.
- `step.compensationMs`: the fixed per-step addition.
- `step.durationMs = step.baseDurationMs + step.compensationMs`.
- `step.startMs` and `step.endMs`: execution boundaries including earlier top-ups.
- `schedule.calibratedDurationMs`: the unchanged `fullFillMs`.
- `schedule.totalCompensationMs = compensation × step count`.
- `schedule.totalDurationMs = calibratedDurationMs + totalCompensationMs`.

For the current Program 1 at 33,000 ms with 500 ms top-up, every base step is 6,600 ms, every executed step is 7,100 ms, total top-up is 2,500 ms, and total active pump time is 35,500 ms. Transition and heat-up time remain excluded.

### 2. Validate and persist one local setting

Add `settings.js` for `DEFAULT_SETTINGS.deflationCompensationMs = 500`, limits, and validation, plus `settings-store.js` for the `SettingsRepository` using `LOCAL_KEYS.settings`. Missing storage loads defaults; partial stored settings receive defaults for missing fields. Invalid values or unknown fields fail closed rather than silently running with unexpected timing.

Updates accept only integer milliseconds from 0 through 10,000. Persist before replacing in-memory state so a failed write cannot appear saved. No network, fetch, diagnostics, or BLE API is used by this repository.

### 3. Make preview and confirmation explicit

The Run view gets a compact **Deflation compensation** form in seconds, with 0.1-second steps and the equivalent millisecond limits. Saving stores the setting locally and refreshes all previews. The input and Save button are disabled during active, stopping, or unknown execution/calibration states and while Start review is open.

Schedule rows distinguish base duration from top-up and show the executed duration. Duration formatting retains tenths of a second instead of rounding 35.5 seconds to 36. Preset-card estimates include the same setting. Start review lists each base-plus-top-up duration and the total added time, with an overfill warning.

### 4. Execute the reviewed values

`PresetRunner.start()` accepts the compensation option and passes it to the schedule calculator. The app captures a structured clone of the reviewed preset, calibration `fullFillMs`, and compensation when opening Start review. Confirm uses those captured values rather than rereading mutable selections. Cancel, disconnect, and completed handoff clear the pending review.

This does not alter the runner’s monotonic clock, late-callback check, transition pump pauses, Stop, or abort paths. Changing the local setting never sends a device command.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Default or user value overfills the balloon | Show per-step and total additions, require Start review, warn explicitly, and require supervised adjustment |
| Preview and execution diverge | Capture reviewed inputs and test schedule/runner/app integration |
| Rounding hides the top-up | Preserve base cumulative rounding, add integer top-up afterward, and display tenths |
| Invalid stored data silently changes timing | Validate on load and fail closed |
| Private setting leaks into Git | Keep it in IndexedDB only; leave public preset validation and files unchanged |
| Users mistake top-up for measured deflation | Document the default as unvalidated and keep physical acceptance open |

## Migration Plan

Existing installations have no settings record and receive the new 500 ms default on load. Users who want the previous timing can set 0 ms. No calibration or public-preset migration is required. Rolling back requires removing the local settings record only if an older version rejects it.

## Verification Strategy

- Unit-test default loading, reload persistence, invalid data, failed writes, and storage-key isolation.
- Test zero and nonzero compensation, cumulative base rounding, exact boundaries, totals, and invalid values.
- Test runner execution with top-up and verify existing Stop/abort tests remain unchanged.
- Extend mocked app tests for the default, local save, visible preview, selector changes behind Start review, reviewed-value handoff, review/active locks, and absence of settings network uploads or BLE commands; do not claim real-browser or actuator coverage.
- Run the full Node.js suite, syntax checks, diff checks, and strict OpenSpec validation. Leave supervised iPhone/Bluefy acceptance unchecked until observed physically.
