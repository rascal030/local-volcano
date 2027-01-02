# Proposal

## Why

Presets currently come only from the public Git catalog, so a phone cannot create, rename, edit, or delete its own recipes. Calibration values can only be created or changed through a guided BLE session, even when the user already knows the correct values. Both kinds of private data should be editable locally without manual files or public commits.

## What Changes

- Add an IndexedDB-backed local preset library supporting create, rename, step editing, deletion, and reload persistence with the existing catalog limits.
- Use the public Git catalog only as the initial bootstrap and as a read-only reference/fallback. Offer one-tap copy into the local library; once a local library exists, it remains authoritative even if Git is unavailable.
- Add direct editing of calibration name, nominal capacity, reference temperature, and full-fill milliseconds while preserving guided recalibration as a separate workflow.
- Validate candidate data and await IndexedDB persistence before reporting success or replacing in-memory state. Reconcile the selected preset after import or deletion and refresh all schedule previews after edits.
- Lock local data editing during active, stopping, unknown, or reviewed workflows and Manual commands. Editing local data never sends BLE commands or uploads private content.

## Capabilities

### New Capabilities

- `local-preset-library`: Local-first preset persistence, editing, bootstrap import, and source-failure behavior.
- `calibration-profile-editing`: Direct validated calibration edits alongside guided recalibration.

## Impact

- Affected files: `app.js`, `styles.css`, `calibration-store.js`, new `preset-store.js`, `package.json`, `version.js`, synchronized production URLs, tests, README, and these OpenSpec artifacts.
- Public `presets.json` and its schema remain unchanged. No backend, analytics, runtime dependency, BLE protocol, or actuator timing changes.
- Release version moves from 0.3.3 to 0.4.0 (minor: backward-compatible features).

## Safety and Privacy

Local presets and calibration edits remain in origin-scoped IndexedDB and are excluded from diagnostics, analytics, Git, and uploads. Editors are unavailable while device workflows are active or uncertain. Direct calibration entry is an estimate, not a measured volume; guided calibration retains its existing Stop, confirmation, and physical-verification safeguards.

## Non-Goals

- No per-step duration overrides, total-time editor, cloud sync, automatic Git commits, or automatic export.
- No measured-flow/volume claim and no change to calibration/share-based timing plus deflation compensation.
- No automatic deletion of the public bootstrap catalog and no physical acceptance inferred from mocked tests.
