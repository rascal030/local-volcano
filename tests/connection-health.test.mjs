import test from "node:test";
import assert from "node:assert/strict";
import { canPollIdleStatus, createConnectionHealth, isHealthyForStart, reduceConnectionHealth } from "../connection-health.js";

test("connection becomes healthy only after a fresh status on the current attempt", () => {
  let state = createConnectionHealth();
  state = reduceConnectionHealth(state, { type: "connect-start", attemptId: 1 });
  assert.equal(state.status, "connecting");
  assert.equal(isHealthyForStart(state), false);
  state = reduceConnectionHealth(state, { type: "connect-success", attemptId: 1, timestamp: 1000 });
  assert.equal(state.status, "healthy");
  assert.equal(isHealthyForStart(state), true);

  const afterOldSuccess = reduceConnectionHealth(state, { type: "connect-success", attemptId: 2, timestamp: 1100 });
  assert.equal(afterOldSuccess, state);
});

test("simple staleness can be cleared by an explicit fresh status", () => {
  let state = createConnectionHealth();
  state = reduceConnectionHealth(state, { type: "connect-start", attemptId: 1 });
  state = reduceConnectionHealth(state, { type: "connect-success", attemptId: 1, timestamp: 1000 });
  state = reduceConnectionHealth(state, { type: "stale-check", attemptId: 1, timestamp: 1200 }, { staleAfterMs: 100 });
  assert.equal(state.status, "uncertain");
  assert.equal(state.tainted, false);
  assert.equal(isHealthyForStart(state), false);

  state = reduceConnectionHealth(state, { type: "fresh-status", attemptId: 1, timestamp: 1300 });
  assert.equal(state.status, "healthy");
  assert.equal(isHealthyForStart(state), true);
});

test("timeout taint requires a new connection generation", () => {
  let state = createConnectionHealth();
  state = reduceConnectionHealth(state, { type: "connect-start", attemptId: 1 });
  state = reduceConnectionHealth(state, { type: "connect-success", attemptId: 1, timestamp: 1000 });
  state = reduceConnectionHealth(state, { type: "command-failure", attemptId: 1, error: "timeout" });
  assert.equal(state.status, "uncertain");
  assert.equal(state.tainted, true);

  state = reduceConnectionHealth(state, { type: "fresh-status", attemptId: 1, timestamp: 1100 });
  assert.equal(state.status, "uncertain");
  state = reduceConnectionHealth(state, { type: "transport-activity", attemptId: 1, timestamp: 1200 });
  assert.equal(state.status, "uncertain");

  state = reduceConnectionHealth(state, { type: "connect-start", attemptId: 2 });
  state = reduceConnectionHealth(state, { type: "connect-success", attemptId: 2, timestamp: 1300 });
  assert.equal(state.status, "healthy");
  assert.equal(state.tainted, false);
  const afterOldEvent = reduceConnectionHealth(state, { type: "command-failure", attemptId: 1, error: "old" });
  assert.equal(afterOldEvent, state);
});

test("disconnect is terminal for the current generation", () => {
  let state = createConnectionHealth();
  state = reduceConnectionHealth(state, { type: "connect-start", attemptId: 1 });
  state = reduceConnectionHealth(state, { type: "connect-success", attemptId: 1, timestamp: 1000 });
  state = reduceConnectionHealth(state, { type: "disconnect", attemptId: 1, error: "lost" });
  assert.equal(state.status, "disconnected");
  assert.equal(state.tainted, true);
  assert.equal(state.error, "lost");

  assert.equal(reduceConnectionHealth(state, { type: "transport-activity", attemptId: 1, timestamp: 1100 }), state);
  assert.equal(reduceConnectionHealth(state, { type: "fresh-status", attemptId: 1, timestamp: 1100 }), state);
  assert.equal(reduceConnectionHealth(state, { type: "connect-success", attemptId: 1, timestamp: 1100 }), state);
});

test("idle polling requires a visible healthy idle generation without an in-flight poll", () => {
  const eligible = {
    attemptId: 1,
    idlePollAttemptId: null,
    connected: true,
    connecting: false,
    hasControl: true,
    hidden: false,
    health: "healthy",
    tainted: false,
    sequenceActive: false,
    manualCommandRunning: false
  };
  assert.equal(canPollIdleStatus(eligible), true);
  for (const override of [
    { attemptId: null },
    { idlePollAttemptId: 1 },
    { connected: false },
    { connecting: true },
    { hasControl: false },
    { hidden: true },
    { health: "uncertain" },
    { tainted: true },
    { sequenceActive: true },
    { manualCommandRunning: true }
  ]) {
    assert.equal(canPollIdleStatus({ ...eligible, ...override }), false, JSON.stringify(override));
  }
});
