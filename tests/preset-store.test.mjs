import test from "node:test";
import assert from "node:assert/strict";
import { PresetRepository } from "../preset-store.js";
import { LOCAL_KEYS } from "../store.js";

function createStorage(initial = {}) {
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

function repository(storage) {
  let id = 0;
  return new PresetRepository({
    readValue: storage.readValue,
    writeValue: storage.writeValue,
    createId: () => `preset-${++id}`
  });
}

function steps(...values) {
  return values.map(([temperatureC, sharePercent]) => ({ temperatureC, sharePercent }));
}

function catalog(presets) {
  return { schemaVersion: 1, presets };
}

test("local presets create, update with stable IDs, delete, and reload", async () => {
  const storage = createStorage();
  const first = repository(storage);
  assert.equal(await first.load(), null);
  const created = await first.createPreset({ name: "  Morning recipe  ", steps: steps([175, 50], [185, 50]) });
  assert.equal(created.id, "preset-1");
  assert.equal(created.name, "Morning recipe");
  assert.equal(storage.values.has(LOCAL_KEYS.localPresets), true);

  const updated = await first.updatePreset(created.id, { name: "Renamed recipe", steps: steps([170, 25], [180, 25], [190, 50]) });
  assert.equal(updated.id, created.id);
  assert.equal(updated.steps.length, 3);

  const second = repository(storage);
  assert.deepEqual(await second.load(), catalog([updated]));
  await second.deletePreset(created.id);
  assert.deepEqual(second.snapshot(), catalog([]));
  const third = repository(storage);
  assert.deepEqual(await third.load(), catalog([]));
  await assert.rejects(third.deletePreset("missing"), /does not exist/);
});

test("bootstrap import persists a normalized independent catalog", async () => {
  const storage = createStorage();
  const repo = repository(storage);
  await repo.load();
  const bootstrap = catalog([{ id: "git-recipe", name: " Git recipe ", steps: steps([180, 100]) }]);
  const imported = await repo.importCatalog(bootstrap);
  assert.deepEqual(imported, catalog([{ id: "git-recipe", name: "Git recipe", steps: steps([180, 100]) }]));
  bootstrap.presets[0].name = "Changed later";
  assert.equal(repo.snapshot().presets[0].name, "Git recipe");
  assert.deepEqual(await repository(storage).load(), imported);
});

test("local preset validation enforces catalog, step, and exact-share limits", async () => {
  const storage = createStorage();
  const repo = repository(storage);
  await repo.load();
  const valid = { id: "valid", name: "Valid", steps: steps([180, 100]) };
  const invalidCatalogs = [
    catalog(Array.from({ length: 6 }, (_, index) => ({ ...valid, id: `preset-${index}` }))),
    catalog([{ ...valid, name: "" }]),
    catalog([{ ...valid, name: "x".repeat(81) }]),
    catalog([{ ...valid, id: "Invalid_ID" }]),
    catalog([{ ...valid, steps: [] }]),
    catalog([{ ...valid, steps: Array.from({ length: 13 }, () => ({ temperatureC: 180, sharePercent: 100 / 13 })) }]),
    catalog([{ ...valid, steps: steps([39, 100]) }]),
    catalog([{ ...valid, steps: steps([231, 100]) }]),
    catalog([{ ...valid, steps: steps([175, 33.33], [180, 33.33], [185, 33.33]) }]),
    catalog([{ ...valid, steps: steps([175, 0], [185, 100]) }]),
    catalog([valid, valid])
  ];
  for (const candidate of invalidCatalogs) {
    await assert.rejects(repo.importCatalog(candidate));
  }
  assert.equal(repo.snapshot(), null);
  assert.equal(storage.values.has(LOCAL_KEYS.localPresets), false);
});

test("failed preset writes do not mutate memory or stored state", async () => {
  const storage = createStorage();
  const repo = repository(storage);
  await repo.load();
  const created = await repo.createPreset({ name: "Original", steps: steps([180, 100]) });
  const before = repo.snapshot();
  const storedBefore = structuredClone(storage.values.get(LOCAL_KEYS.localPresets));
  storage.failWrites = true;
  await assert.rejects(repo.updatePreset(created.id, { name: "Not saved", steps: steps([190, 100]) }), /storage failed/);
  await assert.rejects(repo.createPreset({ name: "Also not saved", steps: steps([180, 100]) }), /storage failed/);
  await assert.rejects(repo.deletePreset(created.id), /storage failed/);
  await assert.rejects(repo.importCatalog(catalog([])), /storage failed/);
  assert.deepEqual(repo.snapshot(), before);
  assert.deepEqual(storage.values.get(LOCAL_KEYS.localPresets), storedBefore);
});

test("invalid stored local presets fail closed", async () => {
  const storage = createStorage({
    [LOCAL_KEYS.localPresets]: catalog([{ id: "bad", name: "Bad", steps: steps([180, 99]) }])
  });
  const repo = repository(storage);
  await assert.rejects(repo.load(), /exactly 100/);
  assert.equal(repo.snapshot(), null);
});
