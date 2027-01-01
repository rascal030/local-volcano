import test from "node:test";
import assert from "node:assert/strict";
import { CalibrationRepository, validateCalibrationProfile } from "../calibration-store.js";
import { LOCAL_KEYS } from "../store.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    readValue: async (key, fallback = null) => values.has(key) ? structuredClone(values.get(key)) : fallback,
    writeValue: async (key, value) => values.set(key, structuredClone(value))
  };
}

function repository(storage) {
  let id = 0;
  return new CalibrationRepository({
    readValue: storage.readValue,
    writeValue: storage.writeValue,
    now: () => new Date("2027-01-01T12:00:00Z"),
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
