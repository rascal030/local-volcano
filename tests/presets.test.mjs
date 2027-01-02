import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  GitPresetSource,
  LocalPresetSource,
  calculatePresetSchedule,
  loadPresetCatalog,
  normalizePresetCatalog,
  validatePresetCatalog
} from "../presets.js";

async function bootstrapCatalog() {
  return JSON.parse(await readFile(new URL("../presets.json", import.meta.url), "utf8"));
}

test("bootstrap presets are valid and contain only public fields", async () => {
  const catalog = await bootstrapCatalog();
  assert.deepEqual(validatePresetCatalog(catalog), []);
  assert.equal(catalog.presets.length, 2);
  assert.deepEqual(catalog.presets[0].steps.map(step => step.temperatureC), [175, 178, 181, 184, 187]);
  assert.deepEqual(catalog.presets[0].steps.map(step => step.sharePercent), [20, 20, 20, 20, 20]);
});

test("unknown fields are rejected to prevent accidental private metadata in Git", async () => {
  const catalog = await bootstrapCatalog();
  catalog.presets[0].serialNumber = "private";
  assert.match(validatePresetCatalog(catalog).join(" "), /unsupported field serialNumber/);
});

test("preset shares must total exactly 100 percent", async () => {
  const catalog = await bootstrapCatalog();
  catalog.presets[0].steps[0].sharePercent = 21;
  assert.match(validatePresetCatalog(catalog).join(" "), /exactly 100\.00%/);
});

test("schedule uses cumulative rounding and preserves total active-fill time", async () => {
  const catalog = await bootstrapCatalog();
  const schedule = calculatePresetSchedule(catalog.presets[0], 33000);
  assert.deepEqual(schedule.steps.map(step => Math.round(step.durationMs / 1000)), [7, 7, 7, 7, 7]);
  assert.deepEqual(schedule.steps.map(step => step.durationMs), [6600, 6600, 6600, 6600, 6600]);
  assert.equal(schedule.steps.at(-1).endMs, 33000);
  assert.equal(schedule.steps.reduce((total, step) => total + step.durationMs, 0), 33000);
});

test("Git source downloads and validates the bootstrap catalog", async () => {
  const catalog = await bootstrapCatalog();
  const requests = [];
  const source = new GitPresetSource({
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return { ok: true, json: async () => catalog };
    }
  });
  assert.deepEqual(await source.list(), normalizePresetCatalog(catalog));
  assert.equal(requests[0].options.cache, "no-cache");
});

test("default Git fetch preserves the browser global receiver", async () => {
  const catalog = await bootstrapCatalog();
  const originalFetch = globalThis.fetch;
  try {
    globalThis.fetch = async function () {
      assert.equal(this, globalThis);
      return { ok: true, json: async () => catalog };
    };
    const source = new GitPresetSource();
    assert.deepEqual(await source.list(), normalizePresetCatalog(catalog));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("preset source can later switch from bootstrap to local without changing consumers", async () => {
  const catalog = await bootstrapCatalog();
  const bootstrapSource = new GitPresetSource({ fetchImpl: async () => ({ ok: true, json: async () => catalog }) });
  const localSource = new LocalPresetSource({ readCatalog: async () => catalog });
  assert.equal((await loadPresetCatalog({ bootstrapSource, localSource, source: "bootstrap" })).presets.length, 2);
  assert.equal((await loadPresetCatalog({ bootstrapSource, localSource, source: "local" })).presets.length, 2);
  await assert.rejects(loadPresetCatalog({ bootstrapSource, source: "local" }), /not configured/);
});
