import test from "node:test";
import assert from "node:assert/strict";
import { PresetRunner } from "../execution.js";
import { FakeControl, fakeTime, manualDelay, waitForState } from "./fake-control.js";

const preset = {
  id: "two-steps",
  name: "Two steps",
  steps: [
    { temperatureC: 175, sharePercent: 50 },
    { temperatureC: 185, sharePercent: 50 }
  ]
};

function runnerOptions(control, time, overrides = {}) {
  return {
    control,
    now: time.now,
    delayFn: time.delayFn,
    toleranceC: 0,
    dwellMs: 0,
    timeoutMs: 1000,
    pollIntervalMs: 100,
    maxLateMs: 100,
    ...overrides
  };
}

test("runner pauses pump between temperature steps and finishes with both off", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const runner = new PresetRunner(runnerOptions(control, time));
  await runner.start(preset, 1000);
  assert.equal(runner.state, "complete");
  assert.equal(runner.elapsedMs, 1000);
  assert.equal(control.heater, false);
  assert.equal(control.pump, false);
  assert.deepEqual(control.calls.filter(call => /^(target|heater|pump|stop)/.test(call)), [
    "target:175",
    "heater:true",
    "pump:true",
    "pump:false",
    "target:185",
    "pump:true",
    "pump:false",
    "stop"
  ]);
});

test("runner adds the reviewed top-up to every filling step", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const runner = new PresetRunner(runnerOptions(control, time));
  await runner.start(preset, 1000, { deflationCompensationMs: 500 });
  assert.equal(runner.state, "complete");
  assert.equal(runner.elapsedMs, 2000);
  assert.deepEqual(runner.schedule.steps.map(step => step.baseDurationMs), [500, 500]);
  assert.deepEqual(runner.schedule.steps.map(step => step.durationMs), [1000, 1000]);
  assert.deepEqual(runner.schedule.steps.map(step => step.startMs), [0, 1000]);
  assert.deepEqual(runner.schedule.steps.map(step => step.endMs), [1000, 2000]);
  assert.equal(runner.schedule.totalCompensationMs, 1000);
  assert.equal(runner.schedule.totalDurationMs, 2000);
  assert.equal(runner.snapshot().totalDurationMs, 2000);
  assert.equal(control.heater, false);
  assert.equal(control.pump, false);
});

test("invalid compensation prevents all actuator commands", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const runner = new PresetRunner(runnerOptions(control, time));
  assert.throws(() => runner.start(preset, 1000, { deflationCompensationMs: -1 }), /integer from 0 through 10000 ms/);
  assert.equal(runner.state, "idle");
  assert.deepEqual(control.calls, []);
});

test("manual stop invalidates the active loop", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const manual = manualDelay();
  time.delayFn = manual.delayFn;
  const runner = new PresetRunner(runnerOptions(control, time));
  const loop = runner.start(preset, 1000);
  await waitForState(runner, "filling");
  await runner.stop();
  manual.release();
  await loop;
  assert.equal(runner.state, "stopped");
  assert.equal(control.heater, false);
  assert.equal(control.pump, false);
});

test("backgrounding aborts rather than catching up later", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const manual = manualDelay();
  time.delayFn = manual.delayFn;
  const runner = new PresetRunner(runnerOptions(control, time));
  const loop = runner.start(preset, 1000);
  await waitForState(runner, "filling");
  await runner.handleVisibility(true);
  manual.release();
  await loop;
  assert.equal(runner.state, "aborted");
  assert.match(runner.error, /background/);
  assert.equal(control.heater, false);
});

test("excessively late timer callback aborts", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  time.delayFn = async () => time.advance(1000);
  const runner = new PresetRunner(runnerOptions(control, time));
  await runner.start(preset, 100);
  assert.equal(runner.state, "aborted");
  assert.match(runner.error, /too late/);
  assert.equal(control.heater, false);
});

test("temperature timeout aborts and stops the heater", async () => {
  const control = new FakeControl({ autoReach: false });
  const time = fakeTime();
  const runner = new PresetRunner(runnerOptions(control, time, { timeoutMs: 200, pollIntervalMs: 20 }));
  await runner.start(preset, 1000);
  assert.equal(runner.state, "aborted");
  assert.match(runner.error, /safe timeout/);
  assert.equal(control.heater, false);
  assert.equal(control.pump, false);
});

test("fault during filling aborts the sequence", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const runner = new PresetRunner(runnerOptions(control, time));
  control.onRead = () => { control.fault = true; };
  await runner.start(preset, 1000);
  assert.equal(runner.state, "aborted");
  assert.match(runner.error, /fault/);
});

test("unconfirmed stop remains retryable", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const manual = manualDelay();
  time.delayFn = manual.delayFn;
  const runner = new PresetRunner(runnerOptions(control, time));
  const loop = runner.start(preset, 1000);
  await waitForState(runner, "filling");
  control.failStop = true;
  await runner.stop();
  assert.equal(runner.state, "unknown");
  control.failStop = false;
  await runner.stop();
  manual.release();
  await loop;
  assert.equal(runner.state, "stopped");
});
