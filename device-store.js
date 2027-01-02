import { LOCAL_KEYS, readLocalValue, writeLocalValue } from "./store.js?v=0.3.2";

const NULLABLE_TEXT_FIELDS = ["name", "model", "serialNumber", "firmware", "bleFirmware"];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasControlCharacters(value) {
  return /[\u0000-\u001f\u007f]/.test(value);
}

function normalizedNullableText(value) {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export function validateDeviceMetadata(metadata) {
  const errors = [];
  if (!isRecord(metadata)) {
    return ["Device metadata must be an object."];
  }
  const allowed = ["schemaVersion", "deviceId", "name", "model", "serialNumber", "firmware", "bleFirmware", "lastConnectedAt"];
  for (const key of Object.keys(metadata)) {
    if (!allowed.includes(key)) {
      errors.push(`Device metadata contains unsupported field ${key}.`);
    }
  }
  if (metadata.schemaVersion !== 1) {
    errors.push("Unsupported device metadata schemaVersion; expected 1.");
  }
  if (typeof metadata.deviceId !== "string" || metadata.deviceId.trim() === "" || metadata.deviceId.trim().length > 128 || hasControlCharacters(metadata.deviceId)) {
    errors.push("Device ID must contain 1–128 characters without control characters.");
  }
  for (const field of NULLABLE_TEXT_FIELDS) {
    const value = metadata[field];
    if (value !== null && value !== undefined && (typeof value !== "string" || value.trim().length > 128 || hasControlCharacters(value))) {
      errors.push(`Device metadata ${field} must be null or contain at most 128 characters without control characters.`);
    }
  }
  if (typeof metadata.lastConnectedAt !== "string" || !Number.isFinite(Date.parse(metadata.lastConnectedAt))) {
    errors.push("Last-connected time must be a valid ISO timestamp.");
  }
  return errors;
}

export function assertValidDeviceMetadata(metadata) {
  const errors = validateDeviceMetadata(metadata);
  if (errors.length > 0) {
    throw new Error(errors.join(" "));
  }
  return metadata;
}

export function normalizeDeviceMetadata(metadata) {
  assertValidDeviceMetadata(metadata);
  return {
    schemaVersion: 1,
    deviceId: metadata.deviceId.trim(),
    ...Object.fromEntries(NULLABLE_TEXT_FIELDS.map(field => [field, normalizedNullableText(metadata[field])])),
    lastConnectedAt: metadata.lastConnectedAt
  };
}

export class DeviceRepository {
  constructor({
    readValue = readLocalValue,
    writeValue = writeLocalValue
  } = {}) {
    this.readValue = readValue;
    this.writeValue = writeValue;
    this.state = null;
  }

  snapshot() {
    return this.state === null ? null : structuredClone(this.state);
  }

  async load() {
    const stored = await this.readValue(LOCAL_KEYS.deviceMetadata, null);
    this.state = stored === null ? null : normalizeDeviceMetadata(stored);
    return this.snapshot();
  }

  async save(metadata) {
    const normalized = normalizeDeviceMetadata(metadata);
    await this.writeValue(LOCAL_KEYS.deviceMetadata, normalized);
    this.state = normalized;
    return this.snapshot();
  }

  async clear() {
    await this.writeValue(LOCAL_KEYS.deviceMetadata, null);
    this.state = null;
  }
}
