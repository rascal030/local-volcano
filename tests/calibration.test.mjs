import test from "node:test";
import assert from "node:assert/strict";
import { CalibrationSession } from "../calibration.js";
import { FakeControl, fakeTime } from "./fake-control.js";

function options(control, time, overrides = {}) {
  return {
    control,
    now: time.now,
    delayFn: time.delayFn,
    toleranceC: 0,
    dwellMs: 0,
    timeoutMs: 1000,
    pollIntervalMs: 100,
    ...overrides
  };
}

test("guided calibration measures active fill time and stops both actuators", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const session = new CalibrationSession(options(control, time));
  await session.start(180);
  assert.equal(session.state, "ready");
  assert.equal(await session.startFilling(), true);
  time.advance(4200);
  const result = await session.markFull();
  assert.equal(result.fullFillMs, 4200);
  assert.equal(session.state, "complete");
  assert.equal(control.heater, false);
  assert.equal(control.pump, false);
});

test("backgrounding aborts calibration while heating", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const session = new CalibrationSession(options(control, time));
  await session.start(180);
  await session.handleVisibility(true);
  assert.equal(session.state, "aborted");
  assert.equal(control.heater, false);
});

test("unconfirmed stop prevents a calibration result", async () => {
  const control = new FakeControl();
  const time = fakeTime();
  const session = new CalibrationSession(options(control, time));
  await session.start(180);
  await session.startFilling();
  time.advance(1000);
  control.failStop = true;
  await assert.rejects(session.markFull(), /not saved/);
  assert.equal(session.state, "unknown");
  assert.throws(() => session.start(180), /unknown/);
});
