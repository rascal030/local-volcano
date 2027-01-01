import {
  LIMITS,
  calculateSchedule,
  createDefaultWorkspace,
  parseWorkspaceJson,
  serializeWorkspace,
  validateWorkspace
} from "./model.js";
import { loadStoredWorkspace, storeWorkspace } from "./store.js";
import { VolcanoReadonlyClient } from "./volcano-ble.js";

const byId = id => document.getElementById(id);
const ui = {
  connect: byId("connect"),
  disconnect: byId("disconnect"),
  connectionStatus: byId("connection-status"),
  model: byId("device-model"),
  serial: byId("device-serial"),
  firmware: byId("device-firmware"),
  bleFirmware: byId("device-ble-firmware"),
  currentTemperature: byId("current-temperature"),
  targetTemperature: byId("target-temperature"),
  heaterRequested: byId("heater-requested"),
  regulationRunning: byId("regulation-running"),
  setpointReached: byId("setpoint-reached"),
  pumpRequested: byId("pump-requested"),
  pumpEnabled: byId("pump-enabled"),
  faultIndicated: byId("fault-indicated"),
  rawStatus: byId("raw-status"),
  programName: byId("program-name"),
  balloonName: byId("balloon-name"),
  nominalCapacity: byId("nominal-capacity"),
  referenceTemperature: byId("reference-temperature"),
  fullFillSeconds: byId("full-fill-seconds"),
  stepsBody: byId("steps-body"),
  addStep: byId("add-step"),
  distributeEvenly: byId("distribute-evenly"),
  shareTotal: byId("share-total"),
  validationErrors: byId("validation-errors"),
  scheduleBody: byId("schedule-body"),
  scheduleTotal: byId("schedule-total"),
  exportJson: byId("export-json"),
  importJson: byId("import-json"),
  dataStatus: byId("data-status")
};

let workspace = createDefaultWorkspace();
let client = null;
let saveTimer = null;

function setDataStatus(message, isError = false) {
  ui.dataStatus.textContent = message;
  ui.dataStatus.classList.toggle("error", isError);
}

function setConnectionStatus(message, isError = false) {
  ui.connectionStatus.textContent = message;
  ui.connectionStatus.classList.toggle("error", isError);
}

function formatMilliseconds(value) {
  return `${(value / 1000).toFixed(2).replace(/\.?0+$/, "")} s`;
}

function formatTemperature(value) {
  return value === null || value === undefined ? "No valid reading" : `${value.toFixed(1)} °C`;
}

function yesNo(value) {
  return value ? "Yes" : "No";
}

function hexStatus(value) {
  return value ? `0x${value.raw.toString(16).padStart(4, "0")}` : "—";
}

function appendCell(row, value) {
  const cell = document.createElement("td");
  cell.textContent = value;
  row.append(cell);
  return cell;
}

function currentShareTotal() {
  return workspace.program.steps.reduce((total, step) => total + (Number(step.sharePercent) || 0), 0);
}

function renderSchedule() {
  const errors = validateWorkspace(workspace);
  ui.shareTotal.textContent = `Share total: ${currentShareTotal().toFixed(2)}%`;
  ui.validationErrors.textContent = errors.join(" ");
  ui.validationErrors.hidden = errors.length === 0;
  ui.scheduleBody.replaceChildren();

  if (errors.length > 0) {
    ui.scheduleTotal.textContent = "Correct the workspace errors to calculate a schedule.";
    return;
  }

  const schedule = calculateSchedule(workspace);
  for (const step of schedule.steps) {
    const row = document.createElement("tr");
    appendCell(row, step.index + 1);
    appendCell(row, `${step.temperatureC} °C`);
    appendCell(row, `${step.sharePercent.toFixed(2)}%`);
    appendCell(row, formatMilliseconds(step.startMs));
    appendCell(row, formatMilliseconds(step.durationMs));
    appendCell(row, formatMilliseconds(step.endMs));
    ui.scheduleBody.append(row);
  }
  ui.scheduleTotal.textContent = `Total active fill time: ${formatMilliseconds(schedule.totalDurationMs)}. Heat-up and connection delays are excluded.`;
}

function workspaceChanged() {
  renderSchedule();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(persistWorkspace, 250);
}

async function persistWorkspace() {
  if (validateWorkspace(workspace).length > 0) {
    setDataStatus("Fix the validation errors before saving.", true);
    return;
  }
  try {
    await storeWorkspace(workspace);
    setDataStatus("Saved locally in IndexedDB.");
  } catch (error) {
    setDataStatus(`Local save failed: ${error.message}. Export JSON to avoid data loss.`, true);
  }
}

function renderSteps() {
  ui.stepsBody.replaceChildren();

  workspace.program.steps.forEach((step, index) => {
    const row = document.createElement("tr");
    const temperatureCell = document.createElement("td");
    const temperatureInput = document.createElement("input");
    temperatureInput.type = "number";
    temperatureInput.min = String(LIMITS.minTemperatureC);
    temperatureInput.max = String(LIMITS.maxTemperatureC);
    temperatureInput.step = "1";
    temperatureInput.value = String(step.temperatureC);
    temperatureInput.setAttribute("aria-label", `Step ${index + 1} temperature in Celsius`);
    temperatureInput.addEventListener("input", () => {
      step.temperatureC = temperatureInput.valueAsNumber;
      workspaceChanged();
    });
    temperatureCell.append(temperatureInput);
    row.append(temperatureCell);

    const shareCell = document.createElement("td");
    const shareInput = document.createElement("input");
    shareInput.type = "number";
    shareInput.min = "0.01";
    shareInput.max = "100";
    shareInput.step = "0.01";
    shareInput.value = String(step.sharePercent);
    shareInput.setAttribute("aria-label", `Step ${index + 1} share of full fill`);
    shareInput.addEventListener("input", () => {
      step.sharePercent = shareInput.valueAsNumber;
      workspaceChanged();
    });
    shareCell.append(shareInput);
    row.append(shareCell);

    const actionCell = document.createElement("td");
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.textContent = "Remove";
    removeButton.disabled = workspace.program.steps.length === 1;
    removeButton.addEventListener("click", () => {
      workspace.program.steps.splice(index, 1);
      distributeEvenly();
      renderSteps();
      workspaceChanged();
    });
    actionCell.append(removeButton);
    row.append(actionCell);
    ui.stepsBody.append(row);
  });

  ui.addStep.disabled = workspace.program.steps.length >= LIMITS.maxSteps;
}

function distributeEvenly() {
  const count = workspace.program.steps.length;
  const baseBasisPoints = Math.floor(10000 / count);
  const remainder = 10000 - baseBasisPoints * count;
  workspace.program.steps.forEach((step, index) => {
    step.sharePercent = (baseBasisPoints + (index < remainder ? 1 : 0)) / 100;
  });
}

function renderWorkspace() {
  ui.programName.value = workspace.program.name;
  ui.balloonName.value = workspace.calibration.balloonName;
  ui.nominalCapacity.value = String(workspace.calibration.nominalCapacityMl);
  ui.referenceTemperature.value = String(workspace.calibration.referenceTemperatureC);
  ui.fullFillSeconds.value = String(workspace.calibration.fullFillMs / 1000);
  renderSteps();
  renderSchedule();
}

function renderIdentity(identity) {
  ui.model.textContent = identity.model ?? "—";
  ui.serial.textContent = identity.serialNumber ?? "—";
  ui.firmware.textContent = identity.firmware ?? "—";
  ui.bleFirmware.textContent = identity.bleFirmware ?? "—";
}

function renderStatus(status) {
  const first = status.prjstat1;
  const second = status.prjstat2;
  ui.heaterRequested.textContent = first ? yesNo(first.heaterRequested) : "—";
  ui.regulationRunning.textContent = first ? yesNo(first.regulationRunning) : "—";
  ui.setpointReached.textContent = first ? yesNo(first.setpointReached) : "—";
  ui.pumpRequested.textContent = first ? yesNo(first.pumpRequested) : "—";
  ui.pumpEnabled.textContent = first ? yesNo(first.pumpEnabled) : "—";
  const fault = Boolean(first && (first.heaterFault || first.commonFault || first.pumpFault)) || Boolean(second?.fault);
  ui.faultIndicated.textContent = first || second ? yesNo(fault) : "—";
  ui.rawStatus.textContent = `PRJSTAT1 ${hexStatus(first)}; PRJSTAT2 ${hexStatus(second)}${second?.serviceMode ? "; service mode indicated" : ""}`;
}

function bindWorkspaceFields() {
  ui.programName.addEventListener("input", () => {
    workspace.program.name = ui.programName.value;
    workspaceChanged();
  });
  ui.balloonName.addEventListener("input", () => {
    workspace.calibration.balloonName = ui.balloonName.value;
    workspaceChanged();
  });
  ui.nominalCapacity.addEventListener("input", () => {
    workspace.calibration.nominalCapacityMl = ui.nominalCapacity.valueAsNumber;
    workspaceChanged();
  });
  ui.referenceTemperature.addEventListener("input", () => {
    workspace.calibration.referenceTemperatureC = ui.referenceTemperature.valueAsNumber;
    workspaceChanged();
  });
  ui.fullFillSeconds.addEventListener("input", () => {
    workspace.calibration.fullFillMs = Math.round(ui.fullFillSeconds.valueAsNumber * 1000);
    workspaceChanged();
  });
  ui.addStep.addEventListener("click", () => {
    if (workspace.program.steps.length >= LIMITS.maxSteps) {
      return;
    }
    workspace.program.steps.push({ temperatureC: 180, sharePercent: 0 });
    distributeEvenly();
    renderSteps();
    workspaceChanged();
  });
  ui.distributeEvenly.addEventListener("click", () => {
    distributeEvenly();
    renderSteps();
    workspaceChanged();
  });
}

function bindDataActions() {
  ui.exportJson.addEventListener("click", () => {
    try {
      const blob = new Blob([serializeWorkspace(workspace)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "volcano-workspace.json";
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setDataStatus("Exported volcano-workspace.json.");
    } catch (error) {
      setDataStatus(`Export failed: ${error.message}`, true);
    }
  });

  ui.importJson.addEventListener("change", async () => {
    const file = ui.importJson.files?.[0];
    if (!file) {
      return;
    }
    try {
      const imported = parseWorkspaceJson(await file.text());
      await storeWorkspace(imported);
      workspace = imported;
      renderWorkspace();
      setDataStatus(`Imported and saved ${file.name}.`);
    } catch (error) {
      setDataStatus(`Import failed: ${error.message}`, true);
    } finally {
      ui.importJson.value = "";
    }
  });
}

function bindDeviceActions() {
  ui.connect.addEventListener("click", async () => {
    ui.connect.disabled = true;
    setConnectionStatus("Opening the Bluetooth device chooser… Select your Volcano; other nearby BLE devices may appear.");
    try {
      client = new VolcanoReadonlyClient({
        onIdentity: renderIdentity,
        onTemperature: value => {
          ui.currentTemperature.textContent = formatTemperature(value);
        },
        onTargetTemperature: value => {
          ui.targetTemperature.textContent = formatTemperature(value);
        },
        onStatus: renderStatus,
        onDisconnect: () => {
          setConnectionStatus("Disconnected. Automatic reconnection is disabled.");
          ui.disconnect.disabled = true;
          ui.connect.disabled = false;
          client = null;
        }
      });
      await client.connect();
      setConnectionStatus(`Connected to ${client.device?.name ?? "Volcano"}. Read-only session active.`);
      ui.disconnect.disabled = false;
    } catch (error) {
      client = null;
      ui.disconnect.disabled = true;
      setConnectionStatus(error.message, true);
    } finally {
      ui.connect.disabled = false;
    }
  });

  ui.disconnect.addEventListener("click", async () => {
    if (client) {
      await client.disconnect();
      client = null;
    }
    ui.disconnect.disabled = true;
    setConnectionStatus("Disconnected.");
  });
}

async function initialize() {
  bindWorkspaceFields();
  bindDataActions();
  bindDeviceActions();
  renderWorkspace();

  try {
    const stored = await loadStoredWorkspace();
    if (stored) {
      workspace = stored;
      renderWorkspace();
      setDataStatus("Loaded the locally saved workspace.");
    } else {
      setDataStatus("Default workspace ready. Changes will save locally.");
    }
  } catch (error) {
    setDataStatus(`Local storage is unavailable: ${error.message}. You can still edit and export JSON.`, true);
  }
}

initialize();
