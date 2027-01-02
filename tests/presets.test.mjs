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
import { APP_VERSION } from "../version.js";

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

test("default compensation preserves the calibrated schedule exactly", async () => {
  const catalog = await bootstrapCatalog();
  const implicit = calculatePresetSchedule(catalog.presets[0], 33000);
  const explicit = calculatePresetSchedule(catalog.presets[0], 33000, { deflationCompensationMs: 0 });
  assert.deepEqual(explicit, implicit);
  assert.equal(implicit.calibratedDurationMs, 33000);
  assert.equal(implicit.totalCompensationMs, 0);
  assert.equal(implicit.totalDurationMs, 33000);
  assert.deepEqual(implicit.steps.map(step => step.baseDurationMs), [6600, 6600, 6600, 6600, 6600]);
  assert.deepEqual(implicit.steps.map(step => step.compensationMs), [0, 0, 0, 0, 0]);
});

test("500 ms top-up is added after every calibrated share with exact boundaries", async () => {
  const catalog = await bootstrapCatalog();
  const schedule = calculatePresetSchedule(catalog.presets[0], 33000, { deflationCompensationMs: 500 });
  assert.deepEqual(schedule.steps.map(step => step.baseDurationMs), [6600, 6600, 6600, 6600, 6600]);
  assert.deepEqual(schedule.steps.map(step => step.compensationMs), [500, 500, 500, 500, 500]);
  assert.deepEqual(schedule.steps.map(step => step.durationMs), [7100, 7100, 7100, 7100, 7100]);
  assert.deepEqual(schedule.steps.map(step => step.startMs), [0, 7100, 14200, 21300, 28400]);
  assert.deepEqual(schedule.steps.map(step => step.endMs), [7100, 14200, 21300, 28400, 35500]);
  assert.equal(schedule.calibratedDurationMs, 33000);
  assert.equal(schedule.deflationCompensationMs, 500);
  assert.equal(schedule.totalCompensationMs, 2500);
  assert.equal(schedule.totalDurationMs, 35500);
});

test("top-up preserves cumulative base rounding without duration drift", () => {
  const preset = {
    id: "rounding",
    name: "Rounding",
    steps: [
      { temperatureC: 175, sharePercent: 33.33 },
      { temperatureC: 180, sharePercent: 33.33 },
      { temperatureC: 185, sharePercent: 33.34 }
    ]
  };
  const schedule = calculatePresetSchedule(preset, 1000, { deflationCompensationMs: 500 });
  assert.deepEqual(schedule.steps.map(step => step.baseDurationMs), [333, 334, 333]);
  assert.deepEqual(schedule.steps.map(step => step.durationMs), [833, 834, 833]);
  assert.deepEqual(schedule.steps.map(step => step.startMs), [0, 833, 1667]);
  assert.deepEqual(schedule.steps.map(step => step.endMs), [833, 1667, 2500]);
  assert.equal(schedule.totalCompensationMs, 1500);
  assert.equal(schedule.totalDurationMs, 2500);
});

test("invalid compensation is rejected before a schedule is returned", async () => {
  const catalog = await bootstrapCatalog();
  for (const value of [-1, 0.5, 10001, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => calculatePresetSchedule(catalog.presets[0], 33000, { deflationCompensationMs: value }), /integer from 0 through 10000 ms/);
  }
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
  assert.equal(requests[0].url, `./presets.json?v=${APP_VERSION}`);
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
