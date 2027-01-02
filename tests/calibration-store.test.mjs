import test from "node:test";
import assert from "node:assert/strict";
import { CalibrationRepository, validateCalibrationProfile } from "../calibration-store.js";
import { LOCAL_KEYS } from "../store.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  const storage = {
    values,
    failWrites: false,
    readValue: async (key, fallback = null) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    writeValue: async (key, value) => {
      if (storage.failWrites) throw new Error("storage failed");
      values.set(key, structuredClone(value));
    }
  };
  return storage;
}

function repository(storage, now = () => new Date("2027-01-01T12:00:00Z")) {
  let id = 0;
  return new CalibrationRepository({
    readValue: storage.readValue,
    writeValue: storage.writeValue,
    now,
    createId: () => `profile-${++id}`
  });
}

test("calibration profiles save and reload automatically", async () => {
  const storage = memoryStorage();
  const first = repository(storage);
  await first.load();
  const created = await first.createProfile({
    name: "5 L balloon",
    nominalCapacityMl: 5000,
    referenceTemperatureC: 180,
    fullFillMs: 35000
  });
  assert.equal(first.activeProfile.id, created.id);
  const second = repository(storage);
  await second.load();
  assert.equal(second.activeProfile.fullFillMs, 35000);
  await second.recalibrate(created.id, 42000);
  assert.equal(second.activeProfile.fullFillMs, 42000);
  assert.equal(storage.values.has(LOCAL_KEYS.calibrationState), true);
});

test("legacy calibration migrates without deleting the legacy workspace", async () => {
  const legacy = {
    calibration: {
      balloonName: "Legacy balloon",
      nominalCapacityMl: 5000,
      referenceTemperatureC: 180,
      fullFillMs: 35000
    }
  };
  const storage = memoryStorage({ [LOCAL_KEYS.legacyWorkspace]: legacy });
  const repo = repository(storage);
  await repo.load();
  assert.equal(repo.activeProfile.name, "Legacy balloon");
  assert.equal(repo.activeProfile.fullFillMs, 35000);
  assert.deepEqual(storage.values.get(LOCAL_KEYS.legacyWorkspace), legacy);
});

test("invalid calibration values are rejected", () => {
  assert.match(validateCalibrationProfile({
    id: "bad",
    name: "Bad",
    nominalCapacityMl: 5000,
    referenceTemperatureC: 180,
    fullFillMs: 0,
    createdAt: "2027-01-01T12:00:00Z"
  }).join(" "), /positive integer/);
});

test("direct calibration edits preserve identity, persist every field, and reload", async () => {
  const storage = memoryStorage();
  let currentTime = "2027-01-01T12:00:00Z";
  const first = repository(storage, () => new Date(currentTime));
  await first.load();
  const created = await first.createProfile({
    name: "Original balloon",
    nominalCapacityMl: 5000,
    referenceTemperatureC: 180,
    fullFillMs: 33000
  });
  currentTime = "2027-01-01T13:00:00Z";
  const updated = await first.updateProfile(created.id, {
    name: "  Edited balloon  ",
    nominalCapacityMl: 3000,
    referenceTemperatureC: 175,
    fullFillMs: 27500
  });
  assert.equal(updated.id, created.id);
  assert.equal(updated.createdAt, created.createdAt);
  assert.equal(updated.updatedAt, "2027-01-01T13:00:00.000Z");
  assert.equal(updated.name, "Edited balloon");
  assert.equal(updated.nominalCapacityMl, 3000);
  assert.equal(updated.referenceTemperatureC, 175);
  assert.equal(updated.fullFillMs, 27500);
  assert.equal(first.activeProfile.id, created.id);

  const second = repository(storage);
  await second.load();
  assert.deepEqual(second.activeProfile, updated);
});

test("direct calibration edits reject every invalid editable field without mutation", async () => {
  const storage = memoryStorage();
  const repo = repository(storage);
  await repo.load();
  const created = await repo.createProfile({
    name: "Valid balloon",
    nominalCapacityMl: 5000,
    referenceTemperatureC: 180,
    fullFillMs: 33000
  });
  const before = repo.snapshot();
  const invalidUpdates = [
    { name: "" },
    { name: "x".repeat(81) },
    { nominalCapacityMl: 0 },
    { nominalCapacityMl: Number.NaN },
    { referenceTemperatureC: 39 },
    { referenceTemperatureC: 231 },
    { fullFillMs: 0 },
    { fullFillMs: 1000.5 },
    { fullFillMs: Number.NaN }
  ];
  for (const update of invalidUpdates) {
    await assert.rejects(repo.updateProfile(created.id, {
      name: created.name,
      nominalCapacityMl: created.nominalCapacityMl,
      referenceTemperatureC: created.referenceTemperatureC,
      fullFillMs: created.fullFillMs,
      ...update
    }));
    assert.deepEqual(repo.snapshot(), before);
  }
  await assert.rejects(repo.updateProfile("missing", created), /does not exist/);
});

test("failed calibration writes never mutate in-memory state", async () => {
  const storage = memoryStorage();
  const repo = repository(storage);
  await repo.load();
  const first = await repo.createProfile({
    name: "First balloon",
    nominalCapacityMl: 5000,
    referenceTemperatureC: 180,
    fullFillMs: 33000
  });
  const second = await repo.createProfile({
    name: "Second balloon",
    nominalCapacityMl: 3000,
    referenceTemperatureC: 175,
    fullFillMs: 27000
  });
  await repo.setActiveProfile(first.id);
  const before = repo.snapshot();
  const storedBefore = structuredClone(storage.values.get(LOCAL_KEYS.calibrationState));
  storage.failWrites = true;
  await assert.rejects(repo.updateProfile(first.id, { ...first, fullFillMs: 30000 }), /storage failed/);
  await assert.rejects(repo.recalibrate(first.id, 31000), /storage failed/);
  await assert.rejects(repo.setActiveProfile(second.id), /storage failed/);
  await assert.rejects(repo.createProfile({
    name: "Unsaved balloon",
    nominalCapacityMl: 1000,
    referenceTemperatureC: 180,
    fullFillMs: 10000
  }), /storage failed/);
  assert.deepEqual(repo.snapshot(), before);
  assert.deepEqual(storage.values.get(LOCAL_KEYS.calibrationState), storedBefore);
});
