export const DEFAULT_SETTINGS = Object.freeze({
  deflationCompensationMs: 500,
  lastPresetId: null,
  hapticFeedbackEnabled: true
});

export const SETTING_LIMITS = Object.freeze({
  minDeflationCompensationMs: 0,
  maxDeflationCompensationMs: 10000
});

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateSettings(settings) {
  const errors = [];
  if (!isRecord(settings)) {
    return ["Settings must be an object."];
  }
  const allowed = ["deflationCompensationMs", "lastPresetId", "hapticFeedbackEnabled"];
  for (const key of Object.keys(settings)) {
    if (!allowed.includes(key)) {
      errors.push(`Settings contain unsupported field ${key}.`);
    }
  }
  const compensation = settings.deflationCompensationMs;
  if (!Number.isInteger(compensation) || compensation < SETTING_LIMITS.minDeflationCompensationMs || compensation > SETTING_LIMITS.maxDeflationCompensationMs) {
    errors.push(`Deflation compensation must be an integer from ${SETTING_LIMITS.minDeflationCompensationMs} through ${SETTING_LIMITS.maxDeflationCompensationMs} ms.`);
  }
  if (Object.hasOwn(settings, "lastPresetId") && settings.lastPresetId !== null && (typeof settings.lastPresetId !== "string" || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(settings.lastPresetId))) {
    errors.push("Last preset ID must be null or a valid preset ID.");
  }
  if (Object.hasOwn(settings, "hapticFeedbackEnabled") && typeof settings.hapticFeedbackEnabled !== "boolean") {
    errors.push("Haptic feedback enabled must be a boolean.");
  }
  return errors;
}

export function assertValidSettings(settings) {
  const errors = validateSettings(settings);
  if (errors.length > 0) {
    throw new Error(errors.join(" "));
  }
  return settings;
}

export function normalizeSettings(settings) {
  if (!isRecord(settings)) {
    throw new Error("Settings must be an object.");
  }
  const normalized = { ...DEFAULT_SETTINGS, ...settings };
  assertValidSettings(normalized);
  return normalized;
}
