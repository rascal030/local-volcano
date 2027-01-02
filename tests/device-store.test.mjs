import test from "node:test";
import assert from "node:assert/strict";
import { DeviceRepository, normalizeDeviceMetadata, validateDeviceMetadata } from "../device-store.js";
import { LOCAL_KEYS } from "../store.js";

function metadata(overrides = {}) {
  return {
    schemaVersion: 1,
    deviceId: " device-1 ",
    name: " S&B Volcano ",
    model: "Volcano Hybrid",
    serialNumber: "SERIAL123",
    firmware: "1.0",
    bleFirmware: "2.0",
    lastConnectedAt: "2027-01-02T00:00:00.000Z",
    ...overrides
  };
}

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    readValue: async (key, fallback = null) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    writeValue: async (key, value) => values.set(key, structuredClone(value))
  };
}

test("device metadata saves, normalizes, reloads, and clears only its own key", async () => {
  const storage = memoryStorage({ calibrationState: { profiles: [] } });
  const first = new DeviceRepository(storage);
  assert.equal(await first.load(), null);
  const saved = await first.save(metadata({ name: "  " }));
  assert.equal(saved.deviceId, "device-1");
  assert.equal(saved.name, null);
  assert.equal(saved.serialNumber, "SERIAL123");
  assert.deepEqual([...storage.values.keys()], ["calibrationState", LOCAL_KEYS.deviceMetadata]);

  const second = new DeviceRepository(storage);
  assert.deepEqual(await second.load(), saved);
  const snapshot = second.snapshot();
  snapshot.serialNumber = "changed";
  assert.equal(second.snapshot().serialNumber, "SERIAL123");
  await second.clear();
  assert.equal(second.snapshot(), null);
  assert.equal(storage.values.get(LOCAL_KEYS.deviceMetadata), null);
  assert.deepEqual(storage.values.get("calibrationState"), { profiles: [] });
});

test("nullable identity fields normalize to null", () => {
  const normalized = normalizeDeviceMetadata(metadata({
    name: undefined,
    model: null,
    serialNumber: " ",
    firmware: undefined,
    bleFirmware: null
  }));
  assert.equal(normalized.name, null);
  assert.equal(normalized.model, null);
  assert.equal(normalized.serialNumber, null);
  assert.equal(normalized.firmware, null);
  assert.equal(normalized.bleFirmware, null);
});

test("invalid metadata and unknown fields are rejected", async () => {
  const invalid = [
    metadata({ schemaVersion: 2 }),
    metadata({ deviceId: "" }),
    metadata({ deviceId: "x".repeat(129) }),
    metadata({ deviceId: "bad\u0000id" }),
    metadata({ name: 42 }),
    metadata({ serialNumber: "bad\u007fvalue" }),
    metadata({ lastConnectedAt: "not-a-date" }),
    metadata({ privateValue: true })
  ];
  for (const record of invalid) {
    assert.equal(validateDeviceMetadata(record).length > 0, true);
  }
  assert.deepEqual(validateDeviceMetadata(null), ["Device metadata must be an object."]);

  const repository = new DeviceRepository(memoryStorage({ [LOCAL_KEYS.deviceMetadata]: metadata({ privateValue: true }) }));
  await assert.rejects(repository.load(), /unsupported field privateValue/);
  assert.equal(repository.snapshot(), null);
});

test("failed saves and clears do not change in-memory metadata", async () => {
  const repository = new DeviceRepository({
    readValue: async () => null,
    writeValue: async () => { throw new Error("storage failed"); }
  });
  await repository.load();
  await assert.rejects(repository.save(metadata()), /storage failed/);
  assert.equal(repository.snapshot(), null);

  const stored = memoryStorage({ [LOCAL_KEYS.deviceMetadata]: metadata() });
  const failingClear = new DeviceRepository({
    readValue: stored.readValue,
    writeValue: async () => { throw new Error("storage failed"); }
  });
  await failingClear.load();
  await assert.rejects(failingClear.clear(), /storage failed/);
  assert.equal(failingClear.snapshot().deviceId, "device-1");
});
