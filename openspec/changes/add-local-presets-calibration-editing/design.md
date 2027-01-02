# Design

## Context

`app.js` currently requires `GitPresetSource.list()` during initialization and renders a read-only catalog. `LOCAL_KEYS.localPresets` exists but is unused. `CalibrationRepository` supports creation, guided recalibration, and active-profile selection, but not general edits. Existing public catalog validation already defines the required preset limits and exact-share rules.

The selected product behavior is **local-first with bootstrap import**: Git supplies the first usable catalog, the user can copy it into a local library with one tap, and subsequent create/edit/delete operations affect only IndexedDB. Public Git remains available as a read-only reference/fallback.

## Goals / Non-Goals

**Goals:**

- Persistent local preset CRUD with stable IDs and existing validation.
- Local library authoritative after its first successful creation/import, including when empty or when Git fails.
- Direct calibration field editing without replacing guided recalibration.
- Failed loads/writes fail truthfully and never appear successful or overwrite unknown local data.
- No device command or private-data upload caused by local editing.

**Non-Goals:**

- No public preset schema changes, per-step duration overrides, timing-engine changes, or automatic sync.
- No redesign of the current balloon/Dr. Greenthumb interface.

## Decisions

### 1. Add a dedicated local preset repository

Create `preset-store.js` using `LOCAL_KEYS.localPresets` and the existing IndexedDB helpers. Its stored value is the existing catalog shape: `{ schemaVersion: 1, presets: [] }`.

- `load()` returns `null` when no library exists; an empty catalog is a valid existing library.
- Stored catalogs are normalized and validated before use.
- Create generates a stable ID with `crypto.randomUUID()` by default; update preserves the ID and creation identity is not applicable because public presets have no timestamps.
- Update/delete/import build and validate a complete candidate catalog, await `writeValue`, and only then replace in-memory state.
- Existing limits remain: five presets, 1–12 steps, 1–80-character names, 40–230 °C, positive shares no greater than 100, exactly 100.00% total, and valid unique IDs.
- The repository has no fetch, diagnostics, or BLE dependency.

### 2. Make initialization local-first and failure-independent

Load Git bootstrap and local data independently. If a local library loaded successfully, it becomes `state.catalog` regardless of Git availability. Otherwise use a successfully loaded Git catalog as `state.catalog` and label the source as bootstrap.

A Git failure is non-fatal when local data exists. A local-load failure is surfaced and local creation/import is disabled so the app cannot overwrite an unreadable existing library; a valid Git catalog may still be used read-only. The public catalog can be shown in a read-only reference section without becoming the active local library.

After initialization, import, selection, or deletion, reconcile `settings.lastPresetId` and `state.selectedPresetId` to a preset in the active catalog, falling back to its first preset or `null`.

### 3. Add explicit local preset editing

The Presets view shows the active source, local/bootstrap status, and existing schedule previews. Bootstrap mode offers **Copy Git to local** and local creation. Local mode offers create, edit, delete with confirmation, and a read-only Git reference when available.

The editor uses the existing preset/step model: name, temperature, and share percent for 1–12 steps. It does not expose duration overrides. The UI validates required values before repository validation, disables editing when `timingEditLocked()` or pending calibration save is true, and leaves actuator control untouched.

### 4. Separate direct calibration editing from guided recalibration

Add `CalibrationRepository.updateProfile(profileId, fields)` for name, nominal capacity, reference temperature, and `fullFillMs`. It preserves `id` and `createdAt`, sets `updatedAt`, validates the complete candidate profile and state, awaits persistence, then replaces in-memory state. Existing create/recalibrate/select methods remain compatible; their persistence is also made candidate-based so failed writes do not leave false in-memory success.

Each calibration card gains **Edit details**, opening a local form with full-fill time in seconds converted to exact integer milliseconds. **Recalibrate** continues to start the existing guided BLE workflow. Direct editing is locked during active/stopping/unknown preset or calibration workflows, Start/Manual review, Manual commands, and pending calibration saves. Saving refreshes the active profile and every schedule preview without sending target, heater, or pump commands.

## Risks / Trade-offs

| Risk | Mitigation |
| --- | --- |
| Git outage prevents app startup | Load sources independently; local catalog remains authoritative |
| Local read failure is overwritten by import | Disable local creation/import and show the storage error |
| Failed write appears saved | Persist candidate before assigning repository/app state |
| Deleting selected preset leaves stale settings | Reconcile selection and persist fallback or `null` |
| Editing during a run changes reviewed timing | Lock all editors and revalidate on submit |
| Private data leaks | IndexedDB only; no diagnostic fields, fetch uploads, or public schema changes |
| Manual full-fill entry is mistaken for measurement | Label it as an estimate and retain guided recalibration |

## Migration Plan

Existing installations have no `localPresets` value, so they initially see the same Git bootstrap catalog and schedules. No automatic copy occurs; the user explicitly creates/imports the local library. Existing calibration records require no migration. Older app versions ignore the new local-preset key but cannot edit the new UI; rolling back does not delete local data.

## Verification Strategy

- Unit-test local preset load/create/update/delete/import, stable IDs, empty-library behavior, all limits, exact shares, reloads, and failed-write atomicity.
- Unit-test direct calibration updates, preserved identity/timestamps, every editable field, validation, active schedule inputs, reloads, and failed-write atomicity.
- Add mocked app tests for bootstrap import, CRUD, selection fallback, reload persistence, Git failure with local data, local-load failure, editor locking, validation, preview refresh, and zero actuator writes/network uploads.
- Run the full Node.js suite, syntax checks, import/query resolution, version-sync idempotence, diff checks, and strict OpenSpec validation. Leave supervised Mac and iPhone/Bluefy acceptance unchecked until observed.
