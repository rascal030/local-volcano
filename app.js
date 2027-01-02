import { CalibrationSession } from "./calibration.js?v=0.4.0";
import { CalibrationRepository } from "./calibration-store.js?v=0.4.0";
import { BleDiagnostics } from "./ble-diagnostics.js?v=0.4.0";
import { canPollIdleStatus, createConnectionHealth, isHealthyForStart, reduceConnectionHealth } from "./connection-health.js?v=0.4.0";
import { VolcanoControl } from "./control.js?v=0.4.0";
import { PresetRunner } from "./execution.js?v=0.4.0";
import { GitPresetSource, PRESET_LIMITS, calculatePresetSchedule } from "./presets.js?v=0.4.0";
import { PresetRepository } from "./preset-store.js?v=0.4.0";
import { APP_VERSION } from "./version.js?v=0.4.0";
import { DEFAULT_SETTINGS, SETTING_LIMITS } from "./settings.js?v=0.4.0";
import { SettingsRepository } from "./settings-store.js?v=0.4.0";
import { DeviceRepository } from "./device-store.js?v=0.4.0";
import { VolcanoReadonlyClient } from "./volcano-ble.js?v=0.4.0";
import { assertNoFault } from "./temperature.js?v=0.4.0";
import { createHaptics, isHapticSupported } from "./haptics.js?v=0.4.0";
import { createFillProgress, renderBalloonSvg, renderStepTimeline, renderPresetTimelineBar } from "./fill-progress.js?v=0.4.0";

const byId = id => document.getElementById(id);
const IDLE_STATUS_POLL_MS = 2000;

const CONNECTING_MESSAGES = [
  "Consulting the Volcano spirits…",
  "Warming up the Bluetooth hamsters…",
  "Asking the Volcano nicely…",
  "Teaching Bluetooth to speak Volcano…",
  "Bribing the BLE gods…",
  "Convincing the pump it's not alone…",
  "Polishing the balloon…",
  "Downloading more RAM for Bluetooth…",
  "Warming up the heater coils (metaphorically)…",
  "Negotiating with the GATT layer…",
  "Asking the device who it thinks it is…",
  "Syncing vibes with the vaporizer…",
  "Performing a Bluetooth handshake…",
  "Tickling the radio waves…",
  "Convincing iOS to share its toys…",
  "Reading the Volcano's diary…",
  "Waking up the BLE gremlins…",
  "Asking Bluefy for a favor…",
  "Charming the Bluetooth antenna…",
  "Summoning the connection kraken…"
];

let connectingMessageIndex = 0;
let connectingMessageTimer = null;

function startConnectingMessages() {
  stopConnectingMessages();
  connectingMessageIndex = Math.floor(Math.random() * CONNECTING_MESSAGES.length);
  state.message = CONNECTING_MESSAGES[connectingMessageIndex];
  connectingMessageTimer = setInterval(() => {
    connectingMessageIndex = (connectingMessageIndex + 1) % CONNECTING_MESSAGES.length;
    state.message = CONNECTING_MESSAGES[connectingMessageIndex];
    const banner = byId("global-message");
    if (banner && state.connecting) banner.textContent = state.message;
  }, 2200);
}

function stopConnectingMessages() {
  if (connectingMessageTimer) {
    clearInterval(connectingMessageTimer);
    connectingMessageTimer = null;
  }
}
const state = {
  view: "run",
  catalog: [],
  bootstrapCatalog: null,
  presetSource: "bootstrap",
  presetRepository: new PresetRepository(),
  presetStoreError: null,
  bootstrapError: null,
  presetDraft: null,
  presetDeleteId: null,
  selectedPresetId: null,
  repository: new CalibrationRepository(),
  settingsRepository: new SettingsRepository(),
  settings: { ...DEFAULT_SETTINGS },
  deviceRepository: new DeviceRepository(),
  savedDevice: null,
  metadataError: null,
  autoConnectStatus: "idle",
  autoConnectAttempted: false,
  confirmForgetDevice: false,
  calibrationState: { profiles: [], activeProfileId: null },
  client: null,
  control: null,
  runner: null,
  runnerSnapshot: null,
  calibrationSession: null,
  calibrationSnapshot: null,
  calibrationDraft: null,
  calibrationEditId: null,
  pendingCalibration: null,
  pendingStart: null,
  pendingManualCommand: null,
  manualCommandRunning: false,
  manualTargetC: null,
  connected: false,
  connecting: false,
  connectionAttemptCounter: 0,
  activeAttemptId: null,
  idlePollAttemptId: null,
  connectionHealth: createConnectionHealth(),
  lastConfirmedSession: null,
  diagnostics: null,
  diagnosticReport: null,
  confirmClearDiagnostics: false,
  diagnosticsError: null,
  identity: {},
  live: { currentTemperature: null, targetTemperature: null, status: null, notificationStatus: null },
  message: "Loading local workspace…",
  error: null,
  toastTimer: null,
  haptics: null,
  runSetupCollapsed: false
};

state.haptics = createHaptics({ enabled: state.settings.hapticFeedbackEnabled });

state.diagnostics = new BleDiagnostics({
  redactions: () => [
    state.identity.serialNumber,
    state.savedDevice?.serialNumber,
    state.savedDevice?.name,
    ...state.calibrationState.profiles.map(profile => profile.name)
  ].filter(Boolean)
});

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

function formatDuration(milliseconds) {
  if (milliseconds === null || milliseconds === undefined || !Number.isFinite(milliseconds)) {
    return "—";
  }
  const totalTenths = Math.round(milliseconds / 100);
  const minutes = Math.floor(totalTenths / 600);
  const seconds = (totalTenths - minutes * 600) / 10;
  const secondsLabel = Number.isInteger(seconds) ? seconds.toFixed(0) : seconds.toFixed(1);
  return minutes > 0 ? `${minutes}m ${secondsLabel}s` : `${secondsLabel} s`;
}

function formatTemperature(value) {
  return value === null || value === undefined ? "—" : `${value.toFixed(1)} °C`;
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function formatTimestamp(value) {
  return value === null || value === undefined ? "—" : formatDate(new Date(value).toISOString());
}

function dispatchHealth(event) {
  const previous = state.connectionHealth;
  state.connectionHealth = reduceConnectionHealth(previous, event);
  return previous !== state.connectionHealth;
}

function healthLabel() {
  return {
    connecting: "Connecting…",
    healthy: "Volcano connected",
    uncertain: "Connection uncertain",
    disconnected: "Disconnected"
  }[state.connectionHealth.status];
}

function activeActuators(status) {
  return Boolean(status?.prjstat1 && (status.prjstat1.heaterRequested || status.prjstat1.pumpRequested || status.prjstat1.pumpEnabled));
}

function latestStatus() {
  return state.live.notificationStatus ?? state.live.status;
}

function publishCompleteStatus(status) {
  if (!status?.complete) return;
  state.live.status = status;
  state.live.currentTemperature = status.currentTemperature;
  state.live.targetTemperature = status.targetTemperature;
  const notificationAt = state.live.notificationStatus?.notificationAt;
  if (notificationAt !== undefined && (status.capturedAt === undefined || status.capturedAt > notificationAt)) {
    state.live.notificationStatus = null;
  }
}

function hasStatusFault(status) {
  return Boolean(status?.prjstat1?.heaterFault || status?.prjstat1?.commonFault || status?.prjstat1?.pumpFault || status?.prjstat2?.fault);
}

function statusBlocksStart(status) {
  return hasStatusFault(status) || Boolean(status?.prjstat2?.serviceMode);
}

function hasFreshCompleteStatus() {
  return isHealthyForStart(state.connectionHealth) && state.live.status?.complete === true;
}

function manualStatusLabel() {
  if (!hasFreshCompleteStatus()) return "Stale or incomplete";
  return state.live.notificationStatus ? "Polled + notifications" : "Complete status";
}

function deviceStatusSource() {
  if (state.connectionHealth.status !== "healthy") return "Last-known values; connection is not healthy";
  if (!state.live.status?.complete) return state.live.notificationStatus ? "Notification only; complete poll required" : "No complete status received";
  return state.live.notificationStatus ? "Complete poll with newer notifications" : "Complete polled status";
}

function sequenceWorkflowActive() {
  const runnerState = state.runner?.state ?? state.runnerSnapshot?.state;
  const calibrationState = state.calibrationSession?.state ?? state.calibrationSnapshot?.state;
  return Boolean(
    state.runner?.active ||
    state.calibrationSession?.active ||
    ["stopping", "unknown"].includes(runnerState) ||
    ["stopping", "unknown"].includes(calibrationState)
  );
}

function manualReady({ ignorePendingReview = false } = {}) {
  return Boolean(
    state.connected &&
    state.control &&
    !state.connecting &&
    hasFreshCompleteStatus() &&
    !sequenceWorkflowActive() &&
    !state.pendingStart &&
    !state.pendingCalibration &&
    !state.manualCommandRunning &&
    (ignorePendingReview || !state.pendingManualCommand)
  );
}

async function flushDiagnostics() {
  try {
    await state.diagnostics.flush();
    state.diagnosticsError = null;
  } catch (error) {
    state.diagnosticsError = error instanceof Error ? error.message : String(error);
  }
}

function hexStatus(status) {
  return status?.raw === undefined ? "—" : `0x${status.raw.toString(16).padStart(4, "0")}`;
}

function selectedPreset() {
  return state.catalog.find(preset => preset.id === state.selectedPresetId) ?? null;
}

function activeProfile() {
  return state.calibrationState.profiles.find(profile => profile.id === state.calibrationState.activeProfileId) ?? null;
}

async function reconcilePresetSelection(preferredId = state.selectedPresetId, { persist = true } = {}) {
  const nextId = state.catalog.find(preset => preset.id === preferredId)?.id ?? state.catalog[0]?.id ?? null;
  state.selectedPresetId = nextId;
  if (persist && state.settings.lastPresetId !== nextId) {
    state.settings = await state.settingsRepository.setLastPreset(nextId);
  }
  return nextId;
}

function numericFormValue(data, key) {
  const raw = String(data.get(key) ?? "").trim();
  return raw === "" ? Number.NaN : Number(raw);
}

function presetDraftFromForm(form) {
  const data = new FormData(form);
  return {
    id: state.presetDraft?.id ?? null,
    name: String(data.get("name") ?? "").trim(),
    steps: (state.presetDraft?.steps ?? []).map((step, index) => ({
      temperatureC: numericFormValue(data, `temperature-${index}`),
      sharePercent: numericFormValue(data, `share-${index}`)
    }))
  };
}

function calibrationDetailsFromForm(form) {
  const data = new FormData(form);
  const rawSeconds = String(data.get("fullFillSeconds") ?? "").trim();
  const seconds = Number(rawSeconds);
  const exactMs = seconds * 1000;
  const fullFillMs = Math.round(exactMs);
  if (rawSeconds === "" || !Number.isFinite(seconds) || exactMs <= 0 || Math.abs(exactMs - fullFillMs) > 0.000001) {
    throw new Error("Full-fill time must be a positive number of seconds in whole-millisecond increments.");
  }
  return {
    name: String(data.get("name") ?? "").trim(),
    nominalCapacityMl: numericFormValue(data, "capacity"),
    referenceTemperatureC: numericFormValue(data, "referenceTemperature"),
    fullFillMs
  };
}

function evenlyDistributedShares(count) {
  const baseBasisPoints = Math.floor(10000 / count);
  const remainder = 10000 % count;
  return Array.from({ length: count }, (_, index) => (baseBasisPoints + (index < remainder ? 1 : 0)) / 100);
}

function currentSchedule() {
  const preset = selectedPreset();
  const profile = activeProfile();
  if (!preset || !profile) return null;
  try {
    return calculatePresetSchedule(preset, profile.fullFillMs, {
      deflationCompensationMs: state.settings.deflationCompensationMs
    });
  } catch {
    return null;
  }
}

function presetStartReady({ ignorePendingReview = false } = {}) {
  return Boolean(
    state.connected &&
    state.control &&
    !state.connecting &&
    hasFreshCompleteStatus() &&
    selectedPreset() &&
    activeProfile() &&
    currentSchedule() &&
    !sequenceWorkflowActive() &&
    !state.pendingCalibration &&
    !state.pendingManualCommand &&
    !state.manualCommandRunning &&
    (ignorePendingReview || !state.pendingStart) &&
    !activeActuators(latestStatus()) &&
    !statusBlocksStart(latestStatus())
  );
}

function calibrationStartReady() {
  return Boolean(
    state.connected &&
    state.control &&
    !state.connecting &&
    hasFreshCompleteStatus() &&
    !sequenceWorkflowActive() &&
    !state.pendingStart &&
    !state.pendingManualCommand &&
    !state.pendingCalibration &&
    !state.manualCommandRunning &&
    !activeActuators(latestStatus()) &&
    !statusBlocksStart(latestStatus())
  );
}

function timingEditLocked() {
  return Boolean(state.pendingStart) || Boolean(state.pendingManualCommand) || state.manualCommandRunning || sequenceWorkflowActive() || Boolean(state.pendingCalibration);
}

function assertLocalDataEditReady() {
  if (timingEditLocked()) {
    throw new Error("Local edits are locked during active or uncertain workflows, Start/Manual review, Manual commands, and pending calibration saves.");
  }
}

function showToast(message) {
  const toast = byId("toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}

function handleError(error) {
  const message = error instanceof Error ? error.message : String(error);
  if (state.activeAttemptId !== null && /BLE|Bluetooth|GATT|timed out|not confirmed|connection/i.test(message)) {
    dispatchHealth({ type: "command-failure", attemptId: state.activeAttemptId, error: message });
    state.diagnostics.record({
      stage: "app.error",
      operation: "routine",
      outcome: "error",
      visibility: document.hidden ? "hidden" : "visible",
      errorName: error?.name ?? "Error",
      errorMessage: message,
      errorCode: error?.code ?? null
    });
    flushDiagnostics();
  }
  state.error = message;
  state.haptics?.play("error");
  render();
  showToast(state.error);
}

function renderHeader() {
  const health = state.connectionHealth;
  const appVersion = byId("app-version");
  if (appVersion) appVersion.textContent = `App v${APP_VERSION}`;
  const pill = byId("connection-pill");
  pill.classList.toggle("connected", health.status === "healthy");
  pill.classList.toggle("warning", health.status === "uncertain");
  pill.classList.toggle("connecting", state.connecting);
  byId("connection-label").textContent = healthLabel();
  const connectButton = byId("connect-button");
  connectButton.textContent = state.connecting ? "Wait…" : state.connected ? "Disconnect" : "Connect";
  connectButton.disabled = state.connecting;
  const globalStop = byId("global-stop-button");
  const stopping = state.runner?.state === "stopping" || state.calibrationSession?.state === "stopping";
  const activeStop = state.runner?.active || state.calibrationSession?.active;
  const deviceActive = activeActuators(latestStatus()) || activeActuators(state.lastConfirmedSession?.live?.notificationStatus ?? state.lastConfirmedSession?.live?.status);
  const needsStop = activeStop || stopping || state.manualCommandRunning || deviceActive || health.status === "uncertain" || Boolean(state.lastConfirmedSession) || state.runner?.state === "unknown" || state.calibrationSession?.state === "unknown";
  globalStop.hidden = !needsStop;
  globalStop.disabled = stopping || state.connecting;
  globalStop.textContent = stopping ? "Stopping…" : state.control ? "Stop" : "Recovery";
  document.querySelectorAll("[data-action='navigate']").forEach(button => {
    button.classList.toggle("active", button.dataset.view === state.view);
  });
  const banner = byId("global-message");
  banner.textContent = state.error ?? state.message;
  banner.classList.toggle("error", Boolean(state.error));
  banner.classList.toggle("warning", !state.error && (health.status === "uncertain" || Boolean(state.metadataError)));
  banner.classList.toggle("success", !state.error && state.message.includes("saved"));
}

function optionItems(items, selectedId, valueKey, labelKey) {
  return items.map(item => `<option value="${escapeHtml(item[valueKey])}" ${item[valueKey] === selectedId ? "selected" : ""}>${escapeHtml(item[labelKey])}</option>`).join("");
}

function renderSchedule(schedule) {
  const snapshot = state.runnerSnapshot;
  return `<ol class="schedule-list">${schedule.steps.map(step => {
    const active = snapshot?.active && snapshot.stepIndex === step.index;
    const complete = snapshot?.state === "complete" || (snapshot && step.index < snapshot.stepIndex);
    return `<li class="schedule-item ${active ? "active" : ""} ${complete ? "complete" : ""}">
      <span class="step-number">${step.index + 1}</span>
      <span><span class="step-temp">${step.temperatureC} °C</span><br><span class="muted">${step.sharePercent.toFixed(2)}% calibrated base</span></span>
      <span class="step-meta">${formatDuration(step.durationMs)}<br><span class="timing-breakdown">${formatDuration(step.baseDurationMs)} base + ${formatDuration(step.compensationMs)} top-up</span><br>${formatDuration(step.startMs)} – ${formatDuration(step.endMs)}</span>
    </li>`;
  }).join("")}</ol>`;
}

function runnerStateLabel(snapshot) {
  if (!snapshot) return "";
  const current = state.live.currentTemperature ?? snapshot.currentTemperature;
  const target = state.live.targetTemperature ?? snapshot.targetTemperature;
  switch (snapshot.state) {
    case "heating":
      return current !== null && target !== null
        ? `Preparing growth medium: ${formatTemperature(current)} → ${formatTemperature(target)}`
        : "Warming up the growth chamber…";
    case "transition":
      return current !== null && target !== null
        ? `Adjusting climate: ${formatTemperature(current)} → ${formatTemperature(target)}`
        : "Adjusting the climate…";
    case "filling":
      return `Cultivating step ${(snapshot.stepIndex ?? 0) + 1} of ${currentSchedule()?.steps.length ?? "?"}…`;
    case "stopping": return "Halting experiment…";
    case "stopped": return "Experiment halted";
    case "aborted": return "Experiment aborted — verify device";
    case "unknown": return "Specimen status unknown — verify device";
    case "complete": return "Specimen fully grown!";
    default: return snapshot.message ?? "";
  }
}

function renderRunProgress(snapshot) {
  const schedule = currentSchedule();
  const profile = activeProfile();
  const progress = createFillProgress({ schedule, snapshot, profile });
  const stateLabel = runnerStateLabel(snapshot);

  return `<div class="balloon-hero">
    ${renderBalloonSvg(progress, { size: 170, interactive: true, action: "stop-run", currentTemp: state.live.currentTemperature, targetTemp: state.live.targetTemperature })}
    <p class="balloon-hero-state" id="run-state-message">${escapeHtml(stateLabel)}</p>
    <p class="balloon-hero-time" id="run-progress-text">${formatDuration(snapshot.elapsedMs)} / ${formatDuration(snapshot.totalDurationMs)}</p>
    ${renderStepTimeline(progress.steps)}
    ${snapshot.error ? `<p class="callout callout-danger">${escapeHtml(snapshot.error)}</p>` : ""}
    <div class="button-row"><button class="button button-stop" data-action="stop-run" type="button">Halt experiment</button></div>
  </div>`;
}

function renderBalloonHeroIdle() {
  const schedule = currentSchedule();
  const preset = selectedPreset();
  const profile = activeProfile();
  const canStart = presetStartReady();
  const fakeSnapshot = { elapsedMs: 0, totalDurationMs: schedule?.totalDurationMs ?? 0, state: "idle", stepIndex: 0 };
  const progress = createFillProgress({ schedule, snapshot: fakeSnapshot, profile });

  return `<div class="balloon-hero balloon-hero-idle">
    ${renderBalloonSvg(progress, { size: 150, interactive: canStart, action: canStart ? "request-start" : "", currentTemp: state.live.currentTemperature, targetTemp: state.live.targetTemperature })}
    <p class="balloon-hero-label">${preset && profile ? `Specimen ready · ${escapeHtml(preset.name)}` : "Select a preset and calibration to begin"}</p>
    ${schedule ? renderStepTimeline(progress.steps, { showLabels: true }) : ""}
  </div>`;
}

function renderRecoveryContext() {
  const health = state.connectionHealth;
  if (health.status === "healthy" && !state.lastConfirmedSession) return "";
  const session = state.lastConfirmedSession;
  const snapshot = session?.runner ?? session?.calibration;
  const message = snapshot
    ? `Last confirmed ${snapshot.state} at ${formatTimestamp(session.capturedAt)}. Current device state is unknown; progress and temperatures are stale. Verify the heater and pump physically.`
    : health.error ?? "Connection is not healthy. Refresh the status or reconnect before starting.";
  return `<p class="callout callout-warning" id="recovery-context">${escapeHtml(message)}</p>`;
}

function renderTimingSettings(schedule) {
  const locked = timingEditLocked();
  const compensationMs = state.settings.deflationCompensationMs;
  const stepCount = schedule?.steps.length ?? selectedPreset()?.steps.length ?? 0;
  const totalCompensationMs = compensationMs * stepCount;
  const minSeconds = SETTING_LIMITS.minDeflationCompensationMs / 1000;
  const maxSeconds = SETTING_LIMITS.maxDeflationCompensationMs / 1000;
  return `<details class="timing-details">
    <summary class="timing-summary">
      <span class="muted">Top-up: <strong>${formatDuration(compensationMs)}</strong>/step${stepCount ? ` · +${formatDuration(totalCompensationMs)} total` : ""}</span>
      <span class="badge badge-neutral" style="font-size:0.6rem">${locked ? "Locked" : "Adjust"}</span>
    </summary>
    <form id="timing-settings-form" class="timing-form" style="margin-top:0.75rem">
      <label class="field">Extra pump time per step (seconds)<input class="input" name="deflationCompensationSeconds" type="number" min="${minSeconds}" max="${maxSeconds}" step="0.1" required value="${compensationMs / 1000}" ${locked ? "disabled" : ""}></label>
      <button class="button button-secondary button-compact" type="submit" ${locked ? "disabled" : ""}>Save</button>
    </form>
    ${locked ? `<p class="muted" style="font-size:0.72rem">Locked during active workflows.</p>` : ""}
  </details>`;
}

function renderRunView() {
  const preset = selectedPreset();
  const profile = activeProfile();
  const schedule = currentSchedule();
  const snapshot = state.runnerSnapshot;
  const canStart = presetStartReady();
  const isRunning = snapshot?.active || ["stopping", "unknown"].includes(snapshot?.state);
  const currentStep = schedule && snapshot ? schedule.steps[snapshot.stepIndex] : null;

  if (isRunning) {
    return `<div class="section-heading"><div><span class="eyebrow">Dr. Greenthumb's Laboratory</span><h2>Specimen expanding</h2><p>Keep the app open and your screen unlocked.</p></div><span class="badge">Local BLE</span></div>
      ${renderRecoveryContext()}
      ${renderRunProgress(snapshot)}
      <div class="run-secondary-metrics">
        <div class="metric"><span class="metric-label">Current</span><span class="metric-value" data-live="current-temperature">${formatTemperature(state.live.currentTemperature)}</span></div>
        <div class="metric"><span class="metric-label">Target</span><span class="metric-value" data-live="target-temperature">${formatTemperature(state.live.targetTemperature)}</span></div>
        <div class="metric"><span class="metric-label">Step</span><span class="metric-value">${currentStep ? `${snapshot.stepIndex + 1}/${schedule.steps.length}` : "—"}</span></div>
      </div>
      <p class="callout callout-warning">Backgrounding aborts the sequence. Stop commands can fail if Bluetooth drops; always verify the device physically.</p>`;
  }

  return `<div class="section-heading"><div><span class="eyebrow">Dr. Greenthumb's Laboratory</span><h2>The Growing Chamber</h2><p>Calibrated base plus local top-up; heat-up transitions are excluded.</p></div><span class="badge badge-neutral">Local BLE</span></div>
    ${renderRecoveryContext()}
    ${renderBalloonHeroIdle()}
    <div class="run-secondary-metrics">
      <div class="metric"><span class="metric-label">Current</span><span class="metric-value" data-live="current-temperature">${formatTemperature(state.live.currentTemperature)}</span></div>
      <div class="metric"><span class="metric-label">Target</span><span class="metric-value" data-live="target-temperature">${formatTemperature(state.live.targetTemperature)}</span></div>
      <div class="metric"><span class="metric-label">Est. time</span><span class="metric-value">${schedule ? formatDuration(schedule.totalDurationMs) : "—"}</span></div>
    </div>
    <section class="card run-setup-card ${state.runSetupCollapsed ? "collapsed" : ""}">
      <button class="run-setup-toggle" data-action="toggle-run-setup" type="button">Sequence setup</button>
      <div class="run-setup-body">
        <div class="form-grid" style="margin-top:1rem">
          <label class="field">Preset<select class="select" id="run-preset">${optionItems(state.catalog, state.selectedPresetId, "id", "name")}</select></label>
          <label class="field">Balloon calibration<select class="select" id="run-profile">${optionItems(state.calibrationState.profiles, state.calibrationState.activeProfileId, "id", "name")}</select></label>
        </div>
        ${renderTimingSettings(schedule)}
        ${activeActuators(latestStatus()) && !sequenceWorkflowActive() ? `<p class="callout callout-warning">A manually controlled heater or pump is active. Stop it and confirm both are off before starting a preset.</p>` : ""}
        ${!profile ? `<p class="callout callout-warning">Calibrate a balloon before running a preset. <button class="button button-secondary button-compact" data-action="navigate" data-view="calibrate" type="button">Open Calibrate</button></p>` : ""}
        ${schedule ? renderSchedule(schedule) : `<div class="empty-state">${state.catalog.length ? "Loading schedule…" : "No presets available."}</div>`}
      </div>
      <div class="button-row"><button class="button button-start" data-action="request-start" type="button" ${canStart ? "" : "disabled"}>Initiate growth sequence</button></div>
      ${snapshot?.error && !snapshot.active ? `<p class="callout callout-danger">${escapeHtml(snapshot.error)}</p>` : ""}
    </section>
    <p class="callout callout-warning">Keep this app open and your screen unlocked. Backgrounding aborts the sequence. Stop commands can fail if Bluetooth drops; always verify the device physically.</p>`;
}

function renderPresetEditor() {
  const draft = state.presetDraft;
  if (!draft) return "";
  const locked = timingEditLocked();
  const totalShare = draft.steps.reduce((total, step) => total + (Number.isFinite(step.sharePercent) ? step.sharePercent : 0), 0);
  return `<section class="card editor-card" id="preset-editor">
    <div class="card-header"><div><h2>${draft.id ? "Edit local preset" : "New local preset"}</h2><p class="muted">Timing stays calibration/share-based. Shares must be greater than 0 and total exactly 100.00%.</p></div><span class="badge badge-neutral">IndexedDB</span></div>
    <form id="preset-editor-form" class="form-grid">
      <fieldset class="editor-fields field-full" ${locked ? "disabled" : ""}>
        <label class="field">Preset name<input class="input" name="name" data-preset-field="name" required maxlength="${PRESET_LIMITS.maxNameLength}" value="${escapeHtml(draft.name)}" placeholder="e.g. Evening routine"></label>
        <div class="preset-step-editor">
          ${draft.steps.map((step, index) => `<div class="preset-step-editor-row">
            <span class="step-number">${index + 1}</span>
            <label class="field">Temperature (°C)<input class="input" name="temperature-${index}" data-preset-field="temperatureC" data-preset-index="${index}" type="number" min="${PRESET_LIMITS.minTemperatureC}" max="${PRESET_LIMITS.maxTemperatureC}" step="0.1" required value="${escapeHtml(step.temperatureC)}"></label>
            <label class="field">Share (%)<input class="input" name="share-${index}" data-preset-field="sharePercent" data-preset-index="${index}" type="number" min="0.01" max="100" step="0.01" required value="${escapeHtml(step.sharePercent)}"></label>
            <button class="button button-secondary button-compact" data-action="remove-preset-step" data-index="${index}" type="button" ${draft.steps.length === 1 ? "disabled" : ""}>Remove</button>
          </div>`).join("")}
        </div>
        <p class="share-total ${Math.abs(totalShare - 100) < 0.000001 ? "valid" : "invalid"}" id="preset-share-total">Total shares: ${totalShare.toFixed(2)}%</p>
        <div class="button-row"><button class="button button-secondary button-compact" data-action="add-preset-step" type="button" ${draft.steps.length >= PRESET_LIMITS.maxSteps ? "disabled" : ""}>Add step</button><button class="button button-secondary button-compact" data-action="distribute-preset-shares" type="button">Distribute evenly</button></div>
      </fieldset>
      ${locked ? `<p class="callout callout-warning field-full">Editing is locked until the active or uncertain workflow and any reviews/commands are cleared.</p>` : ""}
      <div class="button-row field-full"><button class="button button-primary" type="submit" ${locked ? "disabled" : ""}>Save local preset</button><button class="button button-secondary" data-action="cancel-preset-edit" type="button">Cancel</button></div>
    </form>
  </section>`;
}

function renderBootstrapReference() {
  if (state.presetSource !== "local" || !state.bootstrapCatalog) return "";
  return `<details class="card bootstrap-reference"><summary><strong>Public Git bootstrap reference</strong><span class="muted">Read-only; never overwrites this local library automatically</span></summary>
    <div class="reference-list">${state.bootstrapCatalog.map(preset => `<div><strong>${escapeHtml(preset.name)}</strong><span class="muted">${escapeHtml(preset.id)} · ${preset.steps.map(step => `${step.temperatureC} °C at ${step.sharePercent.toFixed(2)}%`).join(" → ")}</span></div>`).join("") || `<p class="muted">The public catalog is empty.</p>`}</div>
  </details>`;
}

function renderPresetsView() {
  const profile = activeProfile();
  const locked = timingEditLocked();
  const isLocal = state.presetSource === "local";
  const canCreate = !state.presetStoreError && !locked && !state.presetDraft && (!isLocal || state.catalog.length < PRESET_LIMITS.maxPresets);
  const canImport = Boolean(state.bootstrapCatalog) && !state.presetStoreError && !locked && (!isLocal || state.catalog.length === 0);
  return `<div class="section-heading"><div><span class="eyebrow">Specimen Library</span><h2>Growth Recipes</h2><p>${isLocal ? "Private local recipes. Create, rename, edit, and delete them in this browser." : "Read-only Git bootstrap. Copy it once or create a local recipe to start your private library."}</p></div><span class="badge badge-neutral">${state.catalog.length}/${PRESET_LIMITS.maxPresets} · ${isLocal ? "Local" : "Git bootstrap"}</span></div>
    ${state.presetStoreError ? `<p class="callout callout-danger">Local preset storage could not be loaded: ${escapeHtml(state.presetStoreError)} Local creation/import is disabled to protect existing data.</p>` : ""}
    ${state.bootstrapError ? `<p class="callout callout-warning">Git bootstrap unavailable: ${escapeHtml(state.bootstrapError)}${isLocal ? " Your local library is unaffected." : ""}</p>` : ""}
    ${locked ? `<p class="callout callout-warning">Local preset editing is locked during active or uncertain workflows, reviews, Manual commands, and pending calibration saves.</p>` : ""}
    <div class="button-row library-actions"><button class="button button-primary" data-action="new-preset" type="button" ${canCreate ? "" : "disabled"}>New local preset</button>${!isLocal || state.catalog.length === 0 ? `<button class="button button-secondary" data-action="import-bootstrap-presets" type="button" ${canImport ? "" : "disabled"}>${isLocal ? "Copy Git to empty library" : "Copy Git to local"}</button>` : ""}</div>
    ${renderPresetEditor()}
    <div class="preset-grid">${state.catalog.map(preset => {
      let duration = null;
      if (profile) {
        try { duration = calculatePresetSchedule(preset, profile.fullFillMs, { deflationCompensationMs: state.settings.deflationCompensationMs }).totalDurationMs; } catch {}
      }
      const confirmingDelete = state.presetDeleteId === preset.id;
      return `<article class="card preset-card ${preset.id === state.selectedPresetId ? "selected" : ""}">
        <div class="preset-card-header"><div><span class="eyebrow">${escapeHtml(preset.id)}</span><h3>${escapeHtml(preset.name)}</h3></div><span class="badge badge-neutral">${isLocal ? "Local" : "Git"}</span></div>
        ${renderPresetTimelineBar(preset)}
        <ol class="step-list">${preset.steps.map((step, index) => `<li class="step-item"><span class="step-number">${index + 1}</span><span class="step-temp">${step.temperatureC} °C</span><span class="step-meta">${step.sharePercent.toFixed(2)}%</span></li>`).join("")}</ol>
        <div class="run-summary"><span class="muted">Estimated active fill · includes ${formatDuration(state.settings.deflationCompensationMs)} top-up / step</span><strong>${duration === null ? "Calibrate for timing" : formatDuration(duration)}</strong></div>
        ${confirmingDelete ? `<p class="callout callout-warning">Delete “${escapeHtml(preset.name)}” from this browser? This cannot be undone.</p><div class="button-row"><button class="button button-danger" data-action="confirm-delete-preset" data-id="${escapeHtml(preset.id)}" type="button" ${locked ? "disabled" : ""}>Confirm delete</button><button class="button button-secondary" data-action="cancel-delete-preset" type="button">Cancel</button></div>` : `<div class="button-row"><button class="button button-secondary" data-action="use-preset" data-id="${escapeHtml(preset.id)}" type="button">Use this preset</button>${isLocal ? `<button class="button button-secondary" data-action="edit-preset" data-id="${escapeHtml(preset.id)}" type="button" ${locked ? "disabled" : ""}>Edit</button><button class="button button-danger" data-action="delete-preset" data-id="${escapeHtml(preset.id)}" type="button" ${locked ? "disabled" : ""}>Delete</button>` : ""}</div>`}
      </article>`;
    }).join("")}</div>
    ${state.catalog.length === 0 ? `<div class="card empty-state">${isLocal ? "Your local library is empty. Create a preset or copy the public Git reference." : "No valid bootstrap presets were loaded."}</div>` : ""}
    ${renderBootstrapReference()}`;
}

function renderCalibrationSession(snapshot) {
  return `<section class="card">
    <div class="card-header"><h2>Guided calibration</h2><span class="badge ${snapshot.state === "unknown" ? "badge-warning" : ""}">${escapeHtml(snapshot.state)}</span></div>
    <p class="run-state" id="calibration-state-message">${escapeHtml(snapshot.message)}</p>
    <div class="metrics-grid">
      <div class="metric"><span class="metric-label">Active fill time</span><span class="metric-value" id="calibration-elapsed">${formatDuration(snapshot.elapsedMs)}</span></div>
      <div class="metric"><span class="metric-label">Current temperature</span><span class="metric-value" data-live="current-temperature">${formatTemperature(snapshot.currentTemperature)}</span></div>
    </div>
    ${snapshot.error ? `<p class="callout callout-danger">${escapeHtml(snapshot.error)}</p>` : ""}
    <div class="button-row">
      ${snapshot.state === "ready" ? `<button class="button button-primary" data-action="start-filling" type="button">Start filling</button>` : ""}
      ${snapshot.state === "filling" ? `<button class="button button-primary" data-action="mark-full" type="button">Balloon full</button>` : ""}
      ${snapshot.active || ["stopping", "unknown"].includes(snapshot.state) ? `<button class="button button-danger" data-action="cancel-calibration" type="button">${snapshot.state === "unknown" ? "Retry stop" : "Cancel &amp; stop"}</button>` : ""}
    </div>
    <p class="callout callout-warning">The endpoint is manual. Calibration time is an estimate of balloon capacity, not a volume measurement.</p>
  </section>`;
}

function renderCalibrationEditor(profile) {
  if (state.calibrationEditId !== profile.id) return "";
  const locked = timingEditLocked();
  return `<form id="calibration-edit-form" class="form-grid calibration-editor" data-id="${escapeHtml(profile.id)}">
    <h3 class="field-full">Edit calibration details</h3>
    <p class="muted field-full">Direct entry is an estimate, not a new measurement. Saving changes local schedule previews only; it sends no BLE commands.</p>
    <label class="field field-full">Balloon name<input class="input" name="name" required maxlength="80" value="${escapeHtml(profile.name)}" ${locked ? "disabled" : ""}></label>
    <label class="field">Nominal capacity (mL)<input class="input" name="capacity" type="number" min="1" step="1" required value="${escapeHtml(profile.nominalCapacityMl)}" ${locked ? "disabled" : ""}></label>
    <label class="field">Reference temperature (°C)<input class="input" name="referenceTemperature" type="number" min="40" max="230" step="0.1" required value="${escapeHtml(profile.referenceTemperatureC)}" ${locked ? "disabled" : ""}></label>
    <label class="field field-full">Full-fill time (seconds)<input class="input" name="fullFillSeconds" type="number" min="0.001" step="0.001" required value="${escapeHtml(profile.fullFillMs / 1000)}" ${locked ? "disabled" : ""}></label>
    <div class="button-row field-full"><button class="button button-primary" type="submit" ${locked ? "disabled" : ""}>Save details locally</button><button class="button button-secondary" data-action="cancel-calibration-edit" type="button">Cancel</button></div>
  </form>`;
}

function renderCalibrateView() {
  const snapshot = state.calibrationSession?.snapshot() ?? state.calibrationSnapshot;
  const draft = state.calibrationDraft;
  const locked = timingEditLocked();
  const guidance = !state.connected
    ? "Connect the Volcano first. After connection, the app will heat to the reference temperature, wait for your fill command, then wait for “Balloon full”."
    : !hasFreshCompleteStatus()
      ? "Refresh status or reconnect before calibrating. Once ready, the app will heat to the reference temperature, wait for your fill command, then wait for “Balloon full”."
      : "The app will heat to the reference temperature, wait for your fill command, then wait for “Balloon full”.";
  return `<div class="section-heading"><div><span class="eyebrow">Specimen Preparation</span><h2>Culture Calibration</h2><p>Profiles save automatically in this browser. Edit known details directly or use guided recalibration when the balloon changes.</p></div><span class="badge">IndexedDB</span></div>
    ${locked ? `<p class="callout callout-warning">Calibration editing is locked during active or uncertain workflows, reviews, Manual commands, and pending calibration saves.</p>` : ""}
    ${state.pendingCalibration ? `<section class="card"><h2>Calibration measured</h2><p class="muted">The device stopped, but the local save needs attention.</p><p class="callout callout-warning">Measured active fill: ${formatDuration(state.pendingCalibration.fullFillMs)}</p><div class="button-row"><button class="button button-primary" data-action="save-pending-calibration" type="button">Save on this iPhone</button></div></section>` : ""}
    ${snapshot && (snapshot.active || ["ready", "stopping", "unknown", "aborted"].includes(snapshot.state)) ? renderCalibrationSession(snapshot) : ""}
    <div class="profile-grid">${state.calibrationState.profiles.map(profile => `<article class="card profile-card ${profile.id === state.calibrationState.activeProfileId ? "selected" : ""}">
      <div class="profile-row"><div><h3>${escapeHtml(profile.name)}</h3><p class="muted">${profile.nominalCapacityMl} mL · ${profile.referenceTemperatureC} °C reference</p></div>${profile.id === state.calibrationState.activeProfileId ? `<span class="badge">Active</span>` : ""}</div>
      <div class="run-summary"><span class="muted">Estimated full fill</span><strong>${formatDuration(profile.fullFillMs)}</strong></div>
      <p class="muted">Updated ${escapeHtml(formatDate(profile.updatedAt ?? profile.createdAt))}</p>
      ${renderCalibrationEditor(profile)}
      <div class="button-row"><button class="button button-secondary" data-action="select-profile" data-id="${escapeHtml(profile.id)}" type="button">Use profile</button><button class="button button-secondary" data-action="edit-profile" data-id="${escapeHtml(profile.id)}" type="button" ${locked ? "disabled" : ""}>Edit details</button><button class="button button-secondary" data-action="recalibrate-profile" data-id="${escapeHtml(profile.id)}" type="button" ${locked ? "disabled" : ""}>Recalibrate</button></div>
    </article>`).join("")}</div>
    ${state.calibrationState.profiles.length === 0 ? `<div class="card empty-state">No calibration profiles yet. Use the guided form below to create one.</div>` : ""}
    ${!snapshot?.active && !["stopping", "unknown"].includes(snapshot?.state) && !state.pendingCalibration ? `<section class="card">
      <div class="card-header"><div><h2>${draft?.id ? "Recalibrate balloon" : "New balloon profile"}</h2><p class="muted">Guided calibration saves the profile only after a confirmed measurement and stop.</p></div></div>
      <form id="calibration-form" class="form-grid">
        <label class="field field-full">Balloon name<input class="input" name="name" required maxlength="80" value="${escapeHtml(draft?.name ?? "")}" placeholder="e.g. 5 L easy valve" ${locked ? "disabled" : ""}></label>
        <label class="field">Nominal capacity (mL)<input class="input" name="capacity" type="number" min="1" step="1" required value="${escapeHtml(draft?.nominalCapacityMl ?? 5000)}" ${locked ? "disabled" : ""}></label>
        <label class="field">Reference temperature (°C)<input class="input" name="referenceTemperature" type="number" min="40" max="230" step="1" required value="${escapeHtml(draft?.referenceTemperatureC ?? 180)}" ${locked ? "disabled" : ""}></label>
        <div class="field-full"><button class="button button-primary" type="submit" ${!locked && calibrationStartReady() ? "" : "disabled"}>Heat for calibration</button></div>
      </form>
      ${activeActuators(latestStatus()) && !sequenceWorkflowActive() ? `<p class="callout callout-warning">Stop the manually controlled heater and pump before calibrating.</p>` : ""}
      <p class="callout">${escapeHtml(guidance)}</p>
    </section>` : ""}`;
}

function renderManualView() {
  const status = latestStatus();
  const ready = manualReady();
  const fresh = hasFreshCompleteStatus();
  const statusLabel = manualStatusLabel();
  const targetValue = state.manualTargetC ?? state.live.targetTemperature ?? 180;
  const unavailableReason = !state.connected
    ? "Connect with a fresh, healthy status to enable Manual controls."
    : sequenceWorkflowActive()
      ? "Stop the active preset or calibration before using Manual controls."
      : state.manualCommandRunning
        ? "Waiting for the current Manual command to be confirmed."
        : !hasFreshCompleteStatus()
          ? "Refresh status or reconnect before using Manual controls."
          : "";
  return `<div class="section-heading"><div><span class="eyebrow">Supervised direct control</span><h2>Manual control</h2><p>Direct target, heater, and pump commands with confirmed device status.</p></div><span class="badge badge-warning">Use with supervision</span></div>
    ${renderRecoveryContext()}
    <div class="metrics-grid">
      <div class="metric"><span class="metric-label">Current temperature</span><span class="metric-value" data-live="current-temperature">${formatTemperature(state.live.currentTemperature)}</span></div>
      <div class="metric"><span class="metric-label">Target temperature</span><span class="metric-value" data-live="target-temperature">${formatTemperature(state.live.targetTemperature)}</span></div>
    </div>
    <section class="card">
      <div class="card-header"><h2>Actuator status</h2><span class="badge ${fresh ? "badge-neutral" : "badge-warning"}" id="manual-status-source">${statusLabel}</span></div>
      <dl class="device-list">
        <dt>Heater requested</dt><dd id="heater-requested" data-live="heater-requested">${status?.prjstat1 ? (status.prjstat1.heaterRequested ? "Yes" : "No") : "—"}</dd>
        <dt>Pump requested</dt><dd id="manual-pump-requested" data-live="pump-requested">${status?.prjstat1 ? (status.prjstat1.pumpRequested ? "Yes" : "No") : "—"}</dd>
        <dt>Pump enabled</dt><dd id="pump-enabled" data-live="pump-enabled">${status?.prjstat1 ? (status.prjstat1.pumpEnabled ? "Yes" : "No") : "—"}</dd>
      </dl>
      ${unavailableReason ? `<p class="callout callout-warning">${escapeHtml(unavailableReason)}</p>` : ""}
      <div class="manual-control-grid">
        <section class="manual-control"><h3>Heater</h3><p class="muted">On requires review. Off is immediate from your explicit button press.</p><div class="button-row"><button class="button button-primary" data-action="manual-heater-on" type="button" ${ready ? "" : "disabled"}>Review heater on</button><button class="button button-danger" data-action="manual-heater-off" type="button" ${ready ? "" : "disabled"}>Heater off</button></div></section>
        <section class="manual-control"><h3>Pump</h3><p class="muted">On requires review. Off is immediate from your explicit button press.</p><div class="button-row"><button class="button button-primary" data-action="manual-pump-on" type="button" ${ready ? "" : "disabled"}>Review pump on</button><button class="button button-danger" data-action="manual-pump-off" type="button" ${ready ? "" : "disabled"}>Pump off</button></div></section>
      </div>
      <form id="manual-target-form" class="timing-form">
        <label class="field">Target temperature (°C)<input class="input" id="manual-target-input" name="targetTemperature" type="number" min="40" max="230" step="0.1" required value="${escapeHtml(targetValue)}" ${ready ? "" : "disabled"}></label>
        <button class="button button-primary" type="submit" ${ready ? "" : "disabled"}>Review target</button>
      </form>
      <p class="callout callout-warning">Manual commands can heat the Volcano or overfill the balloon. Hiding the app attempts to stop manual actuators, but Bluetooth delivery is not guaranteed. Never restart automatically; verify the heater and pump physically after any failure.</p>
    </section>`;
}

function renderConnectionHealth() {
  const health = state.connectionHealth;
  return `<section class="card" id="connection-health-card">
    <div class="card-header"><h2>Connection health</h2><span class="badge ${health.status === "healthy" ? "badge-neutral" : "badge-warning"}">${escapeHtml(healthLabel())}</span></div>
    <p class="muted">Last fresh status: ${escapeHtml(formatTimestamp(health.lastFreshStatusAt))}<br>Last transport activity: ${escapeHtml(formatTimestamp(health.lastTransportAt))}</p>
    ${health.error ? `<p class="callout callout-warning">${escapeHtml(health.error)}</p>` : ""}
    ${renderRecoveryContext()}
    <div class="button-row"><button class="button button-secondary" data-action="refresh-status" type="button" ${state.control && !state.connecting ? "" : "disabled"}>Refresh status</button></div>
  </section>`;
}

function renderDiagnostics() {
  return `<section class="card" id="diagnostics-card">
    <div class="card-header"><h2>BLE diagnostics</h2><span class="badge badge-neutral">${state.diagnostics.snapshot().length} events</span></div>
    <p class="muted">Sanitized events stay in this browser. Copying uses your clipboard only after you tap; nothing is uploaded automatically.</p>
    ${state.diagnosticsError ? `<p class="callout callout-danger">Diagnostic storage: ${escapeHtml(state.diagnosticsError)}</p>` : ""}
    <div class="button-row"><button class="button button-secondary" data-action="copy-diagnostics" type="button">Copy report</button><button class="button button-secondary" data-action="clear-diagnostics" type="button">Clear diagnostics</button></div>
    ${state.confirmClearDiagnostics ? `<p class="callout callout-warning">Clear all local diagnostic events?<div class="button-row"><button class="button button-danger" data-action="confirm-clear-diagnostics" type="button">Confirm clear</button><button class="button button-secondary" data-action="cancel-clear-diagnostics" type="button">Cancel</button></div></p>` : ""}
    ${state.diagnosticReport ? `<p class="callout callout-warning">Automatic copy was unavailable or denied. Select and copy the report manually; nothing was uploaded.</p><label class="field field-full">Manual copy fallback<textarea class="input diagnostic-report" id="diagnostic-report" readonly rows="12">${escapeHtml(state.diagnosticReport)}</textarea></label>` : ""}
  </section>`;
}

function autoConnectLabel() {
  return {
    idle: state.savedDevice ? "Ready on next landing when supported" : "Not attempted",
    checking: "Looking for saved Volcano…",
    connecting: "Reconnecting…",
    connected: "Last attempt: automatic success",
    unsupported: "Unsupported; use manual Connect",
    unavailable: "Unavailable; use manual Connect",
    failed: "Failed; use manual Connect"
  }[state.autoConnectStatus] ?? "Unknown";
}

function renderSavedDevice() {
  const device = state.savedDevice;
  if (!device && state.autoConnectStatus === "idle" && !state.metadataError) return "";
  return `<section class="card" id="saved-device-card">
    <div class="card-header"><h2>Last Volcano &amp; auto-reconnect</h2><span class="badge badge-neutral">Local only</span></div>
    <p class="muted">${escapeHtml(autoConnectLabel())}</p>
    ${state.metadataError ? `<p class="callout callout-warning">${escapeHtml(state.metadataError)}</p>` : ""}
    ${device ? `<dl class="device-list">
      <dt>Device name</dt><dd>${escapeHtml(device.name ?? "—")}</dd>
      <dt>Device ID</dt><dd>${escapeHtml(device.deviceId)}</dd>
      <dt>Model</dt><dd>${escapeHtml(device.model ?? "—")}</dd>
      <dt>Serial</dt><dd>${escapeHtml(device.serialNumber ?? "—")}</dd>
      <dt>Firmware</dt><dd>${escapeHtml(device.firmware ?? "—")}</dd>
      <dt>BLE firmware</dt><dd>${escapeHtml(device.bleFirmware ?? "—")}</dd>
      <dt>Last connected</dt><dd>${escapeHtml(formatDate(device.lastConnectedAt))}</dd>
    </dl>
    <div class="button-row"><button class="button button-secondary" data-action="forget-device" type="button">Forget saved metadata</button></div>
    ${state.confirmForgetDevice ? `<p class="callout callout-warning">Clear saved device metadata and disable automatic reconnect? This does not disconnect the current device or clear presets, calibration, compensation, or diagnostics.<div class="button-row"><button class="button button-danger" data-action="confirm-forget-device" type="button">Confirm Forget</button><button class="button button-secondary" data-action="cancel-forget-device" type="button">Cancel</button></div></p>` : ""}` : `<p class="muted">No saved Volcano metadata.</p>`}
  </section>`;
}

function renderDeviceView() {
  const status = latestStatus();
  const fault = hasStatusFault(status);
  const statusSource = deviceStatusSource();
  return `<div class="section-heading"><div><span class="eyebrow">Direct connection</span><h2>Device &amp; privacy</h2><p>Identity and status are read locally over Bluetooth Low Energy.</p></div><span class="badge ${fault ? "badge-warning" : "badge-neutral"}">${fault ? "Fault indicated" : "No fault indicated"}</span></div>
    <section class="card"><div class="card-header"><h2>Volcano Hybrid</h2><button class="button button-secondary button-compact" data-action="toggle-connection" type="button">${state.connected ? "Disconnect" : "Connect"}</button></div>
      <p class="muted" id="device-status-source">Status source: ${escapeHtml(statusSource)}</p>
      <dl class="device-list">
        <dt>App version</dt><dd>v${APP_VERSION}</dd>
        <dt>Model</dt><dd>${escapeHtml(state.identity.model ?? "—")}</dd>
        <dt>Serial</dt><dd>${escapeHtml(state.identity.serialNumber ?? "—")}</dd>
        <dt>Firmware</dt><dd>${escapeHtml(state.identity.firmware ?? "—")}</dd>
        <dt>BLE firmware</dt><dd>${escapeHtml(state.identity.bleFirmware ?? "—")}</dd>
        <dt>Current</dt><dd data-live="current-temperature">${formatTemperature(state.live.currentTemperature)}</dd>
        <dt>Target</dt><dd data-live="target-temperature">${formatTemperature(state.live.targetTemperature)}</dd>
        <dt>Heater requested</dt><dd id="heater-requested" data-live="heater-requested">${status?.prjstat1 ? (status.prjstat1.heaterRequested ? "Yes" : "No") : "—"}</dd>
        <dt>Pump enabled</dt><dd id="pump-enabled" data-live="pump-enabled">${status?.prjstat1 ? (status.prjstat1.pumpEnabled ? "Yes" : "No") : "—"}</dd>
        <dt>PRJSTAT1</dt><dd>${hexStatus(status?.prjstat1)}</dd>
        <dt>PRJSTAT2</dt><dd>${hexStatus(status?.prjstat2)}</dd>
      </dl>
    </section>
    ${renderSavedDevice()}
    ${renderConnectionHealth()}
    <section class="card" id="settings-card">
      <div class="card-header"><h2>Settings</h2><span class="badge badge-neutral">Local only</span></div>
      <div class="settings-toggle-row">
        <div class="settings-toggle-label">
          <strong>Haptic feedback</strong>
          <span>${isHapticSupported() ? "Vibration on key actions and alerts" : "Not supported on this device"}</span>
        </div>
        <label class="toggle-switch">
          <input type="checkbox" data-action="toggle-haptics" ${state.settings.hapticFeedbackEnabled ? "checked" : ""} ${isHapticSupported() ? "" : "disabled"}>
          <span class="toggle-switch-slider"></span>
        </label>
      </div>
    </section>
    ${renderDiagnostics()}
    <section class="card"><h2>Privacy boundary</h2><p class="muted">The app downloads static code and bootstrap presets only. Calibration, selected profiles, serial number, device status, and diagnostics are not sent to GitHub or any analytics service. IndexedDB is specific to this browser and website origin.</p><p class="callout callout-warning">Actuator commands are sent only after you explicitly start calibration, a preset, a reviewed Manual command, an immediate Manual off action, or Stop. Firmware updates and PRJSTAT writes are not implemented.</p></section>`;
}

function render() {
  renderHeader();
  const templates = {
    run: renderRunView,
    presets: renderPresetsView,
    calibrate: renderCalibrateView,
    manual: renderManualView,
    device: renderDeviceView
  };
  byId("main-content").innerHTML = templates[state.view]();
  updateLiveRegions();
}

function updateLiveRegions() {
  const runner = state.runner?.snapshot() ?? state.runnerSnapshot;
  if (runner) state.runnerSnapshot = runner;
  const calibration = state.calibrationSession?.snapshot() ?? state.calibrationSnapshot;
  if (calibration) state.calibrationSnapshot = calibration;
  const current = state.live.currentTemperature ?? runner?.currentTemperature ?? calibration?.currentTemperature;
  const target = state.live.targetTemperature ?? runner?.targetTemperature ?? calibration?.targetTemperature;
  document.querySelectorAll("[data-live='current-temperature']").forEach(element => { element.textContent = formatTemperature(current); });
  document.querySelectorAll("[data-live='target-temperature']").forEach(element => { element.textContent = formatTemperature(target); });
  document.querySelectorAll("[data-live]").forEach(element => element.classList.toggle("stale", !hasFreshCompleteStatus()));
  const status = latestStatus();
  const manualStatus = byId("manual-status-source");
  if (manualStatus) {
    const fresh = hasFreshCompleteStatus();
    manualStatus.textContent = manualStatusLabel();
    manualStatus.classList.toggle("badge-neutral", fresh);
    manualStatus.classList.toggle("badge-warning", !fresh);
  }
  const deviceStatus = byId("device-status-source");
  if (deviceStatus) deviceStatus.textContent = `Status source: ${deviceStatusSource()}`;
  const heater = byId("heater-requested");
  if (heater && status?.prjstat1) heater.textContent = status.prjstat1.heaterRequested ? "Yes" : "No";
  const pump = byId("pump-enabled");
  if (pump && status?.prjstat1) pump.textContent = status.prjstat1.pumpEnabled ? "Yes" : "No";
  const pumpRequested = byId("manual-pump-requested");
  if (pumpRequested && status?.prjstat1) pumpRequested.textContent = status.prjstat1.pumpRequested ? "Yes" : "No";
  const runMessage = byId("run-state-message");
  if (runMessage && runner) runMessage.textContent = runnerStateLabel(runner);
  const progressText = byId("run-progress-text");
  if (progressText && runner) progressText.textContent = `${formatDuration(runner.elapsedMs)} / ${formatDuration(runner.totalDurationMs)}`;
  const balloonFills = document.querySelectorAll(".balloon-fill-rect");
  if (balloonFills.length > 0 && runner && runner.totalDurationMs > 0) {
    const schedule = currentSchedule();
    const profile = activeProfile();
    const progress = createFillProgress({ schedule, snapshot: runner, profile });
    const size = 170;
    const H = size * 1.7;
    const balloonTop = H * 0.06;
    const balloonBottom = H * 0.70;
    const balloonH = balloonBottom - balloonTop;
    const fillY = balloonBottom - (balloonH * progress.targetRatio);
    balloonFills.forEach(fill => {
      fill.setAttribute("y", String(fillY));
      fill.setAttribute("height", String(balloonBottom - fillY + 5));
    });
    document.querySelectorAll(".balloon-percent-text").forEach(text => {
      text.textContent = `${progress.displayPercent}%`;
    });
    const current = state.live.currentTemperature ?? runner.currentTemperature;
    const target = state.live.targetTemperature ?? runner.targetTemperature;
    document.querySelectorAll(".base-temp-current").forEach(text => {
      if (current !== null && current !== undefined) text.textContent = `${current.toFixed(0)}°`;
    });
    document.querySelectorAll(".base-temp-target").forEach(text => {
      if (target !== null && target !== undefined) text.textContent = `→ ${target.toFixed(0)}°`;
    });
  }
  const calibrationElapsed = byId("calibration-elapsed");
  if (calibrationElapsed && calibration) calibrationElapsed.textContent = formatDuration(calibration.elapsedMs);
  const calibrationMessage = byId("calibration-state-message");
  if (calibrationMessage && calibration) calibrationMessage.textContent = calibration.message;
}

function handleRunnerUpdate(snapshot, attemptId) {
  if (attemptId !== state.activeAttemptId) return;
  const previous = state.runnerSnapshot;
  state.runnerSnapshot = snapshot;
  state.live.currentTemperature = snapshot.currentTemperature;
  state.live.targetTemperature = snapshot.targetTemperature;
  if (snapshot.status?.complete) publishCompleteStatus(snapshot.status);
  if (previous && previous.state !== snapshot.state) {
    if (snapshot.state === "complete") state.haptics.play("complete");
    else if (snapshot.state === "stopped" || snapshot.state === "aborted") state.haptics.play("stop");
    else if (snapshot.state === "unknown") state.haptics.play("error");
    else if (previous.stepIndex !== snapshot.stepIndex) state.haptics.play("stepComplete");
  }
  if (!previous || previous.state !== snapshot.state || previous.stepIndex !== snapshot.stepIndex) {
    render();
  } else {
    updateLiveRegions();
  }
}

function handleCalibrationUpdate(snapshot, attemptId) {
  if (attemptId !== state.activeAttemptId) return;
  const previous = state.calibrationSnapshot;
  state.calibrationSnapshot = snapshot;
  state.live.currentTemperature = snapshot.currentTemperature;
  state.live.targetTemperature = snapshot.targetTemperature;
  if (snapshot.status?.complete) publishCompleteStatus(snapshot.status);
  if (!previous || previous.state !== snapshot.state) {
    render();
  } else {
    updateLiveRegions();
  }
}

function handleTransportActivity(attemptId) {
  if (attemptId !== state.activeAttemptId) return;
  dispatchHealth({ type: "transport-activity", attemptId, timestamp: Date.now() });
}

function handleHealthEvent(event, attemptId) {
  if (attemptId !== state.activeAttemptId) return;
  let changed = false;
  if (event.type === "uncertain") {
    changed = dispatchHealth({
      type: "command-failure",
      attemptId,
      error: event.error?.message ?? "BLE operation failed; device state is uncertain."
    });
  } else if (event.type === "invalidated") {
    changed = dispatchHealth({
      type: "disconnect",
      attemptId,
      error: "Bluetooth connection was invalidated; current device state is unknown."
    });
  }
  if (changed) render();
}

function refreshCalibrationState() {
  state.calibrationState = state.repository.snapshot();
}

async function persistConnectionDefaults(client) {
  const device = client.device;
  const [deviceSave, presetSave] = await Promise.allSettled([
    state.deviceRepository.save({
      schemaVersion: 1,
      deviceId: device?.id ?? "",
      name: device?.name ?? null,
      model: state.identity.model ?? null,
      serialNumber: state.identity.serialNumber ?? null,
      firmware: state.identity.firmware ?? null,
      bleFirmware: state.identity.bleFirmware ?? null,
      lastConnectedAt: new Date().toISOString()
    }),
    state.selectedPresetId
      ? state.settingsRepository.setLastPreset(state.selectedPresetId)
      : Promise.resolve(state.settings)
  ]);
  if (deviceSave.status === "fulfilled") state.savedDevice = deviceSave.value;
  if (presetSave.status === "fulfilled") state.settings = presetSave.value;
  const failures = [deviceSave, presetSave].filter(result => result.status === "rejected");
  state.metadataError = failures.length > 0
    ? "Connected, but the newest local defaults could not be saved. An older saved device may be used for automatic reconnect."
    : null;
}

function detachConnection({ preserveLastConfirmed = false } = {}) {
  if (preserveLastConfirmed) {
    state.lastConfirmedSession = {
      capturedAt: new Date().toISOString(),
      runner: state.runnerSnapshot ? structuredClone(state.runnerSnapshot) : null,
      calibration: state.calibrationSnapshot ? structuredClone(state.calibrationSnapshot) : null,
      live: structuredClone(state.live)
    };
  }
  const runner = state.runner;
  const calibration = state.calibrationSession;
  closeActionModal();
  state.manualCommandRunning = false;
  state.activeAttemptId = null;
  state.idlePollAttemptId = null;
  if (!preserveLastConfirmed) {
    runner?.reset();
    calibration?.reset();
  }
  state.client = null;
  state.control = null;
  state.runner = null;
  state.runnerSnapshot = null;
  state.calibrationSession = null;
  state.calibrationSnapshot = null;
  state.connected = false;
  state.connecting = false;
  state.identity = {};
  if (!preserveLastConfirmed) {
    state.live = { currentTemperature: null, targetTemperature: null, status: null, notificationStatus: null };
    state.lastConfirmedSession = null;
  }
}

function handleUnexpectedDisconnect(attemptId) {
  if (attemptId !== state.activeAttemptId) return;
  const message = "Bluetooth disconnected. Last confirmed values are stale; verify the heater and pump physically.";
  dispatchHealth({ type: "disconnect", attemptId, error: message });
  detachConnection({ preserveLastConfirmed: true });
  state.error = message;
  state.message = message;
  state.haptics.play("disconnect");
  render();
  flushDiagnostics();
}

async function stopActiveSessions() {
  if (state.pendingManualCommand) closeActionModal();
  const runnerStopAttempted = Boolean(state.runner && !["idle", "complete", "stopped", "aborted"].includes(state.runner.state));
  const calibrationStopAttempted = Boolean(state.calibrationSession && !["idle", "complete", "aborted"].includes(state.calibrationSession.state));
  if (runnerStopAttempted) {
    await state.runner.stop();
  }
  if (calibrationStopAttempted) {
    await state.calibrationSession.cancel();
  }
  if (state.control && !runnerStopAttempted && !calibrationStopAttempted) {
    const status = await state.control.stop();
    publishCompleteStatus(status);
    if (state.activeAttemptId !== null) {
      dispatchHealth({ type: "fresh-status", attemptId: state.activeAttemptId, timestamp: Date.now() });
    }
    state.message = state.connectionHealth.tainted
      ? "Stop was confirmed in the last read. Reconnect before starting again and verify the device physically."
      : "Heater and pump are stopped.";
  }
  if (!state.control && (state.lastConfirmedSession || state.connectionHealth.tainted)) {
    throw new Error("Bluetooth is unavailable. Verify the heater and pump physically, then reconnect for guided recovery.");
  }
  if (state.runner?.state === "unknown" || state.calibrationSession?.state === "unknown") {
    throw new Error("Stop was not confirmed. Verify the Volcano physically before disconnecting or starting again.");
  }
  state.error = null;
}

async function connect({ device: providedDevice = null, automatic = false } = {}) {
  if (state.connecting || state.connected) return false;
  const attemptId = ++state.connectionAttemptCounter;
  state.activeAttemptId = attemptId;
  state.connecting = true;
  if (automatic) state.autoConnectStatus = "connecting";
  else if (["connecting", "connected"].includes(state.autoConnectStatus)) state.autoConnectStatus = "idle";
  state.error = null;
  state.message = automatic ? "Reconnecting to the saved Volcano…" : "Opening the Bluetooth device chooser…";
  startConnectingMessages();
  state.diagnosticReport = null;
  dispatchHealth({ type: "connect-start", attemptId });
  state.diagnostics.record({
    generation: attemptId,
    stage: automatic ? "connect.request.auto" : "connect.request",
    operation: "system",
    outcome: "started",
    visibility: document.hidden ? "hidden" : "visible"
  });
  render();
  let client;
  try {
    client = new VolcanoReadonlyClient({
      diagnostics: state.diagnostics,
      initialGeneration: attemptId - 1,
      onIdentity: identity => {
        if (attemptId !== state.activeAttemptId) return;
        state.identity = identity;
        render();
      },
      onTemperature: value => {
        if (attemptId !== state.activeAttemptId) return;
        state.live.currentTemperature = value;
        handleTransportActivity(attemptId);
        updateLiveRegions();
      },
      onTargetTemperature: value => {
        if (attemptId !== state.activeAttemptId) return;
        state.live.targetTemperature = value;
        handleTransportActivity(attemptId);
        updateLiveRegions();
      },
      onStatus: status => {
        if (attemptId !== state.activeAttemptId) return;
        const previous = latestStatus();
        const previousActive = activeActuators(previous);
        const previousStartBlocked = statusBlocksStart(previous);
        state.live.notificationStatus = {
          prjstat1: status.prjstat1 ?? previous?.prjstat1 ?? null,
          prjstat2: status.prjstat2 ?? previous?.prjstat2 ?? null,
          notificationAt: Date.now()
        };
        handleTransportActivity(attemptId);
        const current = latestStatus();
        if (previousActive !== activeActuators(current) || previousStartBlocked !== statusBlocksStart(current) || state.view === "device") {
          render();
        } else {
          updateLiveRegions();
        }
      },
      onHealthEvent: event => handleHealthEvent(event, attemptId),
      onTransportActivity: () => handleTransportActivity(attemptId),
      onDisconnect: () => handleUnexpectedDisconnect(attemptId)
    });
    state.client = client;
    await client.connect({ device: providedDevice });
    if (attemptId !== state.activeAttemptId) {
      await client.disconnect();
      return false;
    }
    state.control = new VolcanoControl(client.getControlServices());
    state.runner = new PresetRunner({
      control: state.control,
      onUpdate: snapshot => handleRunnerUpdate(snapshot, attemptId)
    });
    state.runnerSnapshot = state.runner.snapshot();
    const status = await state.control.readStatus();
    if (attemptId !== state.activeAttemptId) return false;
    publishCompleteStatus(status);
    state.connected = true;
    stopConnectingMessages();
    state.haptics.play("connect");
    dispatchHealth({ type: "connect-success", attemptId, timestamp: Date.now() });
    state.diagnostics.record({ generation: attemptId, stage: "connect", operation: "system", outcome: "success" });
    state.lastConfirmedSession = null;
    await persistConnectionDefaults(client);
    if (automatic) state.autoConnectStatus = "connected";
    state.message = state.metadataError ?? (automatic
      ? "The Volcano remembers you! Nothing was turned on — it's just happy to see you."
      : "Connected! Your Volcano is ready when you are.");
    return true;
  } catch (error) {
    state.diagnostics.record({
      generation: attemptId,
      stage: "connect",
      operation: "system",
      outcome: "error",
      errorName: error?.name ?? "Error",
      errorMessage: error?.message ?? String(error),
      errorCode: error?.code ?? null
    });
    if (attemptId === state.activeAttemptId) {
      const eventType = state.connectionHealth.status === "connecting" ? "connect-failure" : "disconnect";
      stopConnectingMessages();
      detachConnection({ preserveLastConfirmed: false });
      dispatchHealth({ type: eventType, attemptId, error: error.message });
      state.error = error.message;
      state.haptics.play("error");
      if (automatic) state.autoConnectStatus = "failed";
    }
    if (client) await client.disconnect().catch(() => {});
    return false;
  } finally {
    if (attemptId === state.connectionAttemptCounter) {
      state.connecting = false;
      stopConnectingMessages();
      render();
    }
    await flushDiagnostics();
  }
}

async function attemptAutoConnect() {
  if (state.autoConnectAttempted) return;
  state.autoConnectAttempted = true;
  const saved = state.savedDevice;
  if (!saved || document.hidden) return;
  if (typeof navigator.bluetooth?.getDevices !== "function") {
    state.autoConnectStatus = "unsupported";
    state.message = "This browser can't do auto-reconnect. Tap Connect and introduce yourself manually.";
    render();
    return;
  }

  state.autoConnectStatus = "checking";
  state.message = "Looking for your Volcano… it's probably hiding behind the toaster.";
  render();
  try {
    const devices = await navigator.bluetooth.getDevices();
    const device = devices.find(candidate => candidate.id === saved.deviceId);
    if (!device) {
      state.autoConnectStatus = "unavailable";
      state.message = "Your Volcano is playing hard to get. Tap Connect to find it manually.";
      state.diagnostics.record({ stage: "auto-connect", operation: "system", outcome: "unavailable" });
      render();
      await flushDiagnostics();
      return;
    }
    const connected = await connect({ device, automatic: true });
    if (!connected && state.autoConnectStatus === "connecting") {
      state.autoConnectStatus = "unavailable";
    }
  } catch (error) {
    state.autoConnectStatus = "unavailable";
    state.error = null;
    state.message = "Auto-reconnect ghosted us. Tap Connect to try manually.";
    state.diagnostics.record({
      stage: "auto-connect",
      operation: "system",
      outcome: "unavailable",
      errorName: error?.name ?? "Error",
      errorMessage: error?.message ?? String(error),
      errorCode: error?.code ?? null
    });
    render();
    await flushDiagnostics();
  }
}

async function forgetSavedDevice() {
  await state.deviceRepository.clear();
  state.savedDevice = null;
  state.autoConnectStatus = "idle";
  state.autoConnectAttempted = true;
  state.confirmForgetDevice = false;
  state.metadataError = null;
  state.error = null;
  state.message = "We've forgotten your Volcano. It pretends not to know you now. Current connection unaffected.";
  render();
}

async function disconnect() {
  if (state.connecting) return;
  state.connecting = true;
  state.error = null;
  render();
  try {
    await stopActiveSessions();
    const client = state.client;
    detachConnection({ preserveLastConfirmed: false });
    if (client) await client.disconnect();
    dispatchHealth({ type: "reset" });
    state.message = "Disconnected. The Volcano will miss you.";
  } catch (error) {
    state.error = error instanceof Error ? error.message : String(error);
  } finally {
    state.connecting = false;
    render();
    await flushDiagnostics();
  }
}

async function startCalibration(draft) {
  if (activeActuators(latestStatus()) && !sequenceWorkflowActive()) {
    throw new Error("Stop the manually controlled heater and pump before calibrating.");
  }
  if (!calibrationStartReady()) {
    throw new Error("Connect with a fresh, healthy status and stop any active preset, calibration, or Manual command before calibrating.");
  }
  const attemptId = state.activeAttemptId;
  state.calibrationDraft = draft;
  state.error = null;
  state.calibrationSession = new CalibrationSession({
    control: state.control,
    onUpdate: snapshot => handleCalibrationUpdate(snapshot, attemptId)
  });
  state.calibrationSnapshot = state.calibrationSession.snapshot();
  render();
  await state.calibrationSession.start(draft.referenceTemperatureC);
}

async function savePendingCalibration() {
  const pending = state.pendingCalibration;
  if (!pending) return;
  const { draft, fullFillMs } = pending;
  if (draft.id) {
    await state.repository.recalibrate(draft.id, fullFillMs);
  } else {
    await state.repository.createProfile({
      name: draft.name,
      nominalCapacityMl: draft.nominalCapacityMl,
      referenceTemperatureC: draft.referenceTemperatureC,
      fullFillMs
    });
  }
  refreshCalibrationState();
  state.pendingCalibration = null;
  state.calibrationSession = null;
  state.calibrationSnapshot = null;
  state.calibrationDraft = null;
  state.error = null;
  state.message = "Calibration saved! It lives here now, rent-free.";
  render();
  showToast("Calibration saved locally");
}

async function completeCalibration() {
  const session = state.calibrationSession;
  if (!session) return;
  const result = await session.markFull();
  state.pendingCalibration = { draft: state.calibrationDraft, fullFillMs: result.fullFillMs };
  await savePendingCalibration();
}

async function saveTimingSettings(form) {
  if (timingEditLocked()) {
    throw new Error("Timing edits are locked during Start or Manual review, Manual commands, execution, calibration, or uncertain device state.");
  }
  const data = new FormData(form);
  const raw = String(data.get("deflationCompensationSeconds") ?? "").trim();
  const seconds = Number(raw);
  const exactMs = seconds * 1000;
  const compensationMs = Math.round(exactMs);
  if (raw === "" || !Number.isFinite(seconds) || exactMs < SETTING_LIMITS.minDeflationCompensationMs || exactMs > SETTING_LIMITS.maxDeflationCompensationMs || Math.abs(exactMs - compensationMs) > 0.000001) {
    throw new Error(`Enter extra pump time from ${SETTING_LIMITS.minDeflationCompensationMs / 1000} to ${SETTING_LIMITS.maxDeflationCompensationMs / 1000} seconds in whole-millisecond increments.`);
  }
  state.settings = await state.settingsRepository.setDeflationCompensation(compensationMs);
  state.error = null;
  state.message = "Timing setting saved! Your top-up preference is safe with us.";
  render();
  showToast("Timing setting saved locally");
}

function setConfirmAction(action, label) {
  const button = byId("confirm-action-button");
  button.dataset.action = action;
  button.textContent = label;
}

function closeActionModal() {
  state.pendingStart = null;
  state.pendingManualCommand = null;
  byId("start-modal").hidden = true;
  setConfirmAction("confirm-start", "Start heater & pump");
}

function assertManualCommandReady(command, options = {}) {
  if (!manualReady(options)) {
    throw new Error("Manual controls require a fresh, healthy status and no active or reviewed workflow. Stop the active workflow or refresh status.");
  }
  if (command.type === "target" || command.enabled === true) {
    assertNoFault(latestStatus());
  }
}

function validateManualTarget(temperatureC) {
  if (!Number.isFinite(temperatureC) || temperatureC < 40 || temperatureC > 230) {
    throw new Error("Target temperature must be between 40 and 230 °C.");
  }
}

function reviewManualCommand(command) {
  if (command.type === "target") validateManualTarget(command.value);
  assertManualCommandReady(command);
  state.pendingManualCommand = { ...command };
  state.error = null;
  const content = command.type === "target"
    ? `<span class="eyebrow">Confirm target change</span><h2 id="start-modal-title">Set target to ${escapeHtml(command.value)} °C?</h2><p class="muted">This changes only the target temperature. Heater and pump states are not changed by this command.</p>`
    : command.type === "heater"
      ? `<span class="eyebrow">Confirm heater command</span><h2 id="start-modal-title">Enable the heater?</h2><p class="muted">The Volcano will heat toward the current target of ${escapeHtml(formatTemperature(state.live.targetTemperature))}.</p>`
      : `<span class="eyebrow">Confirm pump command</span><h2 id="start-modal-title">Enable the pump?</h2><p class="muted">The pump will run until you explicitly stop it or the app attempts a background Stop.</p>`;
  const label = command.type === "target" ? "Set target" : command.type === "heater" ? "Enable heater" : "Enable pump";
  byId("start-modal-content").innerHTML = `${content}<p class="callout callout-warning">Confirm only with the Volcano supervised. Verify the physical device after any uncertain result.</p>`;
  setConfirmAction("confirm-manual", label);
  render();
  byId("start-modal").hidden = false;
}

async function runManualCommand(command) {
  if (command.type === "target") validateManualTarget(command.value);
  assertManualCommandReady(command);
  const attemptId = state.activeAttemptId;
  state.pendingManualCommand = null;
  state.manualCommandRunning = true;
  state.error = null;
  byId("start-modal").hidden = true;
  setConfirmAction("confirm-start", "Start heater & pump");
  render();
  try {
    const status = command.type === "target"
      ? await state.control.setTargetTemperature(command.value)
      : command.type === "heater"
        ? await state.control.setHeater(command.enabled)
        : await state.control.setPump(command.enabled);
    if (attemptId !== state.activeAttemptId) return;
    if (!status.complete) throw new Error("Manual command returned an incomplete status. Verify the Volcano physically.");
    publishCompleteStatus(status);
    if (command.type === "target") state.manualTargetC = command.value;
    dispatchHealth({ type: "fresh-status", attemptId, timestamp: Date.now() });
    state.message = command.type === "target"
      ? `Target ${command.value} °C confirmed.`
      : `${command.type === "heater" ? "Heater" : "Pump"} ${command.enabled ? "on" : "off"} confirmed.`;
  } finally {
    if (attemptId === state.activeAttemptId) {
      state.manualCommandRunning = false;
      render();
    }
    await flushDiagnostics();
  }
}

async function confirmManualCommand() {
  const pending = state.pendingManualCommand;
  if (!pending) throw new Error("The Manual review is no longer active. Review the command again.");
  assertManualCommandReady(pending, { ignorePendingReview: true });
  state.pendingManualCommand = null;
  await runManualCommand(pending);
}

function openStartModal() {
  const preset = selectedPreset();
  const profile = activeProfile();
  const schedule = currentSchedule();
  if (!presetStartReady()) {
    throw new Error("Connect a device, preset, and calibrated balloon before starting. Stop any active calibration or Manual actuator first.");
  }
  state.pendingStart = {
    preset: structuredClone(preset),
    fullFillMs: profile.fullFillMs,
    deflationCompensationMs: schedule.deflationCompensationMs
  };
  byId("start-modal-content").innerHTML = `<span class="eyebrow">Confirm actuator commands</span><h2 id="start-modal-title">Start ${escapeHtml(preset.name)}?</h2><p class="muted">${escapeHtml(profile.name)} · calibrated ${formatDuration(schedule.calibratedDurationMs)} + ${formatDuration(schedule.totalCompensationMs)} top-up = ${formatDuration(schedule.totalDurationMs)} active pump time</p><ol class="step-list">${schedule.steps.map(step => `<li class="step-item"><span class="step-number">${step.index + 1}</span><span class="step-temp">${step.temperatureC} °C</span><span class="step-meta">${formatDuration(step.durationMs)}<br><span class="timing-breakdown">${formatDuration(step.baseDurationMs)} base + ${formatDuration(step.compensationMs)} top-up</span></span></li>`).join("")}</ol><p class="callout callout-warning">This adds ${formatDuration(schedule.totalCompensationMs)} of pump time across ${schedule.steps.length} steps. Excessive top-up can overfill the balloon. This will enable the heater and pump; keep the app open and your screen unlocked. The pump pauses during temperature transitions.</p>`;
  setConfirmAction("confirm-start", "Start heater & pump");
  render();
  byId("start-modal").hidden = false;
}

async function startRunner() {
  const pending = state.pendingStart;
  if (!state.runner || !pending || !presetStartReady({ ignorePendingReview: true })) {
    throw new Error("The run is not ready. Reconnect with a fresh status, review the schedule, and stop any active calibration or Manual actuator first.");
  }
  byId("start-modal").hidden = true;
  state.pendingStart = null;
  state.error = null;
  await state.runner.start(pending.preset, pending.fullFillMs, {
    deflationCompensationMs: pending.deflationCompensationMs
  });
}

async function pollIdleStatus() {
  const attemptId = state.activeAttemptId;
  if (!canPollIdleStatus({
    attemptId,
    idlePollAttemptId: state.idlePollAttemptId,
    connected: state.connected,
    connecting: state.connecting,
    hasControl: Boolean(state.control),
    hidden: document.hidden,
    health: state.connectionHealth.status,
    tainted: state.connectionHealth.tainted,
    sequenceActive: sequenceWorkflowActive(),
    manualCommandRunning: state.manualCommandRunning
  })) return;
  const previousComplete = state.live.status?.complete === true;
  const previousActive = activeActuators(latestStatus());
  const previousStartBlocked = statusBlocksStart(latestStatus());
  const previousHealth = state.connectionHealth.status;
  state.idlePollAttemptId = attemptId;
  try {
    const status = await state.control.readStatus();
    if (attemptId !== state.activeAttemptId || !status.complete) return;
    publishCompleteStatus(status);
    dispatchHealth({ type: "fresh-status", attemptId, timestamp: Date.now() });
    if (!previousComplete || previousActive !== activeActuators(latestStatus()) || previousStartBlocked !== statusBlocksStart(latestStatus()) || previousHealth !== state.connectionHealth.status || state.view === "device") {
      render();
    } else {
      updateLiveRegions();
    }
    await flushDiagnostics();
  } finally {
    if (state.idlePollAttemptId === attemptId) state.idlePollAttemptId = null;
  }
}

async function refreshStatus() {
  const attemptId = state.activeAttemptId;
  if (!state.control || attemptId === null) {
    throw new Error("Connect the Volcano before refreshing status.");
  }
  const status = await state.control.readStatus({ recovery: true });
  if (attemptId !== state.activeAttemptId || !status.complete) return;
  publishCompleteStatus(status);
  dispatchHealth({ type: "fresh-status", attemptId, timestamp: Date.now() });
  state.error = null;
  state.message = state.connectionHealth.tainted
    ? "Status refreshed, but this connection generation remains uncertain. Reconnect before starting."
    : "Status refreshed.";
  render();
  await flushDiagnostics();
}

async function copyDiagnosticsReport() {
  const report = state.diagnostics.createReport();
  state.confirmClearDiagnostics = false;
  state.view = "device";
  let copied = false;
  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error("Clipboard API is unavailable.");
    }
    await navigator.clipboard.writeText(report);
    copied = true;
    state.diagnosticReport = null;
    state.error = null;
    state.message = "Diagnostic report copied to the clipboard. Nothing was uploaded.";
  } catch {
    state.diagnosticReport = report;
    state.error = "Automatic copy failed. Use the manual copy fallback below; nothing was uploaded.";
  }
  await flushDiagnostics();
  render();
  if (copied) showToast("Diagnostic report copied");
}

async function clearDiagnostics() {
  await state.diagnostics.clear();
  state.diagnosticReport = null;
  state.confirmClearDiagnostics = false;
  state.error = null;
  state.message = "Local diagnostics cleared.";
  render();
}

async function importBootstrapPresets() {
  assertLocalDataEditReady();
  if (state.presetStoreError) throw new Error("Local preset storage is unavailable; import is disabled to protect existing data.");
  if (!state.bootstrapCatalog) throw new Error("The Git bootstrap catalog is unavailable.");
  if (state.presetSource === "local" && state.catalog.length > 0) throw new Error("Import is only available before a local library exists or when it is empty.");
  const catalog = await state.presetRepository.importCatalog({ schemaVersion: 1, presets: state.bootstrapCatalog });
  state.catalog = catalog.presets;
  state.presetSource = "local";
  state.presetDraft = null;
  state.presetDeleteId = null;
  await reconcilePresetSelection();
  state.error = null;
  state.message = "Git presets copied to your local library. Nothing was uploaded.";
  render();
  showToast("Local preset library created");
}

async function savePresetDraft(draft) {
  assertLocalDataEditReady();
  if (state.presetStoreError) throw new Error("Local preset storage is unavailable.");
  const saved = draft.id
    ? await state.presetRepository.updatePreset(draft.id, draft)
    : await state.presetRepository.createPreset(draft);
  const catalog = state.presetRepository.snapshot();
  state.catalog = catalog.presets;
  state.presetSource = "local";
  state.presetDraft = null;
  state.presetDeleteId = null;
  await reconcilePresetSelection(saved.id);
  state.error = null;
  state.message = "Local preset saved. Schedule previews are up to date.";
  render();
  showToast("Preset saved locally");
}

async function deletePreset(presetId) {
  assertLocalDataEditReady();
  const deletingSelected = state.selectedPresetId === presetId;
  const catalog = await state.presetRepository.deletePreset(presetId);
  state.catalog = catalog.presets;
  state.presetDeleteId = null;
  state.presetDraft = null;
  await reconcilePresetSelection(deletingSelected ? null : state.selectedPresetId);
  state.error = null;
  state.message = "Local preset deleted. Your selection and previews were updated.";
  render();
  showToast("Preset deleted locally");
}

async function saveCalibrationDetails(form) {
  assertLocalDataEditReady();
  const profileId = state.calibrationEditId;
  if (!profileId) throw new Error("Choose a calibration profile to edit.");
  const details = calibrationDetailsFromForm(form);
  await state.repository.updateProfile(profileId, details);
  refreshCalibrationState();
  state.calibrationEditId = null;
  state.error = null;
  state.message = "Calibration details saved locally. Schedule previews are up to date.";
  render();
  showToast("Calibration details saved locally");
}

async function handleAction(button) {
  const action = button.dataset.action;
  if (action === "navigate") {
    state.haptics.play("tap");
    state.view = button.dataset.view;
    render();
  } else if (action === "toggle-connection") {
    state.haptics.play("tap");
    await (state.connected ? disconnect() : connect());
  } else if (action === "toggle-run-setup") {
    state.haptics.play("tap");
    state.runSetupCollapsed = !state.runSetupCollapsed;
    render();
  } else if (action === "use-preset") {
    state.haptics.play("tap");
    if (!state.catalog.some(preset => preset.id === button.dataset.id)) throw new Error("Preset does not exist in the active catalog.");
    await reconcilePresetSelection(button.dataset.id);
    state.view = "run";
    render();
  } else if (action === "new-preset") {
    state.haptics.play("tap");
    assertLocalDataEditReady();
    state.presetDraft = { id: null, name: "", steps: [{ temperatureC: 180, sharePercent: 100 }] };
    state.presetDeleteId = null;
    state.view = "presets";
    render();
  } else if (action === "edit-preset") {
    state.haptics.play("tap");
    assertLocalDataEditReady();
    const preset = state.catalog.find(candidate => candidate.id === button.dataset.id);
    if (!preset || state.presetSource !== "local") throw new Error("Local preset does not exist.");
    state.presetDraft = structuredClone(preset);
    state.presetDeleteId = null;
    render();
  } else if (action === "cancel-preset-edit") {
    state.haptics.play("tap");
    state.presetDraft = null;
    render();
  } else if (action === "add-preset-step") {
    state.haptics.play("tap");
    assertLocalDataEditReady();
    if (!state.presetDraft || state.presetDraft.steps.length >= PRESET_LIMITS.maxSteps) return;
    const previous = state.presetDraft.steps.at(-1);
    state.presetDraft.steps.push({ temperatureC: previous.temperatureC, sharePercent: 0 });
    render();
  } else if (action === "remove-preset-step") {
    state.haptics.play("tap");
    assertLocalDataEditReady();
    if (!state.presetDraft || state.presetDraft.steps.length <= 1) return;
    state.presetDraft.steps.splice(Number(button.dataset.index), 1);
    render();
  } else if (action === "distribute-preset-shares") {
    state.haptics.play("tap");
    assertLocalDataEditReady();
    if (!state.presetDraft) return;
    const shares = evenlyDistributedShares(state.presetDraft.steps.length);
    state.presetDraft.steps.forEach((step, index) => { step.sharePercent = shares[index]; });
    render();
  } else if (action === "import-bootstrap-presets") {
    state.haptics.play("confirm");
    await importBootstrapPresets();
  } else if (action === "delete-preset") {
    state.haptics.play("tap");
    assertLocalDataEditReady();
    state.presetDeleteId = button.dataset.id;
    state.presetDraft = null;
    render();
  } else if (action === "confirm-delete-preset") {
    state.haptics.play("confirm");
    await deletePreset(button.dataset.id);
  } else if (action === "cancel-delete-preset") {
    state.haptics.play("tap");
    state.presetDeleteId = null;
    render();
  } else if (action === "request-start") {
    state.haptics.play("tap");
    openStartModal();
  } else if (action === "cancel-start") {
    state.haptics.play("tap");
    closeActionModal();
    render();
  } else if (action === "confirm-start") {
    state.haptics.play("confirm");
    await startRunner();
  } else if (action === "confirm-manual") {
    state.haptics.play("confirm");
    await confirmManualCommand();
  } else if (action === "manual-heater-on") {
    state.haptics.play("tap");
    reviewManualCommand({ type: "heater", enabled: true });
  } else if (action === "manual-heater-off") {
    state.haptics.play("stop");
    await runManualCommand({ type: "heater", enabled: false });
  } else if (action === "manual-pump-on") {
    state.haptics.play("tap");
    reviewManualCommand({ type: "pump", enabled: true });
  } else if (action === "manual-pump-off") {
    state.haptics.play("stop");
    await runManualCommand({ type: "pump", enabled: false });
  } else if (action === "stop-run") {
    state.haptics.play("stop");
    await state.runner?.stop();
    render();
  } else if (action === "stop-active") {
    state.haptics.play("stop");
    await stopActiveSessions();
    render();
    await flushDiagnostics();
  } else if (action === "refresh-status") {
    state.haptics.play("tap");
    await refreshStatus();
  } else if (action === "copy-diagnostics") {
    state.haptics.play("tap");
    await copyDiagnosticsReport();
  } else if (action === "clear-diagnostics") {
    state.haptics.play("tap");
    state.confirmClearDiagnostics = true;
    render();
  } else if (action === "confirm-clear-diagnostics") {
    state.haptics.play("confirm");
    await clearDiagnostics();
  } else if (action === "cancel-clear-diagnostics") {
    state.haptics.play("tap");
    state.confirmClearDiagnostics = false;
    render();
  } else if (action === "forget-device") {
    state.haptics.play("tap");
    state.confirmForgetDevice = true;
    render();
  } else if (action === "confirm-forget-device") {
    state.haptics.play("confirm");
    await forgetSavedDevice();
  } else if (action === "cancel-forget-device") {
    state.haptics.play("tap");
    state.confirmForgetDevice = false;
    render();
  } else if (action === "select-profile") {
    state.haptics.play("tap");
    await state.repository.setActiveProfile(button.dataset.id);
    refreshCalibrationState();
    render();
  } else if (action === "recalibrate-profile") {
    state.haptics.play("tap");
    assertLocalDataEditReady();
    const profile = state.calibrationState.profiles.find(candidate => candidate.id === button.dataset.id);
    if (!profile) throw new Error("Calibration profile does not exist.");
    state.calibrationDraft = structuredClone(profile);
    state.calibrationEditId = null;
    state.view = "calibrate";
    render();
  } else if (action === "edit-profile") {
    state.haptics.play("tap");
    assertLocalDataEditReady();
    if (!state.calibrationState.profiles.some(profile => profile.id === button.dataset.id)) throw new Error("Calibration profile does not exist.");
    state.calibrationEditId = button.dataset.id;
    state.calibrationDraft = null;
    state.view = "calibrate";
    render();
  } else if (action === "cancel-calibration-edit") {
    state.haptics.play("tap");
    state.calibrationEditId = null;
    render();
  } else if (action === "start-filling") {
    state.haptics.play("confirm");
    await state.calibrationSession?.startFilling();
    render();
  } else if (action === "mark-full") {
    state.haptics.play("confirm");
    await completeCalibration();
  } else if (action === "cancel-calibration") {
    state.haptics.play("stop");
    const session = state.calibrationSession;
    await session?.cancel();
    if (session?.state !== "unknown") {
      state.calibrationSession = null;
      state.calibrationSnapshot = null;
      state.calibrationDraft = null;
    }
    render();
  } else if (action === "save-pending-calibration") {
    state.haptics.play("confirm");
    await savePendingCalibration();
  } else if (action === "toggle-haptics") {
    const newValue = !state.settings.hapticFeedbackEnabled;
    state.settings = await state.settingsRepository.setHapticFeedbackEnabled(newValue);
    state.haptics.setEnabled(newValue);
    if (newValue) state.haptics.play("confirm");
    state.message = `Haptic feedback ${newValue ? "enabled" : "disabled"}.`;
    render();
  }
}

document.addEventListener("click", event => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  handleAction(button).catch(handleError);
});

document.addEventListener("change", event => {
  if (event.target.id === "run-preset") {
    if (!state.catalog.some(preset => preset.id === event.target.value)) {
      handleError(new Error("Preset does not exist in the active catalog."));
      return;
    }
    reconcilePresetSelection(event.target.value).then(() => render()).catch(handleError);
  } else if (event.target.id === "run-profile") {
    state.repository.setActiveProfile(event.target.value).then(() => {
      refreshCalibrationState();
      render();
    }).catch(handleError);
  }
});

document.addEventListener("input", event => {
  if (event.target.id === "manual-target-input") {
    state.manualTargetC = event.target.value === "" ? null : Number(event.target.value);
    return;
  }
  const field = event.target.dataset?.presetField;
  if (!field || !state.presetDraft) return;
  if (field === "name") {
    state.presetDraft.name = event.target.value;
  } else if (["temperatureC", "sharePercent"].includes(field)) {
    const index = Number(event.target.dataset.presetIndex);
    if (!state.presetDraft.steps[index]) return;
    state.presetDraft.steps[index][field] = event.target.value === "" ? Number.NaN : Number(event.target.value);
  }
  const total = state.presetDraft.steps.reduce((sum, step) => sum + (Number.isFinite(step.sharePercent) ? step.sharePercent : 0), 0);
  const totalElement = byId("preset-share-total");
  if (totalElement) {
    totalElement.textContent = `Total shares: ${total.toFixed(2)}%`;
    totalElement.classList.toggle("valid", Math.abs(total - 100) < 0.000001);
    totalElement.classList.toggle("invalid", Math.abs(total - 100) >= 0.000001);
  }
});

document.addEventListener("submit", event => {
  if (!["preset-editor-form", "calibration-edit-form", "calibration-form", "timing-settings-form", "manual-target-form"].includes(event.target.id)) return;
  event.preventDefault();
  if (event.target.id === "preset-editor-form") {
    savePresetDraft(presetDraftFromForm(event.target)).catch(handleError);
    return;
  }
  if (event.target.id === "calibration-edit-form") {
    saveCalibrationDetails(event.target).catch(handleError);
    return;
  }
  if (event.target.id === "timing-settings-form") {
    saveTimingSettings(event.target).catch(handleError);
    return;
  }
  const data = new FormData(event.target);
  if (event.target.id === "manual-target-form") {
    const raw = String(data.get("targetTemperature") ?? "").trim();
    const temperatureC = Number(raw);
    try {
      if (!raw) throw new Error("Target temperature must be between 40 and 230 °C.");
      validateManualTarget(temperatureC);
      state.manualTargetC = temperatureC;
      reviewManualCommand({ type: "target", value: temperatureC });
    } catch (error) {
      handleError(error);
    }
    return;
  }
  const draft = {
    id: state.calibrationDraft?.id,
    name: String(data.get("name") ?? "").trim(),
    nominalCapacityMl: Number(data.get("capacity")),
    referenceTemperatureC: Number(data.get("referenceTemperature"))
  };
  if (!draft.name || !Number.isFinite(draft.nominalCapacityMl) || draft.nominalCapacityMl <= 0 || !Number.isFinite(draft.referenceTemperatureC) || draft.referenceTemperatureC < 40 || draft.referenceTemperatureC > 230) {
    handleError(new Error("Enter a balloon name, positive capacity, and reference temperature between 40 and 230 °C."));
    return;
  }
  startCalibration(draft).catch(handleError);
});

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeActionModal();
    render();
  }
});

document.addEventListener("visibilitychange", () => {
  const hidden = document.hidden;
  state.diagnostics.record({
    stage: "visibility",
    operation: "system",
    outcome: hidden ? "hidden" : "visible",
    visibility: hidden ? "hidden" : "visible"
  });
  const runnerOwnsActuators = Boolean(state.runner && !["idle", "complete", "stopped", "aborted"].includes(state.runner.state));
  const calibrationOwnsActuators = Boolean(state.calibrationSession && !["idle", "complete", "aborted"].includes(state.calibrationSession.state));
  if (hidden && state.pendingManualCommand) {
    closeActionModal();
    render();
  }
  state.runner?.handleVisibility(hidden).catch(handleError);
  state.calibrationSession?.handleVisibility(hidden).catch(handleError);
  if (hidden && !runnerOwnsActuators && !calibrationOwnsActuators && (activeActuators(latestStatus()) || state.manualCommandRunning)) {
    stopActiveSessions().then(() => render()).catch(handleError);
  }
  if (!hidden && state.connected && state.control && !state.connecting && !sequenceWorkflowActive() && !state.manualCommandRunning) {
    refreshStatus().catch(handleError);
  }
  flushDiagnostics();
});

setInterval(() => {
  const attemptId = state.activeAttemptId;
  if (attemptId !== null && dispatchHealth({ type: "stale-check", attemptId, timestamp: Date.now() })) {
    render();
  }
  updateLiveRegions();
}, 250);

setInterval(() => pollIdleStatus().catch(handleError), IDLE_STATUS_POLL_MS);

async function initialize() {
  try {
    const [bootstrapResult, localResult, , settings, savedDevice] = await Promise.all([
      new GitPresetSource().list().then(catalog => ({ catalog }), error => ({ error })),
      state.presetRepository.load().then(catalog => ({ catalog }), error => ({ error })),
      state.repository.load(),
      state.settingsRepository.load(),
      state.deviceRepository.load().catch(error => {
        state.metadataError = `Saved device metadata could not be loaded: ${error.message}`;
        return null;
      }),
      state.diagnostics.load().catch(error => {
        state.diagnosticsError = error instanceof Error ? error.message : String(error);
      })
    ]);
    if (bootstrapResult.error) {
      state.bootstrapError = bootstrapResult.error instanceof Error ? bootstrapResult.error.message : String(bootstrapResult.error);
      state.bootstrapCatalog = null;
    } else {
      state.bootstrapCatalog = bootstrapResult.catalog.presets;
    }
    if (localResult.error) {
      state.presetStoreError = localResult.error instanceof Error ? localResult.error.message : String(localResult.error);
    }
    const localCatalog = localResult.error ? null : localResult.catalog;
    state.presetSource = localCatalog !== null ? "local" : "bootstrap";
    state.catalog = localCatalog !== null ? localCatalog.presets : state.bootstrapCatalog ?? [];
    state.settings = settings;
    state.selectedPresetId = settings.lastPresetId;
    await reconcilePresetSelection(state.selectedPresetId, { persist: false });
    state.savedDevice = savedDevice;
    refreshCalibrationState();
    state.message = "Workspace ready! Your Volcano is standing by, looking impressive.";
  } catch (error) {
    state.error = error.message;
    render();
    return;
  }
  render();
  await attemptAutoConnect();
}

initialize();
