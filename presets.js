import { SETTING_LIMITS } from "./settings.js?v=0.2.2";

export const PRESET_LIMITS = Object.freeze({
  maxPresets: 5,
  maxSteps: 12,
  maxNameLength: 80,
  minTemperatureC: 40,
  maxTemperatureC: 230
});

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function validateKeys(record, allowed, path, errors) {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      errors.push(`${path} contains unsupported field ${key}.`);
    }
  }
}

function validatePreset(preset, index, errors) {
  const path = `Preset ${index + 1}`;
  if (!isRecord(preset)) {
    errors.push(`${path} must be an object.`);
    return;
  }
  validateKeys(preset, ["id", "name", "steps"], path, errors);
  if (typeof preset.id !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(preset.id)) {
    errors.push(`${path} ID must be lowercase letters, digits, or hyphens.`);
  }
  if (typeof preset.name !== "string" || preset.name.trim() === "" || preset.name.trim().length > PRESET_LIMITS.maxNameLength) {
    errors.push(`${path} name must contain 1–${PRESET_LIMITS.maxNameLength} characters.`);
  } else if (/[\u0000-\u001f\u007f]/.test(preset.name)) {
    errors.push(`${path} name contains control characters.`);
  }
  if (!Array.isArray(preset.steps) || preset.steps.length === 0 || preset.steps.length > PRESET_LIMITS.maxSteps) {
    errors.push(`${path} must contain 1–${PRESET_LIMITS.maxSteps} steps.`);
    return;
  }

  let totalBasisPoints = 0;
  preset.steps.forEach((step, stepIndex) => {
    const stepPath = `${path} step ${stepIndex + 1}`;
    if (!isRecord(step)) {
      errors.push(`${stepPath} must be an object.`);
      return;
    }
    validateKeys(step, ["temperatureC", "sharePercent"], stepPath, errors);
    if (!isFiniteNumber(step.temperatureC) || step.temperatureC < PRESET_LIMITS.minTemperatureC || step.temperatureC > PRESET_LIMITS.maxTemperatureC) {
      errors.push(`${stepPath} temperature must be between ${PRESET_LIMITS.minTemperatureC} and ${PRESET_LIMITS.maxTemperatureC} °C.`);
    }
    if (!isFiniteNumber(step.sharePercent) || step.sharePercent <= 0 || step.sharePercent > 100) {
      errors.push(`${stepPath} share must be greater than 0 and at most 100%.`);
    } else {
      totalBasisPoints += Math.round(step.sharePercent * 100);
    }
  });
  if (totalBasisPoints !== 10000) {
    errors.push(`${path} shares must total exactly 100.00%; received ${(totalBasisPoints / 100).toFixed(2)}%.`);
  }
}

export function validatePresetCatalog(catalog) {
  const errors = [];
  if (!isRecord(catalog)) {
    return ["Preset catalog must be an object."];
  }
  validateKeys(catalog, ["schemaVersion", "presets"], "Catalog", errors);
  if (catalog.schemaVersion !== 1) {
    errors.push("Unsupported preset schemaVersion; expected 1.");
  }
  if (!Array.isArray(catalog.presets)) {
    errors.push("Catalog presets must be an array.");
    return errors;
  }
  if (catalog.presets.length > PRESET_LIMITS.maxPresets) {
    errors.push(`At most ${PRESET_LIMITS.maxPresets} presets are allowed.`);
  }
  const ids = new Set();
  catalog.presets.forEach((preset, index) => {
    validatePreset(preset, index, errors);
    if (isRecord(preset) && typeof preset.id === "string") {
      if (ids.has(preset.id)) {
        errors.push(`Duplicate preset ID ${preset.id}.`);
      }
      ids.add(preset.id);
    }
  });
  return errors;
}

export function assertValidPresetCatalog(catalog) {
  const errors = validatePresetCatalog(catalog);
  if (errors.length > 0) {
    throw new Error(errors.join(" "));
  }
  return catalog;
}

export function normalizePresetCatalog(catalog) {
  assertValidPresetCatalog(catalog);
  return {
    schemaVersion: 1,
    presets: catalog.presets.map(preset => ({
      id: preset.id,
      name: preset.name.trim(),
      steps: preset.steps.map(step => ({
        temperatureC: step.temperatureC,
        sharePercent: Math.round((step.sharePercent + Number.EPSILON) * 100) / 100
      }))
    }))
  };
}

export function calculatePresetSchedule(preset, fullFillMs, { deflationCompensationMs = 0 } = {}) {
  assertValidPresetCatalog({ schemaVersion: 1, presets: [preset] });
  if (!Number.isInteger(fullFillMs) || fullFillMs <= 0) {
    throw new Error("Full-fill time must be a positive integer number of milliseconds.");
  }
  if (!Number.isInteger(deflationCompensationMs) || deflationCompensationMs < SETTING_LIMITS.minDeflationCompensationMs || deflationCompensationMs > SETTING_LIMITS.maxDeflationCompensationMs) {
    throw new Error(`Deflation compensation must be an integer from ${SETTING_LIMITS.minDeflationCompensationMs} through ${SETTING_LIMITS.maxDeflationCompensationMs} ms.`);
  }
  const normalized = normalizePresetCatalog({ schemaVersion: 1, presets: [preset] }).presets[0];
  let cumulativeBasisPoints = 0;
  let previousCalibratedEndMs = 0;
  let previousEndMs = 0;
  const steps = normalized.steps.map((step, index) => {
    const calibratedStartMs = previousCalibratedEndMs;
    cumulativeBasisPoints += Math.round(step.sharePercent * 100);
    const calibratedEndMs = index === normalized.steps.length - 1
      ? fullFillMs
      : Math.round(fullFillMs * cumulativeBasisPoints / 10000);
    const baseDurationMs = calibratedEndMs - calibratedStartMs;
    const startMs = previousEndMs;
    const durationMs = baseDurationMs + deflationCompensationMs;
    const endMs = startMs + durationMs;
    previousCalibratedEndMs = calibratedEndMs;
    previousEndMs = endMs;
    return {
      index,
      temperatureC: step.temperatureC,
      sharePercent: step.sharePercent,
      baseDurationMs,
      compensationMs: deflationCompensationMs,
      startMs,
      endMs,
      durationMs
    };
  });
  if (steps.some(step => step.baseDurationMs <= 0)) {
    throw new Error("Full-fill time is too short for the preset’s step count.");
  }
  const totalCompensationMs = deflationCompensationMs * steps.length;
  return {
    presetId: normalized.id,
    steps,
    calibratedDurationMs: fullFillMs,
    deflationCompensationMs,
    totalCompensationMs,
    totalDurationMs: fullFillMs + totalCompensationMs
  };
}

export class GitPresetSource {
  constructor({ url = "./presets.json?v=0.2.2", fetchImpl } = {}) {
    this.url = url;
    this.fetchImpl = fetchImpl ?? globalThis.fetch.bind(globalThis);
  }

  async list() {
    const response = await this.fetchImpl(this.url, { cache: "no-cache" });
    if (!response.ok) {
      throw new Error(`Preset download failed with HTTP ${response.status}.`);
    }
    return normalizePresetCatalog(await response.json());
  }
}

export class LocalPresetSource {
  constructor({ readCatalog }) {
    this.readCatalog = readCatalog;
  }

  async list() {
    return normalizePresetCatalog(await this.readCatalog());
  }
}

export async function loadPresetCatalog({ bootstrapSource, localSource, source = "bootstrap" }) {
  if (source === "local") {
    if (!localSource) {
      throw new Error("Local preset source is not configured.");
    }
    return localSource.list();
  }
  if (!bootstrapSource) {
    throw new Error("Bootstrap preset source is not configured.");
  }
  return bootstrapSource.list();
}
