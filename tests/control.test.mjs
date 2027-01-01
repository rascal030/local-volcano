import test from "node:test";
import assert from "node:assert/strict";
import {
  VolcanoControl,
  encodeTargetTemperature,
  validateSafeStart
} from "../control.js";
import { VOLCANO_UUIDS } from "../volcano-ble.js";

function uint16(value) {
  const buffer = new ArrayBuffer(2);
  new DataView(buffer).setUint16(0, value, true);
  return buffer;
}

function temperature(value) {
  return uint16(Math.round(value * 10));
}

function createHarness({ timeoutMs = 100, confirmTimeoutMs = 20, deferWrite = null, confirmWrites = true, initiallyActive = false } = {}) {
  const state = {
    target: 180,
    current: 180,
    heater: initiallyActive,
    pump: initiallyActive,
    fault: false,
    serviceMode: false
  };
  const writes = [];
  let releaseWrite;
  const writeGate = new Promise(resolve => { releaseWrite = resolve; });

  function characteristic(name) {
    return {
      async writeValue(value) {
        writes.push(name);
        if (name === deferWrite) {
          await writeGate;
        }
        if (!confirmWrites) {
          return;
        }
        if (name === "target") {
          state.target = new DataView(value).getUint32(0, true) / 10;
        } else if (name === "heaterOn") {
          state.heater = true;
        } else if (name === "heaterOff") {
          state.heater = false;
          state.pump = false;
        } else if (name === "pumpOn") {
          state.pump = true;
        } else if (name === "pumpOff") {
          state.pump = false;
        }
      },
      async readValue() {
        if (name === "target") return temperature(state.target);
        if (name === "current") return temperature(state.current);
        if (name === "prjstat1") {
          const raw = (state.heater ? 0x0021 : 0) |
            (state.pump ? 0x3000 : 0) |
            (state.fault ? 0x0010 : 0);
          return uint16(raw);
        }
        if (name === "prjstat2") {
          return uint16((state.serviceMode ? 0x0040 : 0) | (state.fault ? 0x0001 : 0));
        }
        throw new Error(`Unexpected read ${name}`);
      }
    };
  }

  const characteristics = new Map([
    [VOLCANO_UUIDS.targetTemperature, characteristic("target")],
    [VOLCANO_UUIDS.currentTemperature, characteristic("current")],
    [VOLCANO_UUIDS.heaterOn, characteristic("heaterOn")],
    [VOLCANO_UUIDS.heaterOff, characteristic("heaterOff")],
    [VOLCANO_UUIDS.pumpOn, characteristic("pumpOn")],
    [VOLCANO_UUIDS.pumpOff, characteristic("pumpOff")],
    [VOLCANO_UUIDS.prjstat1, characteristic("prjstat1")],
    [VOLCANO_UUIDS.prjstat2, characteristic("prjstat2")]
  ]);
  const service = { getCharacteristic: async uuid => characteristics.get(uuid) };
  const control = new VolcanoControl({
    controlService: service,
    statusService: service,
    timeoutMs,
    confirmTimeoutMs,
    confirmPollMs: 1
  });
  return { control, state, writes, releaseWrite };
}

test("target temperature uses a four-byte little-endian value", () => {
  const encoded = encodeTargetTemperature(190);
  assert.equal(encoded.byteLength, 4);
  assert.equal(new DataView(encoded).getUint32(0, true), 1900);
  assert.throws(() => encodeTargetTemperature(231), /between 40 and 230/);
});

test("commands use dedicated characteristics and stop is pump then heater", async () => {
  const harness = createHarness();
  await harness.control.setTargetTemperature(190);
  await harness.control.setHeater(true);
  await harness.control.setPump(true);
  assert.equal(harness.state.target, 190);
  assert.equal(harness.state.heater, true);
  assert.equal(harness.state.pump, true);
  await harness.control.stop();
  assert.deepEqual(harness.writes, ["target", "heaterOn", "pumpOn", "pumpOff", "heaterOff"]);
  assert.equal(harness.state.heater, false);
  assert.equal(harness.state.pump, false);
});

test("commands are serialized", async () => {
  const harness = createHarness({ deferWrite: "pumpOn" });
  const pump = harness.control.setPump(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  const heater = harness.control.setHeater(true);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(harness.writes, ["pumpOn"]);
  harness.releaseWrite();
  await Promise.all([pump, heater]);
  assert.deepEqual(harness.writes, ["pumpOn", "heaterOn"]);
});

test("command timeout is surfaced", async () => {
  const harness = createHarness({ timeoutMs: 5, deferWrite: "pumpOn" });
  await assert.rejects(harness.control.setPump(true), /timed out/);
});

test("unconfirmed stop is surfaced", async () => {
  const harness = createHarness({ confirmWrites: false, initiallyActive: true });
  await assert.rejects(harness.control.stop(), /Stop was not confirmed/);
});

test("safe-start validation rejects faults, service mode, and active actuators", () => {
  const idle = {
    prjstat1: { heaterRequested: false, pumpRequested: false, heaterFault: false, commonFault: false, pumpFault: false },
    prjstat2: { fault: false, serviceMode: false }
  };
  assert.equal(validateSafeStart(idle), true);
  assert.throws(() => validateSafeStart({ ...idle, prjstat2: { fault: false, serviceMode: true } }), /service mode/);
  assert.throws(() => validateSafeStart({ ...idle, prjstat2: { fault: true, serviceMode: false } }), /fault/);
  assert.throws(() => validateSafeStart({
    ...idle,
    prjstat1: { ...idle.prjstat1, heaterRequested: true }
  }), /already active/);
});
