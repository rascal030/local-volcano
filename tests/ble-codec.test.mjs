import test from "node:test";
import assert from "node:assert/strict";
import {
  decodeAscii,
  decodePrjstat1,
  decodePrjstat2,
  decodeTemperature,
  decodeUint16
} from "../ble-codec.js";

function uint16(value) {
  const bytes = new Uint8Array(2);
  new DataView(bytes.buffer).setUint16(0, value, true);
  return bytes;
}

test("uint16 values are decoded little-endian", () => {
  assert.equal(decodeUint16(uint16(0x1234)), 0x1234);
});

test("temperature is decoded from tenths of a degree Celsius", () => {
  assert.equal(decodeTemperature(uint16(1750)), 175);
  assert.equal(decodeTemperature(uint16(1900)), 190);
});

test("invalid temperature sentinels return null", () => {
  assert.equal(decodeTemperature(uint16(0xffff)), null);
  assert.equal(decodeTemperature(uint16(2301)), null);
  assert.equal(decodeTemperature(uint16(2300)), 230);
});

test("PRJSTAT1 exposes requested and reported states without inferring element power", () => {
  const status = decodePrjstat1(uint16(0x3421));
  assert.equal(status.heaterRequested, true);
  assert.equal(status.regulationRunning, true);
  assert.equal(status.setpointReached, true);
  assert.equal(status.pumpRequested, true);
  assert.equal(status.pumpEnabled, true);
  assert.equal(status.heaterFault, false);
});

test("PRJSTAT1 fault bits are surfaced", () => {
  const status = decodePrjstat1(uint16(0x4018));
  assert.equal(status.heaterFault, true);
  assert.equal(status.commonFault, true);
  assert.equal(status.pumpFault, true);
});

test("PRJSTAT2 fault, display unit, and service mode bits are decoded", () => {
  const status = decodePrjstat2(uint16(0x0240));
  assert.equal(status.fault, false);
  assert.equal(status.fahrenheit, true);
  assert.equal(status.serviceMode, true);
  assert.equal(decodePrjstat2(uint16(0x0001)).fault, true);
});

test("ASCII identity values are trimmed", () => {
  const bytes = new TextEncoder().encode("HYBRID  ");
  assert.equal(decodeAscii(bytes), "HYBRID");
});

test("short numeric values are rejected", () => {
  assert.throws(() => decodeUint16(new Uint8Array(1)), /at least two bytes/);
});
