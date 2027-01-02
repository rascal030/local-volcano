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
    "global-message", "main-content", "toast", "start-modal", "start-modal-content", "app-version"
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

function createIndexedDb() {
  const values = new Map();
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

test("app views copy diagnostics directly and show manual fallback only after clipboard failure", async t => {
  const dom = createDom();
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalSetTimeout = globalThis.setTimeout;
  let copiedReport = null;
  let clipboardError = null;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: async report => {
          if (clipboardError) throw clipboardError;
          copiedReport = report;
        }
      }
    }
  });
  t.after(() => {
    if (navigatorDescriptor) Object.defineProperty(globalThis, "navigator", navigatorDescriptor);
    else delete globalThis.navigator;
    globalThis.setTimeout = originalSetTimeout;
  });
  globalThis.document = dom.document;
  globalThis.indexedDB = createIndexedDb();
  globalThis.setInterval = () => 0;
  globalThis.setTimeout = () => 0;
  const catalog = JSON.parse(await readFile(new URL("../presets.json", import.meta.url), "utf8"));
  globalThis.fetch = async () => ({ ok: true, json: async () => catalog });

  await import("../app.js");
  await flush();
  assert.match(dom.elements.get("main-content").innerHTML, /Ready when you are/);
  assert.match(dom.elements.get("main-content").innerHTML, /Program 1/);
  assert.equal(dom.elements.get("app-version").textContent, `App v${APP_VERSION}`);

  for (const [view, expected] of [["presets", "Preset library"], ["calibrate", "Balloon calibration"], ["device", "Device &amp; privacy"], ["run", "Ready when you are"]]) {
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
});
