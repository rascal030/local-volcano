import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateSchedule,
  createDefaultWorkspace,
  parseWorkspaceJson,
  serializeWorkspace,
  validateWorkspace
} from "../model.js";

test("default workspace is valid", () => {
  assert.deepEqual(validateWorkspace(createDefaultWorkspace()), []);
});

test("rounded example shares display as 10, 10, and 15 seconds at 35 seconds", () => {
  const schedule = calculateSchedule(createDefaultWorkspace());
  assert.deepEqual(schedule.steps.map(step => Math.round(step.durationMs / 1000)), [10, 10, 15]);
  assert.deepEqual(schedule.steps.map(step => step.durationMs), [10000, 9999, 15001]);
  assert.equal(schedule.totalDurationMs, 35000);
  assert.equal(schedule.steps.at(-1).endMs, 35000);
});

test("recalibration scales the same program without editing its shares", () => {
  const workspace = createDefaultWorkspace();
  workspace.calibration.fullFillMs = 50000;
  const schedule = calculateSchedule(workspace);
  assert.deepEqual(schedule.steps.map(step => step.durationMs), [14285, 14285, 21430]);
  assert.equal(schedule.steps.reduce((total, step) => total + step.durationMs, 0), 50000);
});

test("cumulative rounding prevents duration drift", () => {
  const workspace = createDefaultWorkspace();
  workspace.calibration.fullFillMs = 1000;
  workspace.program.steps = [
    { temperatureC: 175, sharePercent: 33.33 },
    { temperatureC: 180, sharePercent: 33.33 },
    { temperatureC: 185, sharePercent: 33.34 }
  ];
  const schedule = calculateSchedule(workspace);
  assert.deepEqual(schedule.steps.map(step => step.durationMs), [333, 334, 333]);
  assert.equal(schedule.steps.at(-1).endMs, 1000);
});

test("shares must total exactly 100 percent", () => {
  const workspace = createDefaultWorkspace();
  workspace.program.steps[0].sharePercent = 20;
  assert.match(validateWorkspace(workspace).join(" "), /must total exactly 100\.00%/);
  assert.throws(() => calculateSchedule(workspace), /must total exactly 100\.00%/);
});

test("temperatures outside the confirmed range are rejected", () => {
  const workspace = createDefaultWorkspace();
  workspace.program.steps[0].temperatureC = 231;
  assert.match(validateWorkspace(workspace).join(" "), /between 40 and 230/);
});

test("full-fill time must be positive", () => {
  const workspace = createDefaultWorkspace();
  workspace.calibration.fullFillMs = 0;
  assert.match(validateWorkspace(workspace).join(" "), /positive integer/);
});

test("JSON serialization round-trips a valid workspace", () => {
  const workspace = createDefaultWorkspace();
  workspace.program.name = "Renamed program";
  workspace.calibration.fullFillMs = 42000;
  const restored = parseWorkspaceJson(serializeWorkspace(workspace));
  assert.deepEqual(restored, workspace);
});

test("malformed JSON and unsupported schemas are rejected", () => {
  assert.throws(() => parseWorkspaceJson("{"), /Invalid JSON/);
  const workspace = createDefaultWorkspace();
  workspace.schemaVersion = 99;
  assert.throws(() => parseWorkspaceJson(JSON.stringify(workspace)), /Unsupported schemaVersion/);
});
