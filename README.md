# Local Volcano

A local-first, static Web Bluetooth app for the Storz & Bickel Volcano Hybrid. The interface is designed for iPhone and Bluefy, with desktop browser support retained.

## Feature set

- Responsive Run, Presets, Calibrate, and Device views.
- Up to five public bootstrap presets with stable IDs, names, temperature steps, and share-of-fill timing.
- Automatic balloon-profile and calibration storage in IndexedDB, including migration of the walking skeleton’s legacy calibration.
- Guided calibration with a manual **Balloon full** endpoint.
- Preset execution with pump pauses during temperature transitions.
- Monotonic active-fill timing, cumulative millisecond rounding, and estimated schedule previews.
- Serialized BLE commands, confirmation polling, command timeouts, and fresh status reads.
- Explicit start confirmation, persistent Stop, fault checks, background abort, and no automatic reconnection or resumption.

## Privacy and preset sources

The app has no account system, analytics, backend, telemetry, or automatic uploads. It downloads static application files and `presets.json` only. Calibration profiles, selected settings, serial number, and device status remain in the browser.

`presets.json` is a **bootstrap source**, not a permanent requirement. `GitPresetSource` and `LocalPresetSource` expose the same catalog interface, so a local IndexedDB or manual-import source can replace or supplement the public file later without changing the execution engine.

The public catalog accepts only `schemaVersion`, `presets`, `id`, `name`, `steps`, `temperatureC`, and `sharePercent`. Unknown fields are rejected to reduce the chance of accidentally committing private metadata. Presets are limited to five, steps to twelve, temperatures to 40–230 °C, and shares must total exactly 100%.

IndexedDB is specific to the current browser and website origin. It does not sync between devices. Clearing website data or reinstalling Bluefy can erase local profiles.

## Execution model

1. Validate the preset, calibration, device status, and fault registers.
2. Require explicit confirmation before any actuator command.
3. Set the first target and enable the heater.
4. Wait for a fresh temperature reading within tolerance for a stable interval.
5. Enable the pump and measure active-fill time with a monotonic clock.
6. At each boundary, stop the pump and pause the active-fill timer.
7. Keep the heater active while reaching the next setpoint, then resume the pump and timer.
8. At completion, command pump off and heater off and verify the reported state.

Heat-up and transition time are excluded from the displayed active-fill duration. Calibration time remains an estimate of balloon volume, not a direct volume measurement; balloon material, temperature, and pump behavior can change the result.

## Safety and timing safeguards

- Dedicated heater/pump on/off characteristics; no toggle commands and no PRJSTAT writes.
- Target writes use the confirmed four-byte little-endian encoding.
- Commands are serialized and polled for confirmation instead of assuming an immediate status update.
- Stop always commands pump off and heater off, even when the UI believes they are already off.
- Unconfirmed stops produce an explicit physical-verification warning.
- Late timer callbacks, stale status, faults, service mode, and temperature timeouts abort the sequence.
- Hiding or locking the app attempts a safe stop and requires explicit restart; suspended sequences are never caught up automatically.
- Firmware updates, fan-speed control, remote control, cloud sync, and auto-off setting changes are not implemented.

**Actuator support must remain in draft review until supervised on-device acceptance passes. Keep the app open and the screen unlocked during calibration and execution. Always verify the Volcano physically if a stop or disconnect warning appears.**

## Project layout

- `app.js`, `index.html`, `styles.css` — responsive interface and view state.
- `volcano-ble.js`, `ble-codec.js` — discovery, read-only transport, notifications, and decoding.
- `control.js` — isolated actuator command queue and confirmation.
- `presets.js`, `presets.json` — public catalog validation, source abstraction, and schedule calculation.
- `store.js`, `calibration-store.js` — IndexedDB persistence and legacy migration.
- `timing.js`, `temperature.js`, `execution.js`, `calibration.js` — monotonic timing and guarded state machines.
- `tests/` — codec, data, control, timing, execution, calibration, and DOM smoke tests.

## Automated checks

Requires a current Node.js release with the built-in test runner.

```sh
npm test
npm run check
```

The suite covers preset privacy validation, schedule rounding, automatic calibration persistence and migration, active-fill clocks, BLE discovery options, command serialization and confirmation, stop failures, temperature timeouts, background aborts, late callbacks, and rendering of every application view.

## OpenSpec backlog

Active planning changes, in recommended implementation order:

1. [BLE connection recovery](openspec/changes/harden-ble-connection-recovery/proposal.md) — serialized GATT work, late-timeout prevention, truthful connection state, safe recovery, and [sanitized diagnostics](openspec/changes/harden-ble-connection-recovery/tasks.md).
2. [Estimated fill visualization](openspec/changes/add-estimated-fill-visualization/proposal.md) — target-fill animation, program-step progress, optional estimated liters, and [implementation tasks](openspec/changes/add-estimated-fill-visualization/tasks.md).

These artifacts are planning only; implementation starts after plan approval. Connection recovery comes first because animation and estimates are misleading when device state is uncertain.

```sh
OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all
```

## Serve the app

Web Bluetooth requires a secure context. Desktop Chromium accepts `http://localhost`; Bluefy on iPhone requires HTTPS. Do not open `index.html` through `file://`.

For desktop-only development:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000` in a Web Bluetooth-capable desktop browser. For iPhone testing, serve the same static files from an HTTPS location you trust and open that URL in Bluefy.

On iOS, discovery intentionally mirrors the official S&B app: short `S&B` name filtering, `acceptAllDevices: false`, and no `optionalServices` declaration. Desktop browsers retain name/service filters and optional-service declarations.

## Supervised on-device acceptance

### 1. UI and local data

- Load every view and verify preset schedules against manual calculations.
- Create and recalibrate profiles; reload and confirm automatic IndexedDB restoration.
- Confirm no manual file workflow is required and no private fields appear in `presets.json`.

### 2. Guided calibration

- Disconnect the official S&B app and other BLE clients.
- Connect and verify identity and live temperature readings.
- Start calibration only with supervision; verify heat-ready, manual fill start, and **Balloon full**.
- Confirm the measured duration is sensible and both actuators stop.
- Background the app and verify an abort warning rather than silent continuation.

### 3. Preset execution

- Review the estimated schedule and explicitly confirm Start.
- Verify pump pauses during every temperature transition and active-fill time excludes those pauses.
- Test Stop, completion, a fault where safely reproducible, and Bluetooth disconnection.
- Confirm the physical device is off after every stop or abort; never rely solely on the UI.
- Compare estimated and actual balloon endpoints across repeated runs and balloon types.

## Reference and independence

Discovery and GATT encodings were checked against the unofficial [Volcano Hybrid BLE protocol specification](https://github.com/SavageNL/home-assistant-volcano-hybrid/blob/main/VOLCANO_BLE_SPEC.md) and the official [S&B web app](https://app.storz-bickel.com/). Workflow behavior was reviewed as a reference; the state machine and timing safeguards are independent implementations.

This project is independent and is not endorsed by Storz & Bickel.
