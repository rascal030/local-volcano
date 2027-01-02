# Design

## Context

The existing Run view (`renderRunView` in `app.js`) displayed temperature metrics first, then a card containing preset/profile selectors, a prominent deflation-compensation section, a schedule list, and a generic CSS progress bar. The balloon-fill use case was visually tertiary.

## Decisions

### 1. Balloon SVG hero as the primary Run view element

A new `fill-progress.js` module provides a pure view model (`createFillProgress`) and SVG renderer (`renderBalloonSvg`). The balloon is an ellipse with a clip-path fill that rises from bottom to top proportional to `elapsedMs / totalDurationMs`. The fill color matches the current step's temperature color.

- **Idle state**: Balloon at 0%, dimmed (`.balloon-hero-idle { opacity: 0.5 }`), setup card visible below.
- **Active state**: Balloon fills in real-time, setup card replaced by the hero. Secondary metrics row shows current temp, target temp, and step X/Y.
- **Live updates**: `updateLiveRegions` updates the SVG `rect` y/height attributes and percentage text without full re-render, using `querySelectorAll` (not `querySelector`) for mock-DOM compatibility.

### 2. Segmented step timeline

`renderStepTimeline` produces a flexbox row of segments, each with `flex-grow` proportional to the step's share. States map from runner snapshot:

| Runner state | Segment state | Visual |
|---|---|---|
| filling | `filling` | Solid color, pulsing animation |
| heating/transition | `heating` | Diagonal stripes |
| stopping/stopped/aborted/unknown | `paused` | Dimmed |
| past steps | `completed` | Full color |
| future steps | `upcoming` | 35% opacity |

Temperature color uses a linear RGB interpolation from `rgb(56,189,248)` (40°C, blue) to `rgb(251,113,133)` (230°C, red).

### 3. Haptic feedback module

`haptics.js` wraps `navigator.vibrate` with named patterns and feature detection. Patterns are defined as `HAPTIC_PATTERNS` (e.g., `stop: [40, 20, 40, 20, 80]`). The module is instantiated in app state and wired to:

- `handleAction`: tap on navigation/selection, confirm on modal confirmations, stop on off/stop actions
- `handleRunnerUpdate`: complete/stopped/aborted/unknown/stepComplete on state transitions
- `handleError`: error pattern on any error
- `connect`/`handleUnexpectedDisconnect`: connect/disconnect patterns

Settings persistence adds `hapticFeedbackEnabled: boolean` (default `true`) to `DEFAULT_SETTINGS`, validated in `validateSettings`, with a `setHapticFeedbackEnabled` repository method. Toggle UI is a CSS-only switch in Device → Settings.

### 4. Connection experience

`CONNECTING_MESSAGES` array (20 entries) rotates every 2200ms via `startConnectingMessages`/`stopConnectingMessages`, called from `connect()` and cleared on success/failure/finally. The connection pill gets a `.connecting` class triggering a pulsing dot and spinning ring via CSS animations. All animations respect `prefers-reduced-motion`.

### 5. Deflation compensation demotion

`renderTimingSettings` changed from a `<section class="timing-settings">` card to a `<details class="timing-details">` element. The summary line shows `Top-up: 0.5s/step · +2.5s total` with an Adjust badge. The form is hidden until expanded. The overfill warning callout was removed from the default view (still present in the start-review modal).

## Risks / Trade-offs

| Risk | Mitigation |
|---|---|
| SVG live updates miss mock-DOM `querySelector` | Use `querySelectorAll` which the test mock supports |
| Vibration API unavailable on iOS Safari | Feature-detect; toggle disabled with explanation when unsupported |
| Balloon fill implies measured volume | Label as "% of target"; liters only shown when profile has target metadata |
| Connection messages seen as unprofessional | Keep tone light but relevant; all messages reference BLE/Volcano domain |

## Verification Strategy

- Unit: settings validation with new `hapticFeedbackEnabled` field.
- Smoke: updated text expectations ("Fill your balloon" vs "Ready when you are"), settings object equality with new field.
- Recovery: removed assertion for timing input during active run (now replaced by balloon hero).
- All 110 tests pass; `npm run check` clean; `git diff --check` clean.
