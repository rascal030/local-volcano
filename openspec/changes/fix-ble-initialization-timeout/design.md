# Design

## Context

The client already discovers current temperature, target temperature, PRJSTAT1, and PRJSTAT2 with one queue entry per characteristic. Control initialization then repeats those four discoveries and adds heater-on, heater-off, pump-on, and pump-off inside one `initialize` queue entry. The supplied iPhone report reaches this entry only after successful notification setup and times out because the eight discoveries share one five-second budget.

## Goals / Non-Goals

**Goals:**

- Give each characteristic discovery its own timeout and diagnostic stage.
- Reuse connection-scoped discoveries instead of repeating them.
- Complete all characteristic discovery before notification setup.
- Preserve existing command serialization and recovery semantics.

**Non-Goals:**

- No timeout tuning, automatic recovery, protocol change, or physical-validation claim.
- No unrelated timing, preset, calibration, or UI feature work.

## Decisions

### 1. Complete discovery in the client

Add a connection-scoped `characteristics` map to `VolcanoReadonlyClient`. During `connect()`, discover the existing four status/temperature characteristics plus `heaterOn`, `heaterOff`, `pumpOn`, and `pumpOff` through `getCharacteristic()`, which already provides individual queue entries, generation checks, and diagnostics. Complete these discoveries before identity reads and notification subscription.

`getControlServices()` returns a shallow copy of this map with the existing services, queue, generation, and diagnostics. `cleanup()` clears the map so characteristics cannot leak across connection generations.

### 2. Initialize only missing characteristics in control

`VolcanoControl` accepts the optional discovered map. `getReady()` caches the initialization promise as before, but no longer wraps the whole batch in `queue.run("initialize", ...)`.

The initializer iterates a fixed definition list in deterministic order. Supplied characteristics are reused. Each missing characteristic uses its own `queue.run("initialize.<name>", ...)` with the existing `timeoutMs`. This preserves a fallback for direct control users and tests while ensuring one slow discovery cannot consume the budget for all eight.

A failed initialization still rejects the cached ready promise and taints the queue; routine work remains blocked and explicit reconnect is required. Late results remain suppressed by the existing queue.

### 3. Keep actuator behavior unchanged

The returned characteristic keys and all read/write/confirm methods remain the same. No actuator command is moved, retried, or re-encoded. High-level status, target, heater, pump, and Stop operations retain their existing queue boundaries.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Client setup performs four additional discoveries | Each is individually bounded and four duplicate discoveries are removed later; total discovery work is reduced across connect plus initialization |
| A supplied map is incomplete | Deterministic fallback discovers only missing entries with individual queue stages |
| Characteristics leak across reconnects | Clear the map during cleanup and pass only the current generation's copy |
| Tests miss the original aggregate timeout | Reproduce with eight delayed discoveries whose total exceeds the timeout while each individual delay remains below it |
| Mocked success is treated as an iPhone fix | Leave supervised physical acceptance open and request a fresh diagnostic export if anything fails |

## Verification Strategy

- Add a control regression where eight discoveries each fit within the timeout but their sum does not; verify successful initialization, eight discoveries, and an active queue.
- Add a client/control integration test proving all required characteristics are discovered once and initial status reading causes no duplicate discovery.
- Verify incomplete maps initialize only missing entries and existing timeout/error/recovery tests still pass.
- Run the complete Node.js suite, syntax checks, diff checks, import resolution, and strict OpenSpec validation.
- The original local reproduction now resolves all eight discoveries with an active queue; supervised iPhone/Bluefy acceptance remains open and a fresh sanitized report is required if the physical failure persists.
