import { LOCAL_KEYS, readLocalValue, writeLocalValue } from "./store.js?v=0.4.0";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateCalibrationProfile(profile) {
  const errors = [];
  if (!isRecord(profile)) {
    return ["Calibration profile must be an object."];
  }
  const allowed = ["id", "name", "nominalCapacityMl", "referenceTemperatureC", "fullFillMs", "createdAt", "updatedAt"];
  for (const key of Object.keys(profile)) {
    if (!allowed.includes(key)) {
      errors.push(`Calibration profile contains unsupported field ${key}.`);
    }
  }
  if (typeof profile.id !== "string" || profile.id.trim() === "") {
    errors.push("Calibration profile ID is required.");
  }
  if (typeof profile.name !== "string" || profile.name.trim() === "" || profile.name.trim().length > 80) {
    errors.push("Balloon name must contain 1–80 characters.");
  }
  if (typeof profile.nominalCapacityMl !== "number" || !Number.isFinite(profile.nominalCapacityMl) || profile.nominalCapacityMl <= 0) {
    errors.push("Nominal capacity must be greater than 0 mL.");
  }
  if (typeof profile.referenceTemperatureC !== "number" || !Number.isFinite(profile.referenceTemperatureC) || profile.referenceTemperatureC < 40 || profile.referenceTemperatureC > 230) {
    errors.push("Reference temperature must be between 40 and 230 °C.");
  }
  if (!Number.isInteger(profile.fullFillMs) || profile.fullFillMs <= 0) {
    errors.push("Full-fill time must be a positive integer number of milliseconds.");
  }
  if (typeof profile.createdAt !== "string" || !Number.isFinite(Date.parse(profile.createdAt))) {
    errors.push("Calibration creation time must be a valid ISO timestamp.");
  }
  if (profile.updatedAt !== undefined && (typeof profile.updatedAt !== "string" || !Number.isFinite(Date.parse(profile.updatedAt)))) {
    errors.push("Calibration update time must be a valid ISO timestamp.");
  }
  return errors;
}

export function assertValidCalibrationProfile(profile) {
  const errors = validateCalibrationProfile(profile);
  if (errors.length > 0) {
    throw new Error(errors.join(" "));
  }
  return profile;
}

export class CalibrationRepository {
  constructor({
    now = () => new Date(),
    createId = () => crypto.randomUUID(),
    readValue = readLocalValue,
    writeValue = writeLocalValue
  } = {}) {
    this.now = now;
    this.createId = createId;
    this.readValue = readValue;
    this.writeValue = writeValue;
    this.state = { profiles: [], activeProfileId: null };
  }

  snapshot() {
    return structuredClone(this.state);
  }

  get activeProfile() {
    return this.state.profiles.find(profile => profile.id === this.state.activeProfileId) ?? null;
  }

  async load() {
    const stored = await this.readValue(LOCAL_KEYS.calibrationState, null);
    if (stored !== null) {
      this.validateState(stored);
      this.state = stored;
      return this.snapshot();
    }
    const legacy = await this.readValue(LOCAL_KEYS.legacyWorkspace, null);
    if (legacy?.calibration) {
      const calibration = legacy.calibration;
      await this.commit({
        profiles: [{
          id: "legacy-calibration",
          name: calibration.balloonName,
          nominalCapacityMl: calibration.nominalCapacityMl,
          referenceTemperatureC: calibration.referenceTemperatureC,
          fullFillMs: calibration.fullFillMs,
          createdAt: this.now().toISOString()
        }],
        activeProfileId: "legacy-calibration"
      });
    }
    this.validateState();
    return this.snapshot();
  }

  validateState(state = this.state) {
    if (!isRecord(state) || !Array.isArray(state.profiles)) {
      throw new Error("Stored calibration state is invalid.");
    }
    for (const profile of state.profiles) {
      assertValidCalibrationProfile(profile);
    }
    if (state.activeProfileId !== null && !state.profiles.some(profile => profile.id === state.activeProfileId)) {
      throw new Error("Active calibration profile does not exist.");
    }
  }

  async commit(state) {
    this.validateState(state);
    await this.writeValue(LOCAL_KEYS.calibrationState, state);
    this.state = state;
    return this.snapshot();
  }

  async createProfile({ name, nominalCapacityMl, referenceTemperatureC, fullFillMs }) {
    const profile = {
      id: this.createId(),
      name: name.trim(),
      nominalCapacityMl,
      referenceTemperatureC,
      fullFillMs: Math.round(fullFillMs),
      createdAt: this.now().toISOString()
    };
    assertValidCalibrationProfile(profile);
    await this.commit({
      profiles: [...this.state.profiles, profile],
      activeProfileId: profile.id
    });
    return structuredClone(profile);
  }

  async updateProfile(profileId, { name, nominalCapacityMl, referenceTemperatureC, fullFillMs }) {
    const profile = this.state.profiles.find(candidate => candidate.id === profileId);
    if (!profile) {
      throw new Error("Calibration profile does not exist.");
    }
    const updated = {
      ...profile,
      name: typeof name === "string" ? name.trim() : name,
      nominalCapacityMl,
      referenceTemperatureC,
      fullFillMs,
      updatedAt: this.now().toISOString()
    };
    assertValidCalibrationProfile(updated);
    await this.commit({
      profiles: this.state.profiles.map(candidate => candidate.id === profileId ? updated : candidate),
      activeProfileId: this.state.activeProfileId
    });
    return structuredClone(updated);
  }

  async recalibrate(profileId, fullFillMs) {
    const profile = this.state.profiles.find(candidate => candidate.id === profileId);
    if (!profile) {
      throw new Error("Calibration profile does not exist.");
    }
    const updated = {
      ...profile,
      fullFillMs: Math.round(fullFillMs),
      updatedAt: this.now().toISOString()
    };
    assertValidCalibrationProfile(updated);
    await this.commit({
      profiles: this.state.profiles.map(candidate => candidate.id === profileId ? updated : candidate),
      activeProfileId: profileId
    });
    return structuredClone(updated);
  }

  async setActiveProfile(profileId) {
    if (!this.state.profiles.some(profile => profile.id === profileId)) {
      throw new Error("Calibration profile does not exist.");
    }
    await this.commit({ ...this.state, activeProfileId: profileId });
  }
}
