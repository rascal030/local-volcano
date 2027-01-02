import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { APP_VERSION } from "../version.js";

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
    "global-message", "main-content", "toast", "start-modal", "start-modal-content", "confirm-action-button", "app-version", "manual-status-source", "device-status-source"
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

async function flush() {
  for (let index = 0; index < 20; index += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }
}

test("app views preserve timing settings, diagnostic copying, and version information", async t => {
  const dom = createDom();
  const indexedDb = createIndexedDb({
    calibrationState: {
      profiles: [{
        id: "profile-1",
        name: "Test balloon",
        nominalCapacityMl: 5000,
        referenceTemperatureC: 180,
        fullFillMs: 33000,
        createdAt: "2027-01-01T12:00:00.000Z"
      }],
      activeProfileId: "profile-1"
    }
  });
  const requests = [];
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalFormData = globalThis.FormData;
  const originalSetTimeout = globalThis.setTimeout;
  let copiedReport = null;
  let clipboardError = null;
  let bluetoothCalls = 0;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async report => {
          if (clipboardError) throw clipboardError;
          copiedReport = report;
        }
      },
      bluetooth: {
        getDevices: async () => {
          bluetoothCalls += 1;
          throw new Error("getDevices must not be called on first landing");
        },
        requestDevice: async () => {
          bluetoothCalls += 1;
          throw new Error("requestDevice must not be called on first landing");
        }
      }
    }
  });
  globalThis.document = dom.document;
  globalThis.indexedDB = indexedDb;
  globalThis.setInterval = () => 0;
  globalThis.setTimeout = () => 0;
  globalThis.FormData = class {
    constructor(form) {
      this.values = form.values;
    }

    get(key) {
      return this.values[key];
    }
  };
  t.after(() => {
    if (navigatorDescriptor) Object.defineProperty(globalThis, "navigator", navigatorDescriptor);
    else delete globalThis.navigator;
    globalThis.FormData = originalFormData;
    globalThis.setTimeout = originalSetTimeout;
  });
  const catalog = JSON.parse(await readFile(new URL("../presets.json", import.meta.url), "utf8"));
  globalThis.fetch = async url => {
    requests.push(url);
    return { ok: true, json: async () => catalog };
  };

  await import("../app.js");
  await flush();
  assert.match(dom.elements.get("main-content").innerHTML, /Ready when you are/);
  assert.match(dom.elements.get("main-content").innerHTML, /Program 1/);
  assert.equal(dom.elements.get("app-version").textContent, `App v${APP_VERSION}`);
  assert.equal(bluetoothCalls, 0);
  assert.match(dom.elements.get("main-content").innerHTML, /value="0.5"/);
  assert.match(dom.elements.get("main-content").innerHTML, /6.6 s base \+ 0.5 s top-up/);
  assert.match(dom.elements.get("main-content").innerHTML, /7.1 s/);
  assert.match(dom.elements.get("main-content").innerHTML, /35.5 s/);
  assert.match(dom.elements.get("main-content").innerHTML, /not a measured deflation rate/);

  for (const [view, expected] of [["presets", "Preset library"], ["calibrate", "Balloon calibration"], ["manual", "Manual control"], ["device", "Device &amp; privacy"], ["run", "Ready when you are"]]) {
    dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view } }) } });
    await flush();
    assert.match(dom.elements.get("main-content").innerHTML, new RegExp(expected));
  }

  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view: "device" } }) } });
  await flush();
  assert.match(dom.elements.get("main-content").innerHTML, /Connection health/);
  assert.match(dom.elements.get("main-content").innerHTML, /BLE diagnostics/);
  assert.equal(dom.elements.get("main-content").innerHTML.includes(`<dt>App version</dt><dd>v${APP_VERSION}</dd>`), true);
  assert.match(dom.elements.get("main-content").innerHTML, /<dt>Firmware<\/dt>/);
  assert.match(dom.elements.get("main-content").innerHTML, /<dt>BLE firmware<\/dt>/);

  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "copy-diagnostics" } }) } });
  await flush();
  assert.match(copiedReport, /schemaVersion/);
  assert.equal(JSON.parse(copiedReport).appVersion, APP_VERSION);
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /diagnostic-report/);
  assert.match(dom.elements.get("global-message").textContent, /copied to the clipboard/);

  clipboardError = new Error("Clipboard denied");
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "copy-diagnostics" } }) } });
  await flush();
  assert.match(dom.elements.get("main-content").innerHTML, /Manual copy fallback/);
  assert.match(dom.elements.get("main-content").innerHTML, /diagnostic-report/);
  assert.match(dom.elements.get("main-content").innerHTML, /schemaVersion/);
  assert.match(dom.elements.get("global-message").textContent, /Automatic copy failed/);

  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "clear-diagnostics" } }) } });
  await flush();
  assert.match(dom.elements.get("main-content").innerHTML, /Confirm clear/);
  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "confirm-clear-diagnostics" } }) } });
  await flush();
  assert.doesNotMatch(dom.elements.get("main-content").innerHTML, /diagnostic-report/);
  assert.equal(dom.elements.get("global-message").textContent, "Local diagnostics cleared.");

  dom.handlers.click({ target: { closest: () => ({ dataset: { action: "navigate", view: "run" } }) } });
  await flush();
  dom.handlers.submit({
    target: { id: "timing-settings-form", values: { deflationCompensationSeconds: "0.8" } },
    preventDefault: () => {}
  });
  await flush();
  assert.deepEqual(indexedDb.values.get("settings"), { deflationCompensationMs: 800, lastPresetId: null });
  assert.match(dom.elements.get("main-content").innerHTML, /value="0.8"/);
  assert.match(dom.elements.get("main-content").innerHTML, /6.6 s base \+ 0.8 s top-up/);
  assert.match(dom.elements.get("main-content").innerHTML, /7.4 s/);
  assert.match(dom.elements.get("main-content").innerHTML, /37 s/);
  assert.deepEqual(requests, [`./presets.json?v=${APP_VERSION}`]);

  dom.handlers.submit({
    target: { id: "timing-settings-form", values: { deflationCompensationSeconds: "10.001" } },
    preventDefault: () => {}
  });
  await flush();
  assert.deepEqual(indexedDb.values.get("settings"), { deflationCompensationMs: 800, lastPresetId: null });
  assert.match(dom.elements.get("global-message").textContent, /whole-millisecond increments/);
  assert.deepEqual(requests, [`./presets.json?v=${APP_VERSION}`]);
});
