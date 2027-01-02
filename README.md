# Local Volcano

A local-first, static Web Bluetooth app for the Storz & Bickel Volcano Hybrid. The interface is designed for iPhone and Bluefy, with desktop browser support retained.

## Feature set

- Responsive Run, Presets, Calibrate, Manual, and Device views.
- Reviewed Manual target/heater-on/pump-on commands, immediate explicit off actions, confirmed status, workflow mutual exclusion, and background Stop attempts.
- Visible semantic app version in the footer and Device view, included in diagnostic reports, synchronized with `package.json`, versioned static URLs, and matching annotated main-branch tags.
- Feature-detected automatic reconnect for a previously granted Volcano, with manual fallback and no automatic actuator commands.
- Local last-device metadata plus last preset and active calibration-profile restoration.
- Up to five local presets with stable IDs, names, temperature steps, and share-of-fill timing; create, rename, edit, and delete them in IndexedDB.
- One-tap copy from the public Git bootstrap catalog, with local-first reloads and a read-only Git reference/fallback.
- Automatic balloon-profile and calibration storage in IndexedDB, including migration of the walking skeleton’s legacy calibration.
- Direct editing of calibration name, capacity, reference temperature, and full-fill time, plus separate guided recalibration with a manual **Balloon full** endpoint.
- Preset execution with pump pauses during temperature transitions.
- Monotonic active-fill timing, cumulative millisecond rounding, and estimated schedule previews.
- App-wide local deflation compensation, defaulting to 500 ms per step and adjustable from 0 to 10 seconds, added explicitly to every calibrated share.
- Generation-scoped serialization for GATT discovery, reads, writes, and notification setup, with complete status snapshots and confirmation polling.
- Connection-scoped discovery of all required characteristics before notifications, shared with control instead of being repeated during initialization.
- Queued-timeout cancellation, in-flight timeout invalidation, and late-result suppression so cancelled routine writes cannot execute later.
- Explicit connection health and freshness indicators, last-confirmed stale session context, and generation-checked callbacks.
- Serialized two-second read-only idle status keepalive while healthy and foregrounded, plus read-only foreground recovery; the 10-second stale safeguard remains unchanged.
- Separate complete-poll and notification state so routine updates no longer flicker controls, while latest actuator notifications still block Starts and drive Stop.
- Explicit reconnect and Stop recovery, with no automatic reconnection, actuator retry, or sequence resumption.
- Bounded, sanitized BLE diagnostics stored locally with user-gesture clipboard copy, failure-only manual fallback, and confirmed clearing.
- Explicit preset Start and Manual on/target confirmation, immediate explicit Manual off actions, persistent Stop, fault checks, and background abort.

## Privacy and preset sources

The app has no account system, analytics, backend, telemetry, or automatic uploads. It downloads static application files and `presets.json` only. Local presets, calibration profiles, selected settings, serial number, device status, and diagnostics remain in the browser. Diagnostic exports use a field whitelist and persistent redaction history; copying or sharing a report always requires an explicit user action.

`presets.json` is a **bootstrap source**, not a permanent requirement. On first landing, when no local library exists, the app uses the public catalog read-only. **Copy Git to local** explicitly creates an IndexedDB library; **New local preset** can instead start a library with one new recipe. After that, the local library is authoritative—even when empty or Git is unavailable—and the public catalog appears only as a read-only reference. A local read failure disables creation/import to avoid overwriting unreadable data. Local edits never create Git commits or upload private content.

The public and local catalogs share the same validation: only `schemaVersion`, `presets`, `id`, `name`, `steps`, `temperatureC`, and `sharePercent` are accepted. Unknown fields are rejected to reduce the chance of accidentally committing private metadata. Presets are limited to five, steps to twelve, names to 80 characters, temperatures to 40–230 °C, and shares must be positive and total exactly 100%. Renaming preserves the preset ID. Deleting the selected preset saves the first remaining preset as the fallback, or `null` when the local library becomes empty.

IndexedDB is specific to the current browser and website origin. It does not sync between devices. Clearing website data or reinstalling Bluefy can erase local presets, profiles, compensation, and saved device metadata. Saved device ID/name/model/serial/firmware and last-connected time stay local, join diagnostic redaction history, and can be erased with **Forget saved metadata**. Local presets, calibration details, compensation, and device metadata are never added to public presets, diagnostic reports, analytics, or uploads.

## Local presets and direct calibration editing

The Presets editor supports 1–12 temperature/share steps, exact share totals, even distribution, stable IDs, and confirmed deletion. It does not expose per-step durations or a total-time override: schedules remain calibrated full-fill time distributed by shares, plus the existing per-step deflation compensation. Saving refreshes the Run and preset-card previews.

Each calibration card separates **Edit details** from **Recalibrate**. Direct editing changes the name, nominal capacity, reference temperature, and estimated full-fill seconds without connecting or sending target/heater/pump commands. Seconds are converted only to exact positive integer milliseconds; fractional-millisecond input is rejected. ID and creation time are preserved, update time is set, and candidate data is persisted before in-memory success is shown. Guided recalibration retains its existing BLE heating, manual endpoint, Stop, and confirmation workflow.

Preset and calibration editors are locked during active, stopping, or unknown workflows, Start/Manual review, Manual commands, and pending calibration saves. Submit handlers revalidate the lock. Repository writes are candidate-based and atomic from the app’s perspective: failed IndexedDB writes do not replace in-memory state or report success.

## Automatic reconnect and restored defaults

The first connection always uses the manual device chooser. After a confirmed connection, the app saves the origin-scoped device ID, name, model, serial number, firmware, BLE firmware, last-connected time, and selected preset locally. The active calibration profile continues to use its existing persistent repository.

On a later visible landing, the app restores the last valid preset and active profile before making **one** automatic attempt. If `navigator.bluetooth.getDevices()` exists, the app looks for the exact saved device ID and reuses that already-granted device without calling `requestDevice()`. Unsupported, hidden, missing, denied, out-of-range, or failed attempts leave the manual Connect button available and do not retry automatically. See [MDN `getDevices()`](https://developer.mozilla.org/en-US/docs/Web/API/Bluetooth/getDevices) and the [Web Bluetooth specification](https://bluetooth.spec.whatwg.org/); Bluefy support must be verified on the installed version rather than assumed.

Automatic reconnect performs discovery, identity reads, notifications, and a status read only. It never sends target-temperature, heater, or pump commands and never resumes a sequence. **Forget saved metadata** requires confirmation, disables future automatic attempts, and does not disconnect the current device or clear presets, calibration, compensation, or diagnostics. Metadata write failures show a warning without disabling a working manual connection.

## Manual controls

The **Manual** tab shows current/target temperature and requested/enabled actuator state. Target changes accept 40–230 °C. Target, heater-on, and pump-on actions open a command-specific review and send nothing before confirmation. Heater-off and pump-off run directly from their explicit off buttons. Every command requires a connected, healthy, complete fresh status and finishes only after the existing control layer confirms a complete status snapshot; on/target commands also reject reported faults and service mode.

Manual controls are disabled during active, stopping, unknown, or reviewed preset/calibration workflows and while another Manual command is running. Preset and calibration starts are likewise blocked while a Manual heater or pump is active or a Manual command/review is pending. Confirmation revalidates these conditions. Cancel, Escape, disconnect, and backgrounding clear an unconfirmed Manual review.

The global Stop remains available. Hiding the page attempts pump-off then heater-off for Manual actuators, including a command still awaiting confirmation, unless a preset/calibration session already owns the stop. Manual actuators never restart automatically when the page returns. Background Bluetooth delivery is not guaranteed, so physical verification is always required.

## Idle connection freshness

A healthy, visible, idle connection reads complete status every two seconds through the existing serialized BLE queue. Successful reads renew freshness without changing the workflow message or sending actuator commands. Polls do not overlap and stop while the page is hidden, during preset/calibration/Manual activity, or after uncertainty. Returning to the foreground requests a read-only recovery status refresh; simple staleness can clear, timeout taint still requires reconnect, and nothing resumes automatically.

The existing 10-second stale detector and all BLE command timeouts are unchanged. If reads stop or fail, controls still disable and guided recovery remains available. Calibrate guidance now distinguishes disconnected, connected-but-stale, and ready states instead of always saying to connect.

The last complete poll is stored separately from newer PRJSTAT notifications. Routine notifications no longer mark that poll incomplete or rebuild the page, preventing grey/clickable flicker; the source is labeled **Polled + notifications**. Notification-only state before the first complete poll still cannot enable Starts. The newest notification still controls actuator-active, fault, and service-mode Start exclusion, Stop/background safeguards, Manual fault checks, and displayed actuator state, so a heater/pump-active or service-mode notification blocks Starts immediately.

## Execution model

1. Validate the preset, calibration, local compensation setting, device status, and fault registers.
2. Require explicit user action before actuator commands, with an additional review for preset starts and Manual on/target commands.
3. Set the first target and enable the heater.
4. Wait for a fresh temperature reading within tolerance for a stable interval.
5. Enable the pump and measure active-fill time with a monotonic clock.
6. At each boundary, stop the pump and pause the active-fill timer.
7. Keep the heater active while reaching the next setpoint, then resume the pump and timer.
8. At completion, command pump off and heater off and verify the reported state.

Heat-up and transition time are excluded from the displayed active-fill duration. Each step executes its calibrated share **plus** the configured top-up: `total active pump time = calibrated endpoint + (step count × compensation)`. At 33 seconds with five 20% steps and the default 500 ms top-up, Program 1 has five 7.1-second steps and 35.5 seconds total active pump time. Set compensation to 0 ms to restore the previous 33-second schedule. Preset timing remains calibration/share-based; no manual preset-time override editor is included.

Calibration time remains an estimate of balloon volume, not a direct volume measurement; balloon material, temperature, and pump behavior can change the result. The 500 ms default is a user-selected starting point, not a measured deflation rate. Excessive top-up can overfill the balloon.

## Safety and timing safeguards

- Dedicated heater/pump on/off characteristics; no toggle commands and no PRJSTAT writes.
- Target writes use the confirmed four-byte little-endian encoding.
- Compensation, local preset, and calibration-detail edits are local and locked during Start/Manual review, Manual commands, active or uncertain execution, calibration, and pending calibration saves. Start captures the reviewed preset, calibration endpoint, and compensation so later selector changes cannot alter the confirmed run.
- Base time and top-up are shown separately before Start, with the total added pump time and an overfill warning.
- All application-issued GATT operations share one serialized queue per connection generation and are polled for confirmation instead of assuming an immediate status update.
- Control reuses the client’s discovered characteristics. If a direct control caller supplies none, each missing discovery receives its own queue entry and timeout rather than all eight sharing one five-second initialization budget.
- A timeout cancels work that has not started. An in-flight timeout taints the generation, blocks routine work, and suppresses late results; only explicit safe-stop or recovery operations may continue.
- Stop always commands pump off and heater off, even when the UI believes they are already off or a runner is idle.
- Unconfirmed stops produce an explicit physical-verification warning.
- Start requires a healthy connection and complete fresh status. Notification-only values are labeled as non-complete, and timeout-tainted generations require reconnecting.
- Unexpected disconnects preserve last-confirmed session context with stale timestamps instead of resetting to an idle or apparently live state.
- Late timer callbacks, stale status, faults, service mode, and temperature timeouts abort the sequence.
- Hiding or locking the app attempts a safe stop for preset, calibration, or Manual actuators and requires explicit restart; suspended sequences and Manual actuators are never resumed automatically.
- Firmware updates, fan-speed control, remote control, cloud sync, and auto-off setting changes are not implemented.

**Automated checks do not replace supervised on-device acceptance. Keep the app open and the screen unlocked during calibration and execution. After any timeout, disconnect, or unconfirmed Stop, treat the UI as unverified and check the Volcano physically.**

## Project layout

- `AGENTS.md` — repository architecture, safety, verification, and semantic-release rules.
- `app.js`, `index.html`, `styles.css` — responsive interface and view state.
- `version.js`, `scripts/sync-version.mjs` — runtime semantic version and synchronized production module/asset/preset URLs, checked against `package.json`.
- `.github/workflows/` — pull-request verification/version-bump enforcement and annotated main-release tagging.
- `settings.js`, `settings-store.js` — validated local timing/last-preset settings and IndexedDB persistence.
- `device-store.js` — validated last-Volcano metadata, local persistence, and confirmed clearing.
- `volcano-ble.js`, `ble-codec.js` — granular discovery, connection-scoped characteristic reuse, read-only transport, notifications, and decoding.
- `ble-queue.js` — generation-scoped GATT serialization, timeout invalidation, and late-result suppression.
- `control.js` — shared/missing characteristic initialization, actuator commands, complete status snapshots, and confirmation.
- `connection-health.js` — pure connection health and freshness transitions.
- `ble-diagnostics.js`, `store.js`, `calibration-store.js` — sanitized diagnostics, IndexedDB persistence, and legacy migration.
- `presets.js`, `preset-store.js`, `presets.json` — shared catalog validation, local IndexedDB CRUD/import, public bootstrap source, and schedule calculation.
- `timing.js`, `temperature.js`, `execution.js`, `calibration.js` — monotonic timing and guarded state machines.
- `tests/` — codec, data, control, timing, execution, calibration, and DOM smoke tests.

## Automated checks

Requires a current Node.js release with the built-in test runner.

```sh
npm test
npm run check
```

The suite covers app/package version consistency, granted-device reconnect and manual fallbacks, restored defaults, metadata persistence/redaction/Forget, zero automatic actuator writes, public/private preset validation, local preset CRUD/import/stable IDs/exact shares/failed-write atomicity, local-first reload and Git/local-source failures, selection fallback, direct calibration editing and preview refresh, editor locking with zero editing-related actuator writes, schedule rounding, local compensation persistence, exact top-up boundaries, reviewed-value execution and timing locks, calibration persistence and migration, active-fill clocks, BLE discovery options, per-discovery initialization timeouts, connection-scoped discovery reuse without duplicates, one-in-flight GATT serialization, cancelled-write regression tests, late-result suppression, complete status snapshots, connection-health transitions, diagnostic redaction, retention, direct clipboard copy and failure fallback, Stop recovery, background aborts, Manual review/confirmed writes/immediate off/workflow exclusion/review cleanup/background Stop, idle keepalive/stale fallback/foreground recovery, notification/poll flicker prevention with zero routine page renders, latest-notification actuator safeguards, release-manifest and static-URL consistency, and mocked app connect/disconnect/reconnect flows. These are automated checks, not physical Bluefy or actuator validation.

## Semantic releases and version tags

Releases use `vMAJOR.MINOR.PATCH` only—never commit hashes as version identifiers. Patch is for backward-compatible fixes, minor for backward-compatible features, and major for breaking changes. The published baseline was tagged `v0.2.0`; this feature release is `v0.4.0`.

Every PR changing root production JS/HTML/CSS, `presets.json`, or `package.json` must include a version bump. Create it and synchronize all release references with:

```sh
npm version --no-git-tag-version patch
npm run version:sync
```

Use `minor` or `major` instead of `patch` when appropriate. The sync command updates `version.js`, every root production module query, the HTML script/stylesheet URLs, and the preset URL. Tests require exact `package.json`/`version.js` equality and current `?v=MAJOR.MINOR.PATCH` references. CI rejects published-file changes without a bump; documentation, OpenSpec, tests, scripts, and workflow-only changes do not need a release.

After merge, the main release workflow reruns checks and creates an annotated `vMAJOR.MINOR.PATCH` tag at the exact main merge commit when the version changed. Existing tags are rejected and must never be moved or reused. Unpublished-only main updates create no tag. See [AGENTS.md](AGENTS.md) for the binding repository rules.

## OpenSpec backlog

Active changes and backlog:

1. [BLE initialization timeout](openspec/changes/fix-ble-initialization-timeout/proposal.md) — granular characteristic discovery, connection-scoped reuse, and [regression tasks](openspec/changes/fix-ble-initialization-timeout/tasks.md) for the reported iPhone `initialize` timeout.
2. [BLE connection recovery](openspec/changes/harden-ble-connection-recovery/proposal.md) — serialized GATT work, late-timeout prevention, truthful connection state, safe recovery, and [sanitized diagnostics](openspec/changes/harden-ble-connection-recovery/tasks.md).
3. [Deflation compensation](openspec/changes/add-deflation-compensation/proposal.md) — local per-step top-up, exact schedule previews, reviewed-value execution, and [implementation tasks](openspec/changes/add-deflation-compensation/tasks.md).
4. [Estimated fill visualization](openspec/changes/add-estimated-fill-visualization/proposal.md) — target-fill animation, program-step progress, optional estimated liters, and [implementation tasks](openspec/changes/add-estimated-fill-visualization/tasks.md).
5. [App version information](openspec/changes/add-app-version-information/proposal.md) — visible semantic website version, package consistency, and [diagnostic version identification](openspec/changes/add-app-version-information/tasks.md).
6. [Automatic reconnect](openspec/changes/add-auto-reconnect/proposal.md) — granted-device reuse, local metadata, restored defaults, manual fallback, and [acceptance tasks](openspec/changes/add-auto-reconnect/tasks.md).
7. [Manual controls](openspec/changes/add-manual-controls/proposal.md) — reviewed direct commands, immediate off, mutual exclusion, persistent/background Stop, and [implementation and physical acceptance tasks](openspec/changes/add-manual-controls/tasks.md).
8. [Idle status keepalive](openspec/changes/fix-idle-status-keepalive/proposal.md) — serialized foreground freshness, read-only recovery, accurate Calibrate guidance, and [acceptance tasks](openspec/changes/fix-idle-status-keepalive/tasks.md).
9. [Semantic release tags](openspec/changes/add-semver-release-tags/proposal.md) — enforced version bumps, cache-identifying static URLs, automated annotated main tags, and [release verification](openspec/changes/add-semver-release-tags/tasks.md).
10. [Notification status stability](openspec/changes/fix-status-notification-flicker/proposal.md) — separate complete-poll/notification state, flicker-free rendering, latest-actuator safeguards, and [acceptance tasks](openspec/changes/fix-status-notification-flicker/tasks.md).
11. [Local presets and calibration editing](openspec/changes/add-local-presets-calibration-editing/proposal.md) — local-first CRUD/bootstrap import, direct calibration details, atomic persistence, and [implementation and acceptance tasks](openspec/changes/add-local-presets-calibration-editing/tasks.md).

Review each change’s tasks for current progress. Animation and estimates remain misleading when device state is uncertain; physical acceptance is separately tracked and is never inferred from mocked tests.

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

GitHub Pages can cache an unversioned entry page for up to 10 minutes. Release module, asset, and preset URLs carry the semantic version so a new entry point does not reuse older modules. After publishing, check the footer/Device version against the latest `vX.Y.Z` tag and reload after the cache window if an older entry page remains open.

## Supervised on-device acceptance

### 1. UI and local data

- Load every view and verify preset schedules against manual calculations, including base time plus top-up and the total added duration.
- Verify the default 500 ms compensation, change it locally, reload to confirm IndexedDB restoration, and set 0 ms to confirm the previous unadjusted schedule returns.
- On a fresh browser profile, verify Git bootstrap is read-only; use **Copy Git to local**, then create, rename, edit, delete, and reload local presets. Verify stable IDs, exact-share validation, selection fallback, and that an empty local library remains authoritative when Git is unavailable.
- Create, directly edit, and guided-recalibrate profiles; change every calibration field, reload and confirm automatic IndexedDB restoration, and verify schedule previews use the new endpoint plus compensation. Confirm direct editing sends no BLE commands.
- While a workflow/review/Manual command is active or uncertain, verify local preset and calibration editors are disabled and forced submissions are rejected without actuator writes.
- Confirm no manual file workflow is required and no private presets, calibration fields, or compensation settings appear in `presets.json`, diagnostic exports, or uploads.
- Connect manually once, reload, and verify the saved preset/profile and device metadata return. Record whether the installed Bluefy version supports `getDevices()`; verify either one automatic reconnect or the manual fallback, with no automatic actuator activity.
- Verify **Forget saved metadata** requires confirmation, disables later automatic attempts, leaves the current connection intact, and does not clear presets, calibration, compensation, or diagnostics.

### 2. Guided calibration

- Disconnect the official S&B app and other BLE clients.
- Connect and verify identity and live temperature readings.
- Start calibration only with supervision; verify heat-ready, manual fill start, and **Balloon full**.
- Confirm the measured duration is sensible and both actuators stop.
- Background the app and verify an abort warning rather than silent continuation.

### 3. Preset execution

- Review the estimated base-plus-top-up schedule and explicitly confirm Start. Verify compensation editing is disabled during review and execution.
- Verify pump pauses during every temperature transition and active-fill time excludes those pauses.
- Test Stop, completion, a fault where safely reproducible, and Bluetooth disconnection.
- Confirm the physical device is off after every stop or abort; never rely solely on the UI.
- Compare estimated and actual balloon endpoints across repeated runs and balloon types. Supervise runs at both 0 ms and 500 ms before choosing a compensation value; stop if the endpoint seems excessive and never treat the default as measured deflation.

### 4. Manual controls

- With the Volcano supervised, verify that target, heater-on, and pump-on reviews send nothing before confirmation and that confirmed status matches the physical device. Verify 190 °C is displayed and encoded as 1900 in the protocol’s tenths-of-a-degree representation.
- Verify heater-off and pump-off act only from their explicit buttons and complete only after confirmed status. Try invalid targets and reported faults where safely reproducible.
- While Manual actuators are active, verify preset and calibration starts are blocked. During preset/calibration activity, verify Manual commands are blocked and the global Stop retains ownership.
- Verify Cancel, Escape, disconnect, stale status, global Stop, and backgrounding. Background the app with each Manual actuator active, then physically verify pump and heater are off; confirm nothing restarts on return.
- Record app/iOS/Bluefy/firmware versions and physical results locally. Mocked tests do not check this acceptance item.

### 5. BLE recovery and diagnostics

- Compare Mac and iPhone/Bluefy using the same preset, balloon, and foreground conditions; record exact errors and operation timings.
- Verify setup completes without the former aggregate `initialize` timeout. Normal client setup records characteristic-specific `discovery.*` stages; if the failure persists, export a fresh sanitized report rather than assuming the issue is fixed.
- Leave a healthy idle connection in the foreground beyond 10 seconds and verify periodic `status.read` events keep Review & start available. Background and foreground the app, then verify a read-only refresh and no actuator activity. Separately reproduce a real stale/failure condition and verify controls disable and guided recovery remains available.
- Watch Run and Manual through repeated notifications and complete polls: controls must not alternate grey/clickable, and the source may say **Polled + notifications** without disabling readiness. Verify a heater/pump-active notification still blocks Starts and exposes Stop, then physically verify the actuators after testing.
- Confirm the footer, Device view, and exported report show the same `appVersion` and that it maps to the latest annotated `vX.Y.Z` main tag. Separately record iOS, Bluefy, and Volcano firmware versions plus other clients, distance, Auto-Lock, and visibility transitions. Do not commit those device-specific records to Git.
- In Device → BLE diagnostics, tap **Copy report** and verify the sanitized JSON reaches the system clipboard without a report textarea appearing. If clipboard access is denied, verify the manual fallback appears. Confirm clearing removes only diagnostic events and any fallback, not calibration or presets.
- Verify that notification-only values are labeled non-complete and that Start is disabled while status is stale or uncertain.
- After a safely reproduced timeout or disconnect, confirm that no routine sequence resumes and that Stop or guided recovery remains available.
- Physically verify the heater and pump after every failure. Automated late-write and concurrency tests do not prove physical iPhone behavior.

## Reference and independence

Discovery and GATT encodings were checked against the unofficial [Volcano Hybrid BLE protocol specification](https://github.com/SavageNL/home-assistant-volcano-hybrid/blob/main/VOLCANO_BLE_SPEC.md) and the official [S&B web app](https://app.storz-bickel.com/). Workflow behavior was reviewed as a reference; the state machine and timing safeguards are independent implementations.

This project is independent and is not endorsed by Storz & Bickel.
