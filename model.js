export const SCHEMA_VERSION = 1;

export const LIMITS = Object.freeze({
  minTemperatureC: 40,
  maxTemperatureC: 230,
  maxSteps: 12,
  maxNameLength: 80
});

export function createDefaultWorkspace() {
  return {
    schemaVersion: SCHEMA_VERSION,
    program: {
      id: "program-1",
      name: "Program 1",
      steps: [
        { temperatureC: 175, sharePercent: 20 },
        { temperatureC: 178, sharePercent: 20 },
        { temperatureC: 181, sharePercent: 20 },
        { temperatureC: 184, sharePercent: 20 },
        { temperatureC: 187, sharePercent: 20 }
      ]
    },
    calibration: {
      id: "calibration-1",
      balloonName: "5 L balloon",
      nominalCapacityMl: 5000,
      referenceTemperatureC: 180,
      fullFillMs: 33000
    },
    metadata: {
      temperatureUnit: "C"
    }
  };
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function isValidTemperature(value) {
  return isFiniteNumber(value) && value >= LIMITS.minTemperatureC && value <= LIMITS.maxTemperatureC;
}

function roundedShare(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function normalizeWorkspace(workspace) {
  return {
    schemaVersion: SCHEMA_VERSION,
    program: {
      id: String(workspace.program.id),
      name: workspace.program.name.trim(),
      steps: workspace.program.steps.map(step => ({
        temperatureC: Number(step.temperatureC),
        sharePercent: roundedShare(Number(step.sharePercent))
      }))
    },
    calibration: {
      id: String(workspace.calibration.id),
      balloonName: workspace.calibration.balloonName.trim(),
      nominalCapacityMl: Number(workspace.calibration.nominalCapacityMl),
      referenceTemperatureC: Number(workspace.calibration.referenceTemperatureC),
      fullFillMs: Math.round(Number(workspace.calibration.fullFillMs))
    },
    metadata: {
      temperatureUnit: "C"
    }
  };
}

export function validateWorkspace(workspace) {
  const errors = [];

  if (!isRecord(workspace)) {
    return ["Workspace must be an object."];
  }

  if (workspace.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`Unsupported schemaVersion; expected ${SCHEMA_VERSION}.`);
  }

  if (!isRecord(workspace.program)) {
    errors.push("Program is required.");
  } else {
    if (typeof workspace.program.id !== "string" || workspace.program.id.trim() === "") {
      errors.push("Program ID is required.");
    }
    if (typeof workspace.program.name !== "string" || workspace.program.name.trim() === "") {
      errors.push("Program name is required.");
    } else if (workspace.program.name.trim().length > LIMITS.maxNameLength) {
      errors.push(`Program name must be at most ${LIMITS.maxNameLength} characters.`);
    }
    if (!Array.isArray(workspace.program.steps) || workspace.program.steps.length === 0) {
      errors.push("At least one program step is required.");
    } else if (workspace.program.steps.length > LIMITS.maxSteps) {
      errors.push(`At most ${LIMITS.maxSteps} steps are supported.`);
    } else {
      let shareBasisPoints = 0;
      workspace.program.steps.forEach((step, index) => {
        if (!isRecord(step)) {
          errors.push(`Step ${index + 1} must be an object.`);
          return;
        }
        if (!isValidTemperature(step.temperatureC)) {
          errors.push(`Step ${index + 1} temperature must be between ${LIMITS.minTemperatureC} and ${LIMITS.maxTemperatureC} °C.`);
        }
        if (!isFiniteNumber(step.sharePercent) || step.sharePercent <= 0 || step.sharePercent > 100) {
          errors.push(`Step ${index + 1} share must be greater than 0 and at most 100%.`);
        } else {
          shareBasisPoints += Math.round(step.sharePercent * 100);
        }
      });
      if (shareBasisPoints !== 10000) {
        errors.push(`Step shares must total exactly 100.00%; current total is ${(shareBasisPoints / 100).toFixed(2)}%.`);
      }
    }
  }

  if (!isRecord(workspace.calibration)) {
    errors.push("Calibration is required.");
  } else {
    if (typeof workspace.calibration.id !== "string" || workspace.calibration.id.trim() === "") {
      errors.push("Calibration ID is required.");
    }
    if (typeof workspace.calibration.balloonName !== "string" || workspace.calibration.balloonName.trim() === "") {
      errors.push("Balloon name is required.");
    } else if (workspace.calibration.balloonName.trim().length > LIMITS.maxNameLength) {
      errors.push(`Balloon name must be at most ${LIMITS.maxNameLength} characters.`);
    }
    if (!isFiniteNumber(workspace.calibration.nominalCapacityMl) || workspace.calibration.nominalCapacityMl <= 0) {
      errors.push("Nominal capacity must be greater than 0 mL.");
    }
    if (!isValidTemperature(workspace.calibration.referenceTemperatureC)) {
      errors.push(`Reference temperature must be between ${LIMITS.minTemperatureC} and ${LIMITS.maxTemperatureC} °C.`);
    }
    if (!Number.isInteger(workspace.calibration.fullFillMs) || workspace.calibration.fullFillMs <= 0) {
      errors.push("Full-fill time must be a positive integer number of milliseconds.");
    }
  }

  if (!isRecord(workspace.metadata) || workspace.metadata.temperatureUnit !== "C") {
    errors.push("Metadata temperatureUnit must be C.");
  }

  return errors;
}

export function assertValidWorkspace(workspace) {
  const errors = validateWorkspace(workspace);
  if (errors.length > 0) {
    throw new Error(errors.join(" "));
  }
  return workspace;
}

export function parseWorkspaceJson(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`Invalid JSON: ${error.message}`);
  }
  assertValidWorkspace(parsed);
  return normalizeWorkspace(parsed);
}

export function serializeWorkspace(workspace) {
  const normalized = normalizeWorkspace(workspace);
  assertValidWorkspace(normalized);
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

export function calculateSchedule(workspace) {
  assertValidWorkspace(workspace);
  const normalized = normalizeWorkspace(workspace);
  const fullFillMs = normalized.calibration.fullFillMs;
  let cumulativeBasisPoints = 0;
  let previousEndMs = 0;

  const steps = normalized.program.steps.map((step, index) => {
    const startMs = previousEndMs;
    cumulativeBasisPoints += Math.round(step.sharePercent * 100);
    const endMs = index === normalized.program.steps.length - 1
      ? fullFillMs
      : Math.round(fullFillMs * cumulativeBasisPoints / 10000);
    previousEndMs = endMs;
    return {
      index,
      temperatureC: step.temperatureC,
      sharePercent: step.sharePercent,
      startMs,
      endMs,
      durationMs: endMs - startMs
    };
  });

  return { steps, totalDurationMs: fullFillMs };
}
