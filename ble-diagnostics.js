import { LOCAL_KEYS, readLocalValue, writeLocalValue } from "./store.js?v=0.2.2";
import { APP_VERSION } from "./version.js?v=0.2.2";

const TEXT_FIELDS = ["stage", "operation", "outcome", "visibility", "errorName"];
const DURATION_FIELDS = ["queueWaitMs", "executionMs"];

function redact(value, redactions) {
  let result = value;
  for (const redaction of [...redactions].filter(Boolean).sort((a, b) => b.length - a.length)) {
    result = result.split(String(redaction)).join("[redacted]");
  }
  return result.replace(/(serial(?:number)?\s*[:=]\s*)[a-z0-9-]+/gi, "$1[redacted]");
}

function text(value, maximumLength, redactions) {
  if (typeof value !== "string") return null;
  return redact(value.slice(0, maximumLength), redactions);
}

function duration(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

export function sanitizeDiagnosticEvent(event, redactions = []) {
  if (!event || typeof event !== "object" || Array.isArray(event)) return null;
  const sanitized = {};
  if (typeof event.timestamp === "string" && Number.isFinite(Date.parse(event.timestamp))) {
    sanitized.timestamp = text(event.timestamp, 40, redactions);
  }
  if (typeof event.generation === "number" && Number.isFinite(event.generation)) {
    sanitized.generation = event.generation;
  } else if (typeof event.generation === "string") {
    sanitized.generation = text(event.generation, 80, redactions);
  }
  for (const field of TEXT_FIELDS) {
    const value = text(event[field], field === "errorName" ? 80 : 120, redactions);
    if (value !== null) sanitized[field] = value;
  }
  for (const field of DURATION_FIELDS) {
    sanitized[field] = duration(event[field]);
  }
  const errorMessage = text(event.errorMessage, 500, redactions);
  if (errorMessage !== null) sanitized.errorMessage = errorMessage;
  if (typeof event.errorCode === "number" && Number.isFinite(event.errorCode)) {
    sanitized.errorCode = event.errorCode;
  } else {
    const errorCode = text(event.errorCode, 80, redactions);
    if (errorCode !== null) sanitized.errorCode = errorCode;
  }
  return sanitized;
}

export class BleDiagnostics {
  constructor({
    readValue = readLocalValue,
    writeValue = writeLocalValue,
    now = () => new Date(),
    limit = 200,
    redactions = () => []
  } = {}) {
    this.readValue = readValue;
    this.writeValue = writeValue;
    this.now = now;
    this.limit = limit;
    this.redactions = redactions;
    this.redactionHistory = new Set();
    this.events = [];
    this.dirty = false;
    this.version = 0;
  }

  redactionValues() {
    let current = [];
    try {
      current = this.redactions();
    } catch {}
    for (const value of current) {
      if (value) this.redactionHistory.add(String(value));
    }
    return [...this.redactionHistory];
  }

  async load() {
    const stored = await this.readValue(LOCAL_KEYS.bleDiagnostics, []);
    const redactions = this.redactionValues();
    this.events = (Array.isArray(stored) ? stored : [])
      .map(event => sanitizeDiagnosticEvent(event, redactions))
      .filter(Boolean)
      .slice(-this.limit);
    this.dirty = false;
    this.version += 1;
    return this.snapshot();
  }

  record(event) {
    const redactions = this.redactionValues();
    const sanitized = sanitizeDiagnosticEvent({
      timestamp: this.now().toISOString(),
      ...event
    }, redactions);
    if (!sanitized) return null;
    this.events.push(sanitized);
    this.events = this.events.slice(-this.limit);
    this.dirty = true;
    this.version += 1;
    return structuredClone(sanitized);
  }

  snapshot() {
    return structuredClone(this.events);
  }

  async flush() {
    if (!this.dirty) return;
    const version = this.version;
    const events = this.snapshot();
    await this.writeValue(LOCAL_KEYS.bleDiagnostics, events);
    if (this.version === version) this.dirty = false;
  }

  createReport() {
    return JSON.stringify({
      schemaVersion: 1,
      appVersion: APP_VERSION,
      exportedAt: this.now().toISOString(),
      events: this.snapshot()
    }, null, 2);
  }

  async exportReport() {
    await this.flush();
    return this.createReport();
  }

  async clear() {
    this.events = [];
    this.dirty = true;
    this.version += 1;
    await this.flush();
  }
}
