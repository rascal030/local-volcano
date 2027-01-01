import test from "node:test";
import assert from "node:assert/strict";
import { BleOperationQueue } from "../ble-queue.js";

const delay = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

test("queue serializes operations", async () => {
  const queue = new BleOperationQueue({ defaultTimeoutMs: 200 });
  let active = 0;
  let maximumActive = 0;
  const order = [];
  const operation = async name => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    order.push(`start:${name}`);
    await delay(5);
    order.push(`end:${name}`);
    active -= 1;
    return name;
  };

  const results = await Promise.all([
    queue.run("first", () => operation("first")),
    queue.run("second", () => operation("second"))
  ]);
  assert.deepEqual(results, ["first", "second"]);
  assert.equal(maximumActive, 1);
  assert.deepEqual(order, ["start:first", "end:first", "start:second", "end:second"]);
});

test("queued timeout cancels the write before it can start", async () => {
  const gate = deferred();
  const writes = [];
  const queue = new BleOperationQueue({ defaultTimeoutMs: 200 });
  const first = queue.run("first", async () => {
    writes.push("first");
    await gate.promise;
  }, { timeoutMs: 100 });
  const second = queue.run("second", async () => {
    writes.push("second");
  }, { timeoutMs: 10 });
  const secondOutcome = second.then(() => "resolved", error => error.message);

  await delay(20);
  assert.match(await secondOutcome, /timed out/);
  gate.resolve();
  await first;
  await queue.tail;
  assert.deepEqual(writes, ["first"]);
  assert.equal(queue.state, "active");
});

test("running timeout taints the generation and suppresses late success", async () => {
  const gate = deferred();
  const states = [];
  let transportActivities = 0;
  const queue = new BleOperationQueue({
    defaultTimeoutMs: 100,
    onStateChange: event => states.push(event.type),
    onTransportActivity: () => { transportActivities += 1; }
  });
  const pending = queue.run("write", () => gate.promise, { timeoutMs: 10 });
  const outcome = pending.then(() => "resolved", error => error.message);
  assert.match(await outcome, /timed out/);
  assert.equal(queue.state, "uncertain");
  assert.deepEqual(states, ["uncertain"]);
  await assert.rejects(queue.run("routine", async () => "routine"), /uncertain/);

  gate.resolve("late");
  await queue.tail;
  assert.equal(transportActivities, 0);
  assert.equal(await queue.run("stop", async () => "stopped", {
    kind: "safe-stop",
    allowWhenUncertain: true
  }), "stopped");
});

test("safe stop remains serialized behind an uncertain operation while routine work is cancelled", async () => {
  const gate = deferred();
  const writes = [];
  const queue = new BleOperationQueue({ defaultTimeoutMs: 200 });
  const first = queue.run("first", async () => {
    writes.push("first");
    await gate.promise;
  }, { timeoutMs: 10 });
  const routine = queue.run("routine", async () => {
    writes.push("routine");
  });
  const stop = queue.run("stop", async () => {
    writes.push("stop");
    return "stopped";
  }, { kind: "safe-stop", allowWhenUncertain: true });
  const firstOutcome = first.then(() => "resolved", error => error.code);
  const routineOutcome = routine.then(() => "resolved", error => error.code);

  await delay(20);
  assert.equal(await firstOutcome, "timeout");
  assert.equal(await routineOutcome, "connection_uncertain");
  gate.resolve();
  await queue.tail;
  assert.equal(await stop, "stopped");
  assert.deepEqual(writes, ["first", "stop"]);
});

test("invalidate rejects active and queued work and ignores late completion", async () => {
  const gate = deferred();
  const writes = [];
  const queue = new BleOperationQueue({ defaultTimeoutMs: 200 });
  const first = queue.run("first", async () => {
    writes.push("first");
    await gate.promise;
  });
  const second = queue.run("second", async () => {
    writes.push("second");
  });
  const firstOutcome = first.then(() => "resolved", error => error.code);
  const secondOutcome = second.then(() => "resolved", error => error.code);
  await delay(0);
  queue.invalidate("test-disconnect");

  assert.equal(await firstOutcome, "connection_invalidated");
  assert.equal(await secondOutcome, "connection_invalidated");
  gate.resolve();
  await queue.tail;
  assert.deepEqual(writes, ["first"]);
  await assert.rejects(queue.run("after", async () => "after"), /no longer active/);
});

test("operation errors preserve stage and browser details", async () => {
  const events = [];
  const queue = new BleOperationQueue({
    defaultTimeoutMs: 100,
    diagnostics: { record: event => events.push(event) }
  });
  const browserError = new Error("numeric failure");
  browserError.name = "NetworkError";
  browserError.code = 2;

  await assert.rejects(queue.run("confirm", async () => { throw browserError; }), error => {
    assert.equal(error.stage, "confirm");
    assert.equal(error.browserName, "NetworkError");
    assert.equal(error.browserCode, 2);
    assert.match(error.message, /numeric failure/);
    return true;
  });
  assert.equal(queue.state, "uncertain");
  const errorEvent = events.find(event => event.outcome === "error");
  assert.equal(errorEvent.stage, "confirm");
  assert.equal(errorEvent.errorName, "NetworkError");
  assert.equal(errorEvent.errorMessage, "numeric failure");
  assert.equal(errorEvent.errorCode, 2);
});

test("diagnostic failures do not break GATT operations", async () => {
  const queue = new BleOperationQueue({
    diagnostics: { record: () => { throw new Error("storage failed"); } },
    defaultTimeoutMs: 100
  });
  assert.equal(await queue.run("read", async () => "value"), "value");
});
