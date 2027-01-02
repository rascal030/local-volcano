import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { VOLCANO_UUIDS } from "../volcano-ble.js";
import { LOCAL_KEYS } from "../store.js";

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
    "confirm-action-button", "heater-requested", "pump-enabled", "manual-pump-requested", "manual-status-source", "device-status-source"
  ];
  const elements = new Map(ids.map(id => [id, element(id)]));
  const navButtons = ["run", "presets", "calibrate", "manual", "device"].map(view => {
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

function createIndexedDb(initial = {}, { failWrites = new Set() } = {}) {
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
            if (failWrites.has(key)) {
              queueMicrotask(() => {
                transaction.error = new Error("storage failed");
                transaction.onerror?.(transaction.error);
              });
              return;
            }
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

function createFakeDevice({ operationMs = 1 } = {}) {
  const state = { prjstat1: 0, current: 1800, target: 1800 };
  const writes = [];
  const reads = [];
  const listeners = new Map();
  const gattListeners = new Set();
  let active = 0;
  let maximumActive = 0;
  const operation = async callback => {
    active += 1;
    maximumActive = Math.max(maximumActive, active);
    await new Promise(resolve => setTimeout(resolve, operationMs));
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
        readValue: () => operation(() => {
          reads.push(characteristicUuid);
          return valueFor(characteristicUuid);
        }),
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
    id: "device-1",
    name: "S&B Volcano",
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
    reads,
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

function savedStorage() {
  return {
    [LOCAL_KEYS.calibrationState]: {
      profiles: [{
        id: "profile-1",
        name: "Test balloon",
        nominalCapacityMl: 5000,
        referenceTemperatureC: 180,
        fullFillMs: 33000,
        createdAt: "2027-01-01T12:00:00.000Z"
      }],
      activeProfileId: "profile-1"
    },
    [LOCAL_KEYS.settings]: { deflationCompensationMs: 500, lastPresetId: "program-2" },
    [LOCAL_KEYS.deviceMetadata]: {
      schemaVersion: 1,
      deviceId: "device-1",
      name: "S&B Volcano",
      model: "Volcano Hybrid",
      serialNumber: "SERIAL123",
      firmware: "1.0",
      bleFirmware: "2.0",
      lastConnectedAt: "2027-01-01T00:00:00.000Z"
    }
  };
}

async function loadFreshApp(t, { dom, indexedDb, device, getDevices = null, requestDevice = null, onCopy = null, query, hidden = false, setIntervalFn = null }) {
  const names = ["document", "indexedDB", "setInterval", "fetch", "navigator"];
  const descriptors = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  t.after(() => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  globalThis.document = dom.document;
  dom.document.hidden = hidden;
  globalThis.indexedDB = indexedDb;
  globalThis.setInterval = setIntervalFn ?? (() => 0);
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent: "Desktop",
      platform: "MacIntel",
      maxTouchPoints: 0,
      bluetooth: {
        requestDevice: requestDevice ?? (async () => device),
        ...(getDevices ? { getDevices } : {})
      },
      clipboard: { writeText: onCopy ?? (async () => {}) }
    }
  });
  const catalog = JSON.parse(await readFile(new URL("../presets.json", import.meta.url), "utf8"));
  globalThis.fetch = async () => ({ ok: true, json: async () => catalog });
  await import(`../app.js?scenario=${query}`);
}

function clickAction(dom, action, extra = {}) {
  return dom.handlers.click({ target: { closest: () => ({ dataset: { action, ...extra } }) } });
}

function submitForm(dom, id, values) {
  return dom.handlers.submit({ target: { id, values }, preventDefault: () => {} });
}

function useFormData(t) {
  const original = globalThis.FormData;
  globalThis.FormData = class {
    constructor(form) {
      this.values = form.values;
    }

    get(key) {
      return this.values[key];
    }
  };
  t.after(() => { globalThis.FormData = original; });
}

async function connectManual(dom) {
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Workspace ready"), "manual test landing");
  clickAction(dom, "toggle-connection");
  await waitFor(() => dom.elements.get("connection-label").textContent === "Volcano connected" && dom.elements.get("global-message").textContent.includes("Connected! Your Volcano") && dom.elements.get("global-stop-button").hidden, "manual test connection");
}

async function openManual(dom) {
  clickAction(dom, "navigate", { view: "manual" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("<h2>Manual control</h2>"), "Manual view");
}

async function confirmReviewedManual(dom, fake, action, expectedMessage) {
  const writesBeforeReview = fake.writes.length;
  clickAction(dom, action);
  await waitFor(() => dom.elements.get("start-modal").hidden === false, `${action} review`);
  assert.equal(fake.writes.length, writesBeforeReview);
  assert.equal(dom.elements.get("confirm-action-button").dataset.action, "confirm-manual");
  clickAction(dom, "confirm-manual");
  await waitFor(() => dom.elements.get("global-message").textContent === expectedMessage && dom.elements.get("start-modal").hidden, `${action} confirmation`);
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
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Workspace ready"), "initialization");
  const click = action => dom.handlers.click({ target: { closest: () => ({ dataset: { action } }) } });

  click("toggle-connection");
  await waitFor(() => dom.elements.get("connection-label").textContent === "Volcano connected", "healthy connection");
  assert.equal(fake.getMaxActive(), 1);
  assert.equal(dom.elements.get("global-stop-button").hidden, true);

  fake.emit(VOLCANO_UUIDS.prjstat1, uint16(1));
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view: "device" } }) } });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(dom.elements.get("main-content").innerHTML, /Complete poll with newer notifications/);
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
  const settingsBeforeLockedSave = structuredClone(indexedDb.values.get("settings"));
  dom.handlers.submit({
    target: { id: "timing-settings-form", values: { deflationCompensationSeconds: "0.2" } },
    preventDefault: () => {}
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Timing edits are locked"), "locked timing save");
  assert.deepEqual(indexedDb.values.get("settings"), settingsBeforeLockedSave);
  assert.equal(fake.writes.length, writesBeforeLockedSave);

  dom.handlers.change({ target: { id: "run-preset", value: "program-1" } });
  await new Promise(resolve => setImmediate(resolve));
  click("confirm-start");
  await waitFor(() => fake.writes.includes(VOLCANO_UUIDS.pumpOn), "reviewed preset pump start");
  assert.equal(fake.state.target, 1800);
  await new Promise(resolve => setTimeout(resolve, 100));
  assert.equal(Boolean(fake.state.prjstat1 & 0x2000), true, JSON.stringify({ writes: fake.writes, state: fake.state, message: dom.elements.get("global-message").textContent }));
  assert.equal(fake.state.target, 1800);
  assert.match(dom.elements.get("main-content").innerHTML, /Specimen expanding/);

  click("stop-active");
  await waitFor(() => (fake.state.prjstat1 & 0x3001) === 0, "reviewed run stop");
  assert.deepEqual(fake.writes.slice(-2), [VOLCANO_UUIDS.pumpOff, VOLCANO_UUIDS.heaterOff]);
  assert.equal(fake.getMaxActive(), 1);
  await waitFor(() => dom.elements.get("global-stop-button").hidden === true, "reviewed run stop completion");
});

test("landing reuses a granted device, restores defaults, and forgets only metadata", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  const indexedDb = createIndexedDb(savedStorage());
  let getDevicesCalls = 0;
  let requestDeviceCalls = 0;
  await loadFreshApp(t, {
    dom,
    indexedDb,
    device: fake.device,
    query: "auto-success",
    getDevices: async () => {
      getDevicesCalls += 1;
      return [fake.device];
    },
    requestDevice: async () => {
      requestDeviceCalls += 1;
      throw new Error("Device chooser must not open");
    }
  });
  await waitFor(() => dom.elements.get("connection-label").textContent === "Volcano connected" && dom.elements.get("global-message").textContent.includes("Nothing was turned on"), "automatic connection");
  assert.equal(getDevicesCalls, 1);
  assert.equal(requestDeviceCalls, 0);
  assert.deepEqual(fake.writes, []);
  assert.match(dom.elements.get("global-message").textContent, /Nothing was turned on/);
  assert.match(dom.elements.get("main-content").innerHTML, /<option value="program-2" selected>/);
  assert.match(dom.elements.get("main-content").innerHTML, /<option value="profile-1" selected>/);
  assert.equal(indexedDb.values.get(LOCAL_KEYS.settings).lastPresetId, "program-2");
  assert.equal(indexedDb.values.get(LOCAL_KEYS.calibrationState).activeProfileId, "profile-1");
  assert.notEqual(indexedDb.values.get(LOCAL_KEYS.deviceMetadata).lastConnectedAt, "2027-01-01T00:00:00.000Z");

  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view: "device" } }) } });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("saved-device-card"), "saved metadata view");
  assert.match(dom.elements.get("main-content").innerHTML, /automatic success/);
  const preserved = {
    calibration: structuredClone(indexedDb.values.get(LOCAL_KEYS.calibrationState)),
    settings: structuredClone(indexedDb.values.get(LOCAL_KEYS.settings)),
    diagnostics: structuredClone(indexedDb.values.get(LOCAL_KEYS.bleDiagnostics))
  };
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "forget-device" } }) } });
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "confirm-forget-device" } }) } });
  await waitFor(() => indexedDb.values.get(LOCAL_KEYS.deviceMetadata) === null, "forget metadata");
  assert.equal(dom.elements.get("connection-label").textContent, "Volcano connected");
  assert.deepEqual(indexedDb.values.get(LOCAL_KEYS.calibrationState), preserved.calibration);
  assert.deepEqual(indexedDb.values.get(LOCAL_KEYS.settings), preserved.settings);
  assert.deepEqual(indexedDb.values.get(LOCAL_KEYS.bleDiagnostics), preserved.diagnostics);
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /saved-device-card/);
});

test("landing falls back to manual connect when getDevices is unsupported", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  const indexedDb = createIndexedDb(savedStorage());
  let requestDeviceCalls = 0;
  await loadFreshApp(t, {
    dom,
    indexedDb,
    device: fake.device,
    query: "auto-unsupported",
    requestDevice: async () => {
      requestDeviceCalls += 1;
      return fake.device;
    }
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("can't do auto-reconnect"), "unsupported fallback");
  assert.equal(requestDeviceCalls, 0);
  assert.equal(dom.elements.get("connection-label").textContent, "Disconnected");
  assert.deepEqual(fake.writes, []);

  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "toggle-connection" } }) } });
  await waitFor(() => dom.elements.get("connection-label").textContent === "Volcano connected" && dom.elements.get("global-message").textContent.includes("Connected! Your Volcano"), "manual fallback connection");
  assert.equal(requestDeviceCalls, 1);
  assert.deepEqual(fake.writes, []);
  assert.equal(indexedDb.values.get(LOCAL_KEYS.deviceMetadata).deviceId, "device-1");
  assert.notEqual(indexedDb.values.get(LOCAL_KEYS.deviceMetadata).lastConnectedAt, "2027-01-01T00:00:00.000Z");
});

test("landing does not open the chooser when the saved device is missing", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  const indexedDb = createIndexedDb(savedStorage());
  let requestDeviceCalls = 0;
  await loadFreshApp(t, {
    dom,
    indexedDb,
    device: fake.device,
    query: "auto-missing",
    getDevices: async () => [],
    requestDevice: async () => {
      requestDeviceCalls += 1;
      throw new Error("Device chooser must not open");
    }
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("playing hard to get"), "missing-device fallback");
  assert.equal(requestDeviceCalls, 0);
  assert.equal(dom.elements.get("connection-label").textContent, "Disconnected");
  assert.deepEqual(fake.writes, []);
});

test("denied automatic reconnect falls back manually and redacts saved serials", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  const indexedDb = createIndexedDb(savedStorage());
  let requestDeviceCalls = 0;
  let copiedReport = null;
  await loadFreshApp(t, {
    dom,
    indexedDb,
    device: fake.device,
    query: "auto-denied",
    getDevices: async () => { throw new Error("SERIAL123"); },
    requestDevice: async () => {
      requestDeviceCalls += 1;
      throw new Error("Device chooser must not open");
    },
    onCopy: async report => { copiedReport = report; }
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Auto-reconnect ghosted us"), "denied fallback");
  assert.equal(requestDeviceCalls, 0);
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view: "device" } }) } });
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "copy-diagnostics" } }) } });
  await waitFor(() => copiedReport !== null, "diagnostic copy");
  assert.match(copiedReport, /schemaVersion/);
  assert.doesNotMatch(copiedReport, /SERIAL123/);
  assert.deepEqual(fake.writes, []);
});

test("hidden landing does not trigger automatic discovery", async t => {
  const hiddenDom = createDom();
  const hiddenFake = createFakeDevice();
  let hiddenGetDevicesCalls = 0;
  let hiddenRequestCalls = 0;
  await loadFreshApp(t, {
    dom: hiddenDom,
    indexedDb: createIndexedDb(savedStorage()),
    device: hiddenFake.device,
    query: "auto-hidden",
    hidden: true,
    getDevices: async () => {
      hiddenGetDevicesCalls += 1;
      return [hiddenFake.device];
    },
    requestDevice: async () => {
      hiddenRequestCalls += 1;
      throw new Error("Device chooser must not open");
    }
  });
  await waitFor(() => hiddenDom.elements.get("global-message").textContent.includes("Workspace ready"), "hidden landing");
  assert.equal(hiddenGetDevicesCalls, 0);
  assert.equal(hiddenRequestCalls, 0);
  assert.equal(hiddenDom.elements.get("connection-label").textContent, "Disconnected");
});

test("a removed saved preset falls back to the first valid preset", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  const initial = savedStorage();
  initial[LOCAL_KEYS.deviceMetadata] = null;
  initial[LOCAL_KEYS.settings].lastPresetId = "removed-preset";
  const indexedDb = createIndexedDb(initial);
  let bluetoothCalls = 0;
  await loadFreshApp(t, {
    dom,
    indexedDb,
    device: fake.device,
    query: "removed-preset",
    getDevices: async () => {
      bluetoothCalls += 1;
      return [fake.device];
    },
    requestDevice: async () => {
      bluetoothCalls += 1;
      throw new Error("Device chooser must not open");
    }
  });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes('<option value="program-1" selected>'), "preset fallback");
  assert.equal(bluetoothCalls, 0);
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /<option value="program-2" selected>/);
});

test("metadata write failure preserves a working manual connection and preset save", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  const indexedDb = createIndexedDb({}, { failWrites: new Set([LOCAL_KEYS.deviceMetadata]) });
  let requestDeviceCalls = 0;
  await loadFreshApp(t, {
    dom,
    indexedDb,
    device: fake.device,
    query: "metadata-write-failure",
    requestDevice: async () => {
      requestDeviceCalls += 1;
      return fake.device;
    }
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Workspace ready"), "first landing");
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "toggle-connection" } }) } });
  await waitFor(() => dom.elements.get("connection-label").textContent === "Volcano connected" && dom.elements.get("global-message").textContent.includes("newest local defaults could not be saved"), "manual connection with metadata warning");
  assert.equal(requestDeviceCalls, 1);
  assert.equal(indexedDb.values.get(LOCAL_KEYS.settings).lastPresetId, "program-1");
  assert.equal(indexedDb.values.has(LOCAL_KEYS.deviceMetadata), false);
  assert.deepEqual(fake.writes, []);
});

test("first manual connection saves Volcano metadata and local defaults", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  const initial = { [LOCAL_KEYS.calibrationState]: savedStorage()[LOCAL_KEYS.calibrationState] };
  const indexedDb = createIndexedDb(initial);
  let getDevicesCalls = 0;
  let requestDeviceCalls = 0;
  await loadFreshApp(t, {
    dom,
    indexedDb,
    device: fake.device,
    query: "first-manual-connection",
    getDevices: async () => {
      getDevicesCalls += 1;
      return [fake.device];
    },
    requestDevice: async () => {
      requestDeviceCalls += 1;
      return fake.device;
    }
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Workspace ready"), "first landing");
  assert.equal(getDevicesCalls, 0);
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "toggle-connection" } }) } });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Connected! Your Volcano"), "first manual connection");
  assert.equal(requestDeviceCalls, 1);
  const metadata = indexedDb.values.get(LOCAL_KEYS.deviceMetadata);
  assert.equal(metadata.deviceId, "device-1");
  assert.equal(metadata.model, "Volcano Hybrid");
  assert.equal(metadata.serialNumber, "SERIAL123");
  assert.equal(metadata.firmware, "1.0");
  assert.equal(metadata.bleFirmware, "2.0");
  assert.equal(indexedDb.values.get(LOCAL_KEYS.settings).lastPresetId, "program-1");
  assert.equal(indexedDb.values.get(LOCAL_KEYS.calibrationState).activeProfileId, "profile-1");
  assert.deepEqual(fake.writes, []);
});

test("Manual on and target commands require review and off commands confirm immediately", async t => {
  useFormData(t);
  const dom = createDom();
  const fake = createFakeDevice();
  await loadFreshApp(t, {
    dom,
    indexedDb: createIndexedDb({ [LOCAL_KEYS.calibrationState]: savedStorage()[LOCAL_KEYS.calibrationState] }),
    device: fake.device,
    query: "manual-commands"
  });
  await connectManual(dom);
  await openManual(dom);

  await confirmReviewedManual(dom, fake, "manual-heater-on", "Heater on confirmed.");
  assert.equal(Boolean(fake.state.prjstat1 & 0x0001), true);
  assert.equal(fake.writes.includes(VOLCANO_UUIDS.heaterOn), true);
  assert.match(dom.elements.get("start-modal-content").innerHTML, /Enable the heater/);

  await confirmReviewedManual(dom, fake, "manual-pump-on", "Pump on confirmed.");
  assert.equal(Boolean(fake.state.prjstat1 & 0x3000), true);
  assert.equal(fake.writes.includes(VOLCANO_UUIDS.pumpOn), true);

  const writesBeforeTargetReview = fake.writes.length;
  submitForm(dom, "manual-target-form", { targetTemperature: "190" });
  await waitFor(() => dom.elements.get("start-modal").hidden === false, "target review");
  assert.equal(fake.writes.length, writesBeforeTargetReview);
  assert.match(dom.elements.get("start-modal-content").innerHTML, /Set target to 190 °C/);
  clickAction(dom, "confirm-manual");
  await waitFor(() => fake.state.target === 1900 && dom.elements.get("global-message").textContent === "Target 190 °C confirmed.", "confirmed 190 C target");
  assert.equal(fake.writes.filter(uuid => uuid === VOLCANO_UUIDS.targetTemperature).length, 1);

  clickAction(dom, "manual-pump-off");
  await waitFor(() => (fake.state.prjstat1 & 0x3000) === 0 && dom.elements.get("global-message").textContent === "Pump off confirmed.", "immediate pump off");
  assert.equal(dom.elements.get("start-modal").hidden, true);
  assert.equal(fake.writes.at(-1), VOLCANO_UUIDS.pumpOff);
  assert.equal(Boolean(fake.state.prjstat1 & 0x0001), true);

  clickAction(dom, "manual-heater-off");
  await waitFor(() => fake.state.prjstat1 === 0 && dom.elements.get("global-message").textContent === "Heater off confirmed." && dom.elements.get("global-stop-button").hidden, "immediate heater off");
  assert.equal(fake.writes.at(-1), VOLCANO_UUIDS.heaterOff);
});

test("Manual actuators exclude preset and calibration starts and backgrounding stops without restart", async t => {
  useFormData(t);
  const dom = createDom();
  const fake = createFakeDevice();
  await loadFreshApp(t, {
    dom,
    indexedDb: createIndexedDb({ [LOCAL_KEYS.calibrationState]: savedStorage()[LOCAL_KEYS.calibrationState] }),
    device: fake.device,
    query: "manual-exclusion-background"
  });
  await connectManual(dom);
  await openManual(dom);
  await confirmReviewedManual(dom, fake, "manual-heater-on", "Heater on confirmed.");
  await confirmReviewedManual(dom, fake, "manual-pump-on", "Pump on confirmed.");

  clickAction(dom, "navigate", { view: "run" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("The Growing Chamber"), "Run view during Manual activity");
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="request-start"[^>]*disabled/);
  assert.match(dom.elements.get("main-content").innerHTML, /manually controlled heater or pump/);
  const writesBeforePreset = fake.writes.length;
  clickAction(dom, "request-start");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Stop any active calibration or Manual actuator"), "preset exclusion");
  assert.equal(fake.writes.length, writesBeforePreset);

  clickAction(dom, "navigate", { view: "calibrate" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Culture Calibration"), "Calibrate view during Manual activity");
  assert.match(dom.elements.get("main-content").innerHTML, /Heat for calibration<\/button>/);
  assert.match(dom.elements.get("main-content").innerHTML, /type="submit" disabled>Heat for calibration/);
  submitForm(dom, "calibration-form", { name: "Test balloon", capacity: "5000", referenceTemperature: "180" });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Stop the manually controlled heater and pump"), "calibration exclusion");
  assert.equal(fake.writes.length, writesBeforePreset);

  await openManual(dom);
  dom.document.hidden = true;
  dom.handlers.visibilitychange();
  await waitFor(() => fake.state.prjstat1 === 0 && dom.elements.get("global-message").textContent === "Heater and pump are stopped." && dom.elements.get("global-stop-button").hidden, "background Manual stop");
  assert.deepEqual(fake.writes.slice(-2), [VOLCANO_UUIDS.pumpOff, VOLCANO_UUIDS.heaterOff]);
  const writesAfterStop = fake.writes.length;
  dom.document.hidden = false;
  dom.handlers.visibilitychange();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(fake.writes.length, writesAfterStop);
  assert.equal(fake.state.prjstat1, 0);
});

test("active calibration disables Manual commands and global Stop retains ownership", async t => {
  useFormData(t);
  const dom = createDom();
  const fake = createFakeDevice();
  await loadFreshApp(t, {
    dom,
    indexedDb: createIndexedDb({ [LOCAL_KEYS.calibrationState]: savedStorage()[LOCAL_KEYS.calibrationState] }),
    device: fake.device,
    query: "manual-calibration-exclusion"
  });
  await connectManual(dom);
  clickAction(dom, "navigate", { view: "calibrate" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Culture Calibration"), "calibration view");
  submitForm(dom, "calibration-form", { name: "Test balloon", capacity: "5000", referenceTemperature: "180" });
  await waitFor(() => fake.writes.includes(VOLCANO_UUIDS.heaterOn), "active calibration heater");

  clickAction(dom, "navigate", { view: "presets" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Growth Recipes"), "Presets view during calibration");
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="new-preset"[^>]*disabled/);
  const writesBeforeLocalEdits = fake.writes.length;
  submitForm(dom, "preset-editor-form", { name: "Blocked edit" });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Local edits are locked"), "preset editor lock");
  assert.equal(fake.writes.length, writesBeforeLocalEdits);
  clickAction(dom, "navigate", { view: "calibrate" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Culture Calibration"), "Calibrate view during active calibration");
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="edit-profile"[^>]*disabled/);
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="recalibrate-profile"[^>]*disabled/);

  await openManual(dom);
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="manual-heater-off"[^>]*disabled/);
  assert.match(dom.elements.get("main-content").innerHTML, /Stop the active preset or calibration/);
  const writesBeforeManual = fake.writes.length;
  clickAction(dom, "manual-heater-off");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Manual controls require a fresh, healthy status"), "Manual command blocked during calibration");
  assert.equal(fake.writes.length, writesBeforeManual);

  clickAction(dom, "stop-active");
  await waitFor(() => fake.state.prjstat1 === 0 && dom.elements.get("global-stop-button").hidden, "calibration-owned global Stop");
  assert.deepEqual(fake.writes.slice(-2), [VOLCANO_UUIDS.pumpOff, VOLCANO_UUIDS.heaterOff]);
});

test("Manual review cancel, Escape, and disconnect clean up without writes", async t => {
  const dom = createDom();
  const fake = createFakeDevice();
  await loadFreshApp(t, {
    dom,
    indexedDb: createIndexedDb({ [LOCAL_KEYS.calibrationState]: savedStorage()[LOCAL_KEYS.calibrationState] }),
    device: fake.device,
    query: "manual-review-cleanup"
  });
  await connectManual(dom);
  await openManual(dom);

  clickAction(dom, "manual-heater-on");
  await waitFor(() => dom.elements.get("start-modal").hidden === false, "heater review before cancel");
  clickAction(dom, "cancel-start");
  await waitFor(() => dom.elements.get("start-modal").hidden, "cancel Manual review");
  assert.equal(dom.elements.get("confirm-action-button").dataset.action, "confirm-start");
  assert.deepEqual(fake.writes, []);

  clickAction(dom, "manual-pump-on");
  await waitFor(() => dom.elements.get("start-modal").hidden === false, "pump review before Escape");
  dom.handlers.keydown({ key: "Escape" });
  await waitFor(() => dom.elements.get("start-modal").hidden, "Escape Manual review");
  assert.deepEqual(fake.writes, []);

  clickAction(dom, "manual-heater-on");
  await waitFor(() => dom.elements.get("start-modal").hidden === false, "heater review before disconnect");
  fake.device.emitDisconnect();
  await waitFor(() => dom.elements.get("connection-label").textContent === "Disconnected" && dom.elements.get("start-modal").hidden, "disconnect Manual review cleanup");
  assert.deepEqual(fake.writes, []);
  clickAction(dom, "confirm-manual");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Manual review is no longer active"), "stale Manual confirmation rejected");
  assert.deepEqual(fake.writes, []);
});

test("idle keepalive prevents stale controls and foreground recovery remains read-only", async t => {
  const intervals = [];
  const originalDateNow = Date.now;
  let now = originalDateNow();
  Date.now = () => now;
  t.after(() => { Date.now = originalDateNow; });
  const dom = createDom();
  const fake = createFakeDevice();
  await loadFreshApp(t, {
    dom,
    indexedDb: createIndexedDb({ [LOCAL_KEYS.calibrationState]: savedStorage()[LOCAL_KEYS.calibrationState] }),
    device: fake.device,
    query: "idle-status-keepalive",
    setIntervalFn: (callback, delay) => {
      intervals.push({ callback, delay });
      return intervals.length;
    }
  });
  await connectManual(dom);
  const staleTimer = intervals.find(interval => interval.delay === 250);
  const idleTimer = intervals.find(interval => interval.delay === 2000);
  assert.ok(staleTimer);
  assert.ok(idleTimer);

  clickAction(dom, "navigate", { view: "calibrate" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Culture Calibration"), "ready calibration guidance");
  assert.match(dom.elements.get("main-content").innerHTML, /The app will heat to the reference temperature/);
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /Connect the Volcano first/);
  clickAction(dom, "navigate", { view: "run" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("The Growing Chamber"), "ready Run view");
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /data-action="request-start"[^>]*disabled/);

  const readsBeforePoll = fake.reads.length;
  now += 4000;
  await idleTimer.callback();
  assert.equal(fake.reads.length, readsBeforePoll + 4);
  now += 7000;
  staleTimer.callback();
  assert.equal(dom.elements.get("connection-label").textContent, "Volcano connected");
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /data-action="request-start"[^>]*disabled/);

  now += 4000;
  staleTimer.callback();
  assert.equal(dom.elements.get("connection-label").textContent, "Connection uncertain");
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="request-start"[^>]*disabled/);
  clickAction(dom, "navigate", { view: "calibrate" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Refresh status or reconnect before calibrating"), "stale calibration guidance");
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /Connect the Volcano first/);

  const readsBeforeVisible = fake.reads.length;
  dom.document.hidden = true;
  dom.handlers.visibilitychange();
  dom.document.hidden = false;
  dom.handlers.visibilitychange();
  await waitFor(() => fake.reads.length >= readsBeforeVisible + 4 && dom.elements.get("global-message").textContent === "Status refreshed.", "foreground recovery read");
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(dom.elements.get("connection-label").textContent, "Volcano connected");
  assert.deepEqual(fake.writes, []);
  clickAction(dom, "navigate", { view: "run" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("The Growing Chamber"), "recovered Run view");
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /data-action="request-start"[^>]*disabled/);
  assert.deepEqual(fake.writes, []);
});

test("idle polling respects hidden pages, Manual writes, and disconnect generations", async t => {
  const intervals = [];
  const dom = createDom();
  const fake = createFakeDevice({ operationMs: 20 });
  await loadFreshApp(t, {
    dom,
    indexedDb: createIndexedDb({ [LOCAL_KEYS.calibrationState]: savedStorage()[LOCAL_KEYS.calibrationState] }),
    device: fake.device,
    query: "idle-status-guards",
    setIntervalFn: (callback, delay) => {
      intervals.push({ callback, delay });
      return intervals.length;
    }
  });
  await connectManual(dom);
  const idleTimer = intervals.find(interval => interval.delay === 2000);
  assert.ok(idleTimer);

  dom.document.hidden = true;
  const readsBeforeHidden = fake.reads.length;
  await idleTimer.callback();
  assert.equal(fake.reads.length, readsBeforeHidden);
  dom.document.hidden = false;

  await openManual(dom);
  clickAction(dom, "manual-heater-on");
  await waitFor(() => dom.elements.get("start-modal").hidden === false, "Manual review before idle guard");
  clickAction(dom, "confirm-manual");
  await waitFor(() => fake.writes.includes(VOLCANO_UUIDS.heaterOn), "Manual write before idle guard");
  const readsBeforeManual = fake.reads.length;
  await idleTimer.callback();
  assert.equal(fake.reads.length, readsBeforeManual);
  await waitFor(() => dom.elements.get("global-message").textContent === "Heater on confirmed.", "Manual write completion");
  clickAction(dom, "manual-heater-off");
  await waitFor(() => dom.elements.get("global-message").textContent === "Heater off confirmed.", "Manual off completion");

  const readsBeforeDisconnect = fake.reads.length;
  const pendingPoll = idleTimer.callback();
  await waitFor(() => fake.reads.length > readsBeforeDisconnect, "idle read before disconnect");
  fake.device.emitDisconnect();
  fake.state.current = 1900;
  await pendingPoll;
  assert.equal(dom.elements.get("connection-label").textContent, "Disconnected");
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /190\.0 °C/);
});

test("routine notifications do not flicker readiness but active actuators still block starts", async t => {
  const intervals = [];
  const dom = createDom();
  const fake = createFakeDevice();
  await loadFreshApp(t, {
    dom,
    indexedDb: createIndexedDb({ [LOCAL_KEYS.calibrationState]: savedStorage()[LOCAL_KEYS.calibrationState] }),
    device: fake.device,
    query: "notification-readiness-flicker",
    setIntervalFn: (callback, delay) => {
      intervals.push({ callback, delay });
      return intervals.length;
    }
  });
  await connectManual(dom);
  const idleTimer = intervals.find(interval => interval.delay === 2000);
  assert.ok(idleTimer);
  await openManual(dom);
  const manualEnabled = () => !dom.elements.get("main-content").innerHTML.match(/data-action="manual-heater-on"[^>]*disabled/);
  assert.equal(manualEnabled(), true);
  assert.match(dom.elements.get("main-content").innerHTML, /Complete status/);
  const main = dom.elements.get("main-content");
  let currentHtml = main.innerHTML;
  let renderCount = 0;
  Object.defineProperty(main, "innerHTML", {
    get: () => currentHtml,
    set: value => {
      currentHtml = value;
      renderCount += 1;
    }
  });

  fake.emit(VOLCANO_UUIDS.prjstat1, uint16(0));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(manualEnabled(), true);
  assert.equal(dom.elements.get("manual-status-source").textContent, "Polled + notifications");
  assert.equal(renderCount, 0);
  fake.emit(VOLCANO_UUIDS.prjstat1, uint16(0));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(manualEnabled(), true);
  assert.equal(renderCount, 0);
  await idleTimer.callback();
  assert.equal(manualEnabled(), true);
  assert.equal(dom.elements.get("manual-status-source").textContent, "Complete status");
  assert.equal(renderCount, 0);

  fake.emit(VOLCANO_UUIDS.prjstat1, uint16(1));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(dom.elements.get("global-stop-button").hidden, false);
  clickAction(dom, "navigate", { view: "run" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("The Growing Chamber"), "Run view with notified heater");
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="request-start"[^>]*disabled/);
  await openManual(dom);
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /data-action="manual-heater-off"[^>]*disabled/);

  fake.state.prjstat1 = 0;
  await idleTimer.callback();
  assert.equal(dom.elements.get("global-stop-button").hidden, true);
  clickAction(dom, "navigate", { view: "run" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("The Growing Chamber"), "Run view after complete off status");
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /data-action="request-start"[^>]*disabled/);

  fake.emit(VOLCANO_UUIDS.prjstat2, uint16(0x0040));
  await new Promise(resolve => setImmediate(resolve));
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="request-start"[^>]*disabled/);
  await openManual(dom);
  dom.elements.get("start-modal").hidden = true;
  clickAction(dom, "manual-heater-on");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("service mode"), "service-mode Manual guard");
  assert.equal(dom.elements.get("start-modal").hidden, true);
  await idleTimer.callback();
  assert.deepEqual(fake.writes, []);
});
