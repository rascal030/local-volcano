import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { VOLCANO_UUIDS } from "../volcano-ble.js";

function element(id = "") {
  return {
    id,
    textContent: "",
    innerHTML: "",
    hidden: false,
    disabled: false,
    style: {},
    dataset: {},
    classList: { toggle: () => {} }
  };
}

function createDom() {
  const ids = [
    "connection-pill", "connection-label", "connect-button", "global-stop-button",
    "global-message", "main-content", "toast", "start-modal", "start-modal-content",
    "heater-requested", "pump-enabled"
  ];
  const elements = new Map(ids.map(id => [id, element(id)]));
  const navButtons = ["run", "presets", "calibrate", "device"].map(view => {
    const button = element();
    button.dataset = { action: "navigate", view };
    return button;
  });
  const handlers = {};
  return {
    elements,
    handlers,
    document: {
      hidden: false,
      getElementById: id => elements.get(id) ?? null,
      querySelectorAll: selector => selector === "[data-action='navigate']" ? navButtons : [],
      addEventListener: (name, handler) => { handlers[name] = handler; }
    }
  };
}

function createIndexedDb(initial = {}) {
  const values = new Map(Object.entries(initial));
  const database = {
    objectStoreNames: { contains: () => true },
    close: () => {},
    transaction: () => {
      const transaction = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => ({
          get: key => {
            const request = {};
            queueMicrotask(() => {
              request.result = values.get(key);
              request.onsuccess?.();
            });
            return request;
          },
          put: (value, key) => {
            values.set(key, structuredClone(value));
            queueMicrotask(() => transaction.oncomplete?.());
          }
        })
      };
      return transaction;
    }
  };
  return {
    values,
    open: () => {
      const request = { result: database };
      queueMicrotask(() => request.onsuccess?.());
      return request;
    }
  };
}

function uint16(value) {
  const buffer = new ArrayBuffer(2);
  new DataView(buffer).setUint16(0, value, true);
  return buffer;
}

function createFakeDevice() {
  const state = { prjstat1: 0, current: 1800, target: 1800 };
  const writes = [];
  const listeners = new Map();
  const gattListeners = new Set();
  let active = 0;
  let maximumActive = 0;
  const operation = async callback => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise(resolve => setTimeout(resolve, 1));
    try {
      return await callback();
    } finally {
      active -= 1;
    }
  };
  const valueFor = characteristicUuid => {
    if (characteristicUuid === VOLCANO_UUIDS.prjstat1) return uint16(state.prjstat1);
    if (characteristicUuid === VOLCANO_UUIDS.prjstat2) return uint16(0);
    if (characteristicUuid === VOLCANO_UUIDS.currentTemperature) return uint16(state.current);
    if (characteristicUuid === VOLCANO_UUIDS.targetTemperature) return uint16(state.target);
    if (characteristicUuid === VOLCANO_UUIDS.model) return new TextEncoder().encode("Volcano Hybrid");
    if (characteristicUuid === VOLCANO_UUIDS.serialNumber) return new TextEncoder().encode("SERIAL123");
    if (characteristicUuid === VOLCANO_UUIDS.firmware) return new TextEncoder().encode("1.0");
    if (characteristicUuid === VOLCANO_UUIDS.bleFirmware) return new TextEncoder().encode("2.0");
    return uint16(0);
  };
  const characteristics = new Map();
  const characteristicFor = characteristicUuid => {
    if (!characteristics.has(characteristicUuid)) {
      characteristics.set(characteristicUuid, {
        readValue: () => operation(() => valueFor(characteristicUuid)),
        writeValue: value => operation(() => {
          writes.push(characteristicUuid);
          if (characteristicUuid === VOLCANO_UUIDS.heaterOn) state.prjstat1 |= 0x0001;
          if (characteristicUuid === VOLCANO_UUIDS.heaterOff) state.prjstat1 &= ~0x0001;
          if (characteristicUuid === VOLCANO_UUIDS.pumpOn) state.prjstat1 |= 0x3000;
          if (characteristicUuid === VOLCANO_UUIDS.pumpOff) state.prjstat1 &= ~0x3000;
          if (characteristicUuid === VOLCANO_UUIDS.targetTemperature) state.target = new DataView(value).getUint32(0, true);
        }),
        startNotifications: () => operation(() => {}),
        addEventListener: (name, listener) => {
          if (!listeners.has(characteristicUuid)) listeners.set(characteristicUuid, new Set());
          listeners.get(characteristicUuid).add(listener);
        },
        removeEventListener: (name, listener) => listeners.get(characteristicUuid)?.delete(listener)
      });
    }
    return characteristics.get(characteristicUuid);
  };
  const service = { getCharacteristic: characteristicUuid => operation(() => characteristicFor(characteristicUuid)) };
  const server = { getPrimaryService: () => operation(() => service) };
  const gatt = {
    connected: false,
    connect: () => operation(() => {
      gatt.connected = true;
      return server;
    }),
    disconnect: () => { gatt.connected = false; }
  };
  const device = {
    gatt,
    addEventListener: (name, listener) => gattListeners.add(listener),
    removeEventListener: (name, listener) => gattListeners.delete(listener),
    emitDisconnect: () => {
      gatt.connected = false;
      for (const listener of gattListeners) listener();
    }
  };
  return {
    device,
    state,
    writes,
    getMaxActive: () => maximumActive,
    emit: (characteristicUuid, value) => {
      for (const listener of listeners.get(characteristicUuid) ?? []) listener({ target: { value } });
    }
  };
}

async function waitFor(predicate, message) {
  for (let index = 0; index < 600; index += 1) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error(`Timed out waiting for ${message}`);
}

test("app preserves stale context, recovers stop, and executes the reviewed timing", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  const indexedDb = createIndexedDb({
    calibrationState: {
      profiles: [{
        id: "profile-1",
        name: "Test balloon",
        nominalCapacityMl: 5000,
        referenceTemperatureC: 180,
        fullFillMs: 100,
        createdAt: "2027-01-01T12:00:00.000Z"
      }],
      activeProfileId: "profile-1"
    }
  });
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const intervalDescriptor = Object.getOwnPropertyDescriptor(globalThis, "setInterval");
  const originalFormData = globalThis.FormData;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent: "Desktop",
      platform: "MacIntel",
      maxTouchPoints: 0,
      bluetooth: { requestDevice: async () => fake.device }
    }
  });
  globalThis.document = dom.document;
  globalThis.indexedDB = indexedDb;
  globalThis.setInterval = () => 0;
  globalThis.FormData = class {
    constructor(form) {
      this.values = form.values;
    }

    get(key) {
      return this.values[key];
    }
  };
  const catalog = JSON.parse(await readFile(new URL("../presets.json", import.meta.url), "utf8"));
  globalThis.fetch = async () => ({ ok: true, json: async () => catalog });
  t.after(() => {
    if (navigatorDescriptor) Object.defineProperty(globalThis, "navigator", navigatorDescriptor);
    else delete globalThis.navigator;
    if (intervalDescriptor) Object.defineProperty(globalThis, "setInterval", intervalDescriptor);
    globalThis.FormData = originalFormData;
  });

  await import("../app.js");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Local workspace ready"), "initialization");
  const click = action => dom.handlers.click({ target: { closest: () => ({ dataset: { action } }) } });

  click("toggle-connection");
  await waitFor(() => dom.elements.get("connection-label").textContent === "Volcano connected", "healthy connection");
  assert.equal(fake.getMaxActive(), 1);
  assert.equal(dom.elements.get("global-stop-button").hidden, true);

  fake.emit(VOLCANO_UUIDS.prjstat1, uint16(1));
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view: "device" } }) } });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(dom.elements.get("main-content").innerHTML, /Notification or last-known values/);
  assert.match(dom.elements.get("main-content").innerHTML, /<dt>PRJSTAT1<\/dt><dd>0x0001<\/dd>/);
  click("refresh-status");
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Complete polled status"), "complete status refresh");
  assert.match(dom.elements.get("main-content").innerHTML, /<dt>PRJSTAT1<\/dt><dd>0x0000<\/dd>/);

  fake.device.emitDisconnect();
  await waitFor(() => dom.elements.get("connection-label").textContent === "Disconnected", "unexpected disconnect");
  assert.match(dom.elements.get("global-message").textContent, /Last confirmed/);
  assert.match(dom.elements.get("main-content").innerHTML, /Last confirmed idle/);
  assert.match(dom.elements.get("main-content").innerHTML, /stale/);
  assert.equal(dom.elements.get("global-stop-button").hidden, false);
  assert.equal(dom.elements.get("global-stop-button").textContent, "Recovery");

  fake.emit(VOLCANO_UUIDS.prjstat1, uint16(1));
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view: "device" } }) } });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(dom.elements.get("main-content").innerHTML, /<dt>PRJSTAT1<\/dt><dd>0x0000<\/dd>/);

  fake.state.prjstat1 = 1;
  click("toggle-connection");
  await waitFor(() => dom.elements.get("connection-label").textContent === "Volcano connected", "reconnection");
  assert.equal(dom.elements.get("global-stop-button").hidden, false);
  assert.equal(dom.elements.get("global-stop-button").textContent, "Stop");

  click("stop-active");
  await waitFor(() => fake.state.prjstat1 === 0 && fake.writes.length >= 2, "confirmed stop");
  assert.deepEqual(fake.writes.slice(-2), [VOLCANO_UUIDS.pumpOff, VOLCANO_UUIDS.heaterOff]);
  assert.equal(fake.getMaxActive(), 1);
  await waitFor(() => dom.elements.get("global-stop-button").hidden === true, "stop recovery completion");

  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view: "run" } }) } });
  await new Promise(resolve => setImmediate(resolve));
  dom.handlers.change({ target: { id: "run-preset", value: "program-2" } });
  await new Promise(resolve => setImmediate(resolve));
  click("request-start");
  await waitFor(() => dom.elements.get("start-modal").hidden === false, "start review");
  assert.match(dom.elements.get("start-modal-content").innerHTML, /Start Program 2/);
  assert.match(dom.elements.get("start-modal-content").innerHTML, /calibrated 0.1 s \+ 1.5 s top-up = 1.6 s/);
  assert.match(dom.elements.get("main-content").innerHTML, /name="deflationCompensationSeconds"[^>]*disabled/);

  const writesBeforeLockedSave = fake.writes.length;
  dom.handlers.submit({
    target: { id: "timing-settings-form", values: { deflationCompensationSeconds: "0.2" } },
    preventDefault: () => {}
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Timing edits are locked"), "locked timing save");
  assert.equal(indexedDb.values.has("settings"), false);
  assert.equal(fake.writes.length, writesBeforeLockedSave);

  dom.handlers.change({ target: { id: "run-preset", value: "program-1" } });
  await new Promise(resolve => setImmediate(resolve));
  click("confirm-start");
  await waitFor(() => fake.writes.includes(VOLCANO_UUIDS.pumpOn), "reviewed preset pump start");
  assert.equal(fake.state.target, 1800);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(Boolean(fake.state.prjstat1 & 0x2000), true, JSON.stringify({ writes: fake.writes, state: fake.state, message: dom.elements.get("global-message").textContent }));
  assert.equal(fake.state.target, 1800);
  assert.match(dom.elements.get("main-content").innerHTML, /name="deflationCompensationSeconds"[^>]*disabled/);

  click("stop-active");
  await waitFor(() => (fake.state.prjstat1 & 0x3001) === 0, "reviewed run stop");
  assert.deepEqual(fake.writes.slice(-2), [VOLCANO_UUIDS.pumpOff, VOLCANO_UUIDS.heaterOff]);
  assert.equal(fake.getMaxActive(), 1);
});
