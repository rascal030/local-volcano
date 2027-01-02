import test from "node:test";
import assert from "node:assert/strict";
import { LOCAL_KEYS } from "../store.js";
import { DEFAULT_SETTINGS, SETTING_LIMITS, normalizeSettings, validateSettings } from "../settings.js";
import { SettingsRepository } from "../settings-store.js";

function memoryStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  const reads = [];
  const writes = [];
  return {
    values,
    reads,
    writes,
    readValue: async (key, fallback = null) => {
      reads.push(key);
      return values.has(key) ? structuredClone(values.get(key)) : fallback;
    },
    writeValue: async (key, value) => {
      writes.push({ key, value: structuredClone(value) });
      values.set(key, structuredClone(value));
    }
  };
}

test("missing and partial settings load the 500 ms default", async () => {
  const storage = memoryStorage();
  const repository = new SettingsRepository(storage);
  assert.deepEqual(await repository.load(), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });
  assert.deepEqual(repository.snapshot(), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings({}), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });
  assert.deepEqual(storage.reads, [LOCAL_KEYS.settings]);
  assert.equal(storage.writes.length, 0);
});

test("compensation saves and reloads only under the local settings key", async () => {
  const storage = memoryStorage();
  const first = new SettingsRepository(storage);
  await first.load();
  assert.deepEqual(await first.setDeflationCompensation(750), { deflationCompensationMs: 750, lastPresetId: null, hapticFeedbackEnabled: true });
  assert.deepEqual(storage.writes, [{
    key: LOCAL_KEYS.settings,
    value: { deflationCompensationMs: 750, lastPresetId: null, hapticFeedbackEnabled: true }
  }]);
  assert.deepEqual([...storage.values.keys()], [LOCAL_KEYS.settings]);

  const second = new SettingsRepository(storage);
  assert.deepEqual(await second.load(), { deflationCompensationMs: 750, lastPresetId: null, hapticFeedbackEnabled: true });
  assert.equal(await second.setDeflationCompensation(0).then(settings => settings.deflationCompensationMs), 0);
  assert.equal(await second.setDeflationCompensation(SETTING_LIMITS.maxDeflationCompensationMs).then(settings => settings.deflationCompensationMs), 10000);
});

test("last preset persists and legacy records gain a null default", async () => {
  const storage = memoryStorage({ [LOCAL_KEYS.settings]: { deflationCompensationMs: 500 } });
  const first = new SettingsRepository(storage);
  assert.deepEqual(await first.load(), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });
  assert.deepEqual(await first.setLastPreset("program-2"), { deflationCompensationMs: 500, lastPresetId: "program-2", hapticFeedbackEnabled: true });

  const second = new SettingsRepository(storage);
  assert.deepEqual(await second.load(), { deflationCompensationMs: 500, lastPresetId: "program-2", hapticFeedbackEnabled: true });
  assert.deepEqual(await second.setLastPreset(null), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });
  await assert.rejects(second.setLastPreset("Invalid ID"), /valid preset ID/);
  await assert.rejects(second.setLastPreset(undefined), /valid preset ID/);
  assert.deepEqual(second.snapshot(), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });

  const failing = new SettingsRepository({
    readValue: async () => null,
    writeValue: async () => { throw new Error("storage failed"); }
  });
  await failing.load();
  await assert.rejects(failing.setLastPreset("program-1"), /storage failed/);
  assert.deepEqual(failing.snapshot(), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });
});

test("invalid and unknown settings fail closed", async () => {
  for (const value of [-1, 0.5, 10001, Number.NaN, Number.POSITIVE_INFINITY, "500", null]) {
    assert.match(validateSettings({ deflationCompensationMs: value }).join(" "), /integer from 0 through 10000 ms/);
  }
  assert.match(validateSettings({ deflationCompensationMs: 500, serialNumber: "private" }).join(" "), /unsupported field serialNumber/);
  assert.match(validateSettings({ deflationCompensationMs: 500, hapticFeedbackEnabled: "yes" }).join(" "), /boolean/);
  assert.throws(() => normalizeSettings(null), /Settings must be an object/);

  const storage = memoryStorage({ [LOCAL_KEYS.settings]: { deflationCompensationMs: 500, privateValue: true } });
  const repository = new SettingsRepository(storage);
  await assert.rejects(repository.load(), /unsupported field privateValue/);
  assert.deepEqual(repository.snapshot(), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });
});

test("invalid updates and failed writes do not appear saved", async () => {
  const storage = memoryStorage();
  const repository = new SettingsRepository(storage);
  await repository.load();
  for (const value of [-1, 1.5, 10001]) {
    await assert.rejects(repository.setDeflationCompensation(value), /integer from 0 through 10000 ms/);
  }
  assert.equal(storage.writes.length, 0);
  assert.deepEqual(repository.snapshot(), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });

  const failing = new SettingsRepository({
    readValue: async () => null,
    writeValue: async () => { throw new Error("storage failed"); }
  });
  await failing.load();
  await assert.rejects(failing.setDeflationCompensation(800), /storage failed/);
  assert.deepEqual(failing.snapshot(), { deflationCompensationMs: 500, lastPresetId: null, hapticFeedbackEnabled: true });
});
