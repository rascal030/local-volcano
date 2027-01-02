import test from "node:test";
import assert from "node:assert/strict";
import { BleDiagnostics, sanitizeDiagnosticEvent } from "../ble-diagnostics.js";
import { LOCAL_KEYS } from "../store.js";
import { APP_VERSION } from "../version.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    readValue: async (key, fallback = null) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    writeValue: async (key, value) => values.set(key, structuredClone(value))
  };
}

function diagnostics(storage, overrides = {}) {
  return new BleDiagnostics({
    readValue: storage.readValue,
    writeValue: storage.writeValue,
    now: () => new Date("2027-01-01T12:00:00Z"),
    redactions: () => ["SERIAL123", "Private balloon"],
    ...overrides
  });
}

test("diagnostic events use a whitelist and redact private values", async () => {
  const storage = memoryStorage();
  const log = diagnostics(storage);
  log.record({
    generation: 3,
    stage: "status.read",
    operation: "routine",
    outcome: "error",
    queueWaitMs: 12,
    executionMs: 4,
    errorName: "NetworkError",
    errorMessage: "SERIAL123 Private balloon serialNumber=ABC-123",
    errorCode: 2,
    serialNumber: "SERIAL123",
    rawPayload: { secret: true },
    temperature: 180,
    calibration: { name: "Private balloon" }
  });

  const [event] = log.snapshot();
  assert.equal(event.timestamp, "2027-01-01T12:00:00.000Z");
  assert.equal(event.generation, 3);
  assert.equal(event.queueWaitMs, 12);
  assert.equal(event.executionMs, 4);
  assert.equal(event.errorCode, 2);
  assert.doesNotMatch(event.errorMessage, /SERIAL123|Private balloon|ABC-123/);
  assert.equal("serialNumber" in event, false);
  assert.equal("rawPayload" in event, false);
  assert.equal("temperature" in event, false);
  assert.equal("calibration" in event, false);

  await log.flush();
  assert.equal(storage.values.has(LOCAL_KEYS.bleDiagnostics), true);
  const restored = diagnostics(storage);
  await restored.load();
  assert.deepEqual(restored.snapshot(), log.snapshot());
});

test("redactions persist after the active identity is cleared", () => {
  let current = ["SERIAL123"];
  const log = new BleDiagnostics({
    readValue: async (key, fallback) => fallback,
    writeValue: async () => {},
    redactions: () => current
  });
  log.record({ stage: "identity.read", errorMessage: "failed SERIAL123" });
  current = [];
  log.record({ stage: "identity.read", errorMessage: "late SERIAL123" });
  assert.deepEqual(log.snapshot().map(event => event.errorMessage), ["failed [redacted]", "late [redacted]"]);
});

test("diagnostic retention is bounded", () => {
  const log = diagnostics(memoryStorage(), { limit: 3 });
  for (let generation = 1; generation <= 5; generation += 1) {
    log.record({ generation, stage: "read", outcome: "success" });
  }
  assert.deepEqual(log.snapshot().map(event => event.generation), [3, 4, 5]);
});

test("report creation is synchronous, export is copyable JSON, and clear removes local events", async () => {
  const storage = memoryStorage();
  const log = diagnostics(storage);
  log.record({ generation: 1, stage: "connect", outcome: "success", privateValue: "SERIAL123" });
  const immediateReport = JSON.parse(log.createReport());
  assert.equal(immediateReport.schemaVersion, 1);
  assert.equal(immediateReport.appVersion, APP_VERSION);
  assert.equal(immediateReport.events.length, 1);
  assert.equal(storage.values.has(LOCAL_KEYS.bleDiagnostics), false);
  const report = JSON.parse(await log.exportReport());
  assert.deepEqual(report, immediateReport);
  assert.equal("privateValue" in report.events[0], false);
  assert.doesNotMatch(JSON.stringify(report), /SERIAL123/);

  await log.clear();
  assert.deepEqual(log.snapshot(), []);
  assert.deepEqual(storage.values.get(LOCAL_KEYS.bleDiagnostics), []);
});

test("invalid stored events and fields are sanitized", () => {
  const event = sanitizeDiagnosticEvent({
    timestamp: "not-a-date",
    generation: "generation-1",
    queueWaitMs: -1,
    executionMs: Number.NaN,
    errorMessage: 42,
    errorCode: "2"
  });
  assert.equal("timestamp" in event, false);
  assert.equal(event.generation, "generation-1");
  assert.equal(event.queueWaitMs, null);
  assert.equal(event.executionMs, null);
  assert.equal("errorMessage" in event, false);
  assert.equal(event.errorCode, "2");
  assert.equal(sanitizeDiagnosticEvent(null), null);
});
