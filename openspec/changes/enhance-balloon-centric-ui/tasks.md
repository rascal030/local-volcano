# Tasks

## 1. Balloon-fill visualization

- [x] 1.1 Create `fill-progress.js` with pure `createFillProgress` view model (target ratio, clamping, step states, temperature colors) and `renderBalloonSvg` / `renderStepTimeline` / `renderPresetTimelineBar` renderers.
- [x] 1.2 Redesign `renderRunView` around balloon hero: idle state shows dimmed balloon + setup card; active state replaces setup with live-fill balloon + step timeline + secondary metrics.
- [x] 1.3 Wire `updateLiveRegions` to update SVG fill rect and percentage text without full re-render, using `querySelectorAll` for mock-DOM compatibility.
- [x] 1.4 Add CSS for balloon hero, step timeline segments (completed/filling/heating/paused/upcoming), and secondary metrics grid.

## 2. Haptic feedback

- [x] 2.1 Create `haptics.js` with `HAPTIC_PATTERNS`, `isHapticSupported()`, and `createHaptics()` factory with enable/disable and pattern playback.
- [x] 2.2 Add `hapticFeedbackEnabled` to `DEFAULT_SETTINGS`, validation, and `SettingsRepository.setHapticFeedbackEnabled`.
- [x] 2.3 Wire haptic patterns to `handleAction` (tap/confirm/stop), `handleRunnerUpdate` (complete/stopped/aborted/unknown/stepComplete), `handleError` (error), and connect/disconnect events.
- [x] 2.4 Add haptic toggle switch to Device → Settings with CSS-only toggle and feature-detection disable state.

## 3. Preset step timeline

- [x] 3.1 Add `renderPresetTimelineBar` to `fill-progress.js` producing proportional temperature-colored segments.
- [x] 3.2 Integrate timeline bar into `renderPresetsView` preset cards between header and step list.
- [x] 3.3 Add CSS for preset timeline bar and labels.

## 4. Connection experience

- [x] 4.1 Add `CONNECTING_MESSAGES` array (20 entries) and `startConnectingMessages`/`stopConnectingMessages` with 2200ms rotation interval.
- [x] 4.2 Wire start/stop into `connect()` lifecycle (start on begin, stop on success/failure/finally).
- [x] 4.3 Add `.connecting` class to connection pill with pulsing dot and spinning ring CSS animations.
- [x] 4.4 Add `prefers-reduced-motion` overrides for all new animations.

## 5. Deflation compensation demotion

- [x] 5.1 Replace `renderTimingSettings` section card with compact `<details>` element showing summary line and expandable form.
- [x] 5.2 Add CSS for `.timing-details` / `.timing-summary` with disclosure triangle rotation.
- [x] 5.3 Remove overfill warning callout from default timing view (retained in start-review modal).

## 6. Tests and verification

- [x] 6.1 Update `tests/settings-store.test.mjs` for new `hapticFeedbackEnabled` field in all object equality assertions.
- [x] 6.2 Update `tests/app-smoke.test.mjs` text expectations ("Fill your balloon") and settings object equality.
- [x] 6.3 Update `tests/app-recovery.test.mjs` to remove timing-input-during-run assertion (replaced by balloon hero).
- [x] 6.4 Run `npm test` (110/110 pass), `npm run check`, `git diff --check`.
- [x] 6.5 Run `OPENSPEC_TELEMETRY=0 npx --yes @fission-ai/openspec validate --strict --all` (10/10 pass).

## 7. Documentation and release

- [x] 7.1 Bump version to 0.3.0 and run `npm run version:sync`.
- [x] 7.2 Create `ui-preview.html` static preview page showing all new components with mock data.
- [ ] 7.3 Update README.md with new UI description and connection message documentation.
- [ ] 7.4 Supervised on-device acceptance: verify balloon fill tracks actual pump activity, haptic patterns fire on physical device, connection messages display correctly on Bluefy.
