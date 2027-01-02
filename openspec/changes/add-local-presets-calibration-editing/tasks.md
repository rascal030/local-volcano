# Tasks

## 1. Specification and repositories

- [x] 1.1 Finalize the local-first bootstrap-import design and requirements without changing the public preset schema or timing model.
- [x] 1.2 Add `preset-store.js` with validated IndexedDB load/create/update/delete/import, stable IDs, empty-library semantics, and persist-before-memory updates; cover limits, exact shares, reloads, and failed writes in `tests/preset-store.test.mjs`.
- [x] 1.3 Add atomic `CalibrationRepository.updateProfile()` and candidate-based existing mutations; cover every editable field, preserved identity/timestamps, validation, reloads, and failed writes in `tests/calibration-store.test.mjs`.

## 2. Local-first app workflows

- [x] 2.1 Load Git and local catalogs independently, make an existing local library authoritative, preserve read-only Git reference/fallback, and surface source/load failures without overwriting local data.
- [x] 2.2 Add one-tap bootstrap import plus local preset create/edit/delete UI, stable selection reconciliation, validation, delete confirmation, responsive styling, and schedule-preview refresh.
- [x] 2.3 Add direct calibration detail editing separate from guided recalibration, including exact full-fill milliseconds and immediate schedule-preview refresh.
- [x] 2.4 Lock all local editors during active/stopping/unknown workflows, Start/Manual review, Manual commands, and pending calibration saves; revalidate on submit and send no actuator commands.

## 3. Regression tests and documentation

- [x] 3.1 Add mocked app coverage for import, CRUD, persistence, selection fallback, source failures, validation, locking, preview updates, and zero private-data uploads/actuator writes.
- [x] 3.2 Update README feature, privacy, project-layout, and supervised-acceptance documentation; add this change to the OpenSpec backlog.
- [x] 3.3 Run `npm test`, `npm run check`, strict OpenSpec validation, `git diff --check`, relative-import resolution, and two idempotent `npm run version:sync` checks; inspect the diff for private data.

## 4. Release and physical acceptance

- [x] 4.1 Bump 0.3.3 to 0.4.0 with `npm version --no-git-tag-version minor`, synchronize versioned URLs, open a ready PR, watch CI, merge, and verify the automated annotated tag and Pages assets.
- [ ] 4.2 Supervised Mac and iPhone/Bluefy acceptance: import bootstrap, create/rename/edit/delete and reload local presets, edit every calibration field and verify previews, test Git/local storage failures where safely reproducible, confirm editors lock during workflows, and verify no heater/pump/target command results from editing. Record observations locally; do not mark complete from mocks.
