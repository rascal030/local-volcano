import test from "node:test";
import assert from "node:assert/strict";
import { ActiveFillClock } from "../timing.js";

test("active-fill clock measures monotonic active time across pauses", () => {
  let now = 1000;
  const clock = new ActiveFillClock(() => now);
  clock.start();
  now += 1500;
  assert.equal(clock.elapsed(), 1500);
  assert.equal(clock.pause(), 1500);
  now += 5000;
  assert.equal(clock.elapsed(), 1500);
  clock.start();
  now += 2250;
  assert.equal(clock.elapsed(), 3750);
  assert.equal(clock.pause(), 3750);
});

test("active-fill clock rejects invalid state transitions", () => {
  const clock = new ActiveFillClock(() => 0);
  assert.throws(() => clock.pause(), /not running/);
  clock.start();
  assert.throws(() => clock.start(), /already running/);
  clock.reset();
  assert.equal(clock.elapsed(), 0);
  assert.equal(clock.running, false);
});
