import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
    "confirm-action-button", "app-version", "manual-status-source", "device-status-source"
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

function createIndexedDb(initial = {}, { failReads = new Set(), failWrites = new Set() } = {}) {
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
              if (failReads.has(key)) {
                request.error = new Error(`read failed: ${key}`);
                request.onerror?.();
                return;
              }
              request.result = values.get(key);
              request.onsuccess?.();
            });
            return request;
          },
          put: (value, key) => {
            if (failWrites.has(key)) {
              queueMicrotask(() => {
                transaction.error = new Error(`write failed: ${key}`);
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

async function waitFor(predicate, message) {
  for (let index = 0; index < 300; index += 1) {
    if (predicate()) return;
    await new Promise(resolve => setImmediate(resolve));
  }
  throw new Error(`Timed out waiting for ${message}`);
}

function clickAction(dom, action, extra = {}) {
  dom.handlers.click({ target: { closest: () => ({ dataset: { action, ...extra } }) } });
}

function submitForm(dom, id, values) {
  dom.handlers.submit({ target: { id, values }, preventDefault: () => {} });
}

function setup(t, indexedDb) {
  const names = ["document", "indexedDB", "setInterval", "setTimeout", "fetch", "navigator", "FormData"];
  const descriptors = new Map(names.map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  t.after(() => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  });
  const dom = createDom();
  const bluetooth = { calls: 0 };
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
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent: "Desktop",
      platform: "MacIntel",
      maxTouchPoints: 0,
      clipboard: { writeText: async () => {} },
      bluetooth: {
        getDevices: async () => {
          bluetooth.calls += 1;
          throw new Error("Bluetooth must not be used by local editing");
        },
        requestDevice: async () => {
          bluetooth.calls += 1;
          throw new Error("Bluetooth must not be used by local editing");
        }
      }
    }
  });
  return { dom, bluetooth };
}

function calibrationState() {
  return {
    profiles: [{
      id: "profile-1",
      name: "Test balloon",
      nominalCapacityMl: 5000,
      referenceTemperatureC: 180,
      fullFillMs: 33000,
      createdAt: "2027-01-01T12:00:00.000Z"
    }],
    activeProfileId: "profile-1"
  };
}

test("local preset and calibration workflows persist, update previews, and survive Git failure", async t => {
  const indexedDb = createIndexedDb({ [LOCAL_KEYS.calibrationState]: calibrationState() });
  const { dom, bluetooth } = setup(t, indexedDb);
  const catalog = JSON.parse(await readFile(new URL("../presets.json", import.meta.url), "utf8"));
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true, json: async () => structuredClone(catalog) };
  };
  await import("../app.js?scenario=local-data-main");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Workspace ready"), "initial local-data landing");

  clickAction(dom, "navigate", { view: "presets" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Read-only Git bootstrap"), "bootstrap Presets view");
  clickAction(dom, "import-bootstrap-presets");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("copied to your local library"), "bootstrap import");
  assert.deepEqual(indexedDb.values.get(LOCAL_KEYS.localPresets), catalog);
  assert.match(dom.elements.get("main-content").innerHTML, /Local<\/span>/);

  clickAction(dom, "new-preset");
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("preset-editor-form"), "new preset editor");
  clickAction(dom, "add-preset-step");
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("temperature-1"), "second preset step");
  submitForm(dom, "preset-editor-form", {
    name: "Local recipe",
    "temperature-0": "170",
    "share-0": "50",
    "temperature-1": "190",
    "share-1": "40"
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("exactly 100.00%"), "invalid preset shares");
  assert.equal(indexedDb.values.get(LOCAL_KEYS.localPresets).presets.length, 2);

  submitForm(dom, "preset-editor-form", {
    name: "Local recipe",
    "temperature-0": "170",
    "share-0": "25",
    "temperature-1": "190",
    "share-1": "75"
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Local preset saved"), "preset creation");
  const created = indexedDb.values.get(LOCAL_KEYS.localPresets).presets.find(preset => preset.name === "Local recipe");
  assert.ok(created?.id);
  assert.equal(indexedDb.values.get(LOCAL_KEYS.settings).lastPresetId, created.id);

  clickAction(dom, "edit-preset", { id: created.id });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Edit local preset"), "preset edit editor");
  submitForm(dom, "preset-editor-form", {
    name: "Renamed recipe",
    "temperature-0": "175",
    "share-0": "50",
    "temperature-1": "185",
    "share-1": "50"
  });
  await waitFor(() => indexedDb.values.get(LOCAL_KEYS.localPresets).presets.some(preset => preset.id === created.id && preset.name === "Renamed recipe"), "preset rename");
  const renamed = indexedDb.values.get(LOCAL_KEYS.localPresets).presets.find(preset => preset.id === created.id);
  assert.equal(renamed.name, "Renamed recipe");
  assert.deepEqual(renamed.steps, [{ temperatureC: 175, sharePercent: 50 }, { temperatureC: 185, sharePercent: 50 }]);

  clickAction(dom, "navigate", { view: "run" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes(`<option value="${created.id}" selected>`), "renamed preset selection");
  assert.match(dom.elements.get("main-content").innerHTML, /<span class="metric-label">Est\. time<\/span><span class="metric-value">34 s<\/span>/);

  clickAction(dom, "navigate", { view: "presets" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Renamed recipe"), "Preset view before deletion");
  clickAction(dom, "delete-preset", { id: created.id });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Confirm delete"), "delete confirmation");
  clickAction(dom, "confirm-delete-preset", { id: created.id });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Local preset deleted"), "preset deletion");
  assert.equal(indexedDb.values.get(LOCAL_KEYS.localPresets).presets.some(preset => preset.id === created.id), false);
  assert.equal(indexedDb.values.get(LOCAL_KEYS.settings).lastPresetId, "program-1");

  clickAction(dom, "navigate", { view: "calibrate" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Culture Calibration"), "Calibrate view");
  clickAction(dom, "edit-profile", { id: "profile-1" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("calibration-edit-form"), "calibration editor");
  submitForm(dom, "calibration-edit-form", {
    name: "Edited balloon",
    capacity: "3000",
    referenceTemperature: "175",
    fullFillSeconds: "27.0005"
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("whole-millisecond"), "invalid calibration endpoint");
  assert.equal(indexedDb.values.get(LOCAL_KEYS.calibrationState).profiles[0].fullFillMs, 33000);

  submitForm(dom, "calibration-edit-form", {
    name: "Edited balloon",
    capacity: "3000",
    referenceTemperature: "175",
    fullFillSeconds: "27.5"
  });
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Calibration details saved locally"), "calibration details save");
  const editedProfile = indexedDb.values.get(LOCAL_KEYS.calibrationState).profiles[0];
  assert.equal(editedProfile.id, "profile-1");
  assert.equal(editedProfile.createdAt, "2027-01-01T12:00:00.000Z");
  assert.equal(Number.isFinite(Date.parse(editedProfile.updatedAt)), true);
  assert.equal(editedProfile.name, "Edited balloon");
  assert.equal(editedProfile.nominalCapacityMl, 3000);
  assert.equal(editedProfile.referenceTemperatureC, 175);
  assert.equal(editedProfile.fullFillMs, 27500);

  clickAction(dom, "navigate", { view: "run" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("The Growing Chamber"), "updated schedule preview");
  assert.match(dom.elements.get("main-content").innerHTML, /<span class="metric-label">Est\. time<\/span><span class="metric-value">30 s<\/span>/);
  assert.equal(bluetooth.calls, 0);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url.startsWith("./presets.json?v="), true);

  const reloadDom = createDom();
  globalThis.document = reloadDom.document;
  globalThis.fetch = async () => { throw new Error("Git offline"); };
  await import("../app.js?scenario=local-data-reload");
  await waitFor(() => reloadDom.elements.get("global-message").textContent.includes("Workspace ready"), "offline reload");
  clickAction(reloadDom, "navigate", { view: "presets" });
  await waitFor(() => reloadDom.elements.get("main-content").innerHTML.includes("Git bootstrap unavailable"), "offline Presets view");
  assert.match(reloadDom.elements.get("main-content").innerHTML, /Your local library is unaffected/);
  assert.match(reloadDom.elements.get("main-content").innerHTML, /Program 1/);
  assert.doesNotMatch(reloadDom.elements.get("main-content").innerHTML, /Public Git bootstrap reference/);
  assert.doesNotMatch(reloadDom.elements.get("main-content").innerHTML, /Renamed recipe/);
  clickAction(reloadDom, "navigate", { view: "calibrate" });
  await waitFor(() => reloadDom.elements.get("main-content").innerHTML.includes("Edited balloon"), "reloaded calibration");
  assert.equal(bluetooth.calls, 0);
});

test("local preset read failure keeps Git read-only and disables destructive initialization", async t => {
  const existing = {
    schemaVersion: 1,
    presets: [{ id: "private-local", name: "Private local", steps: [{ temperatureC: 180, sharePercent: 100 }] }]
  };
  const indexedDb = createIndexedDb(
    { [LOCAL_KEYS.localPresets]: existing },
    { failReads: new Set([LOCAL_KEYS.localPresets]), failWrites: new Set([LOCAL_KEYS.localPresets]) }
  );
  const { dom, bluetooth } = setup(t, indexedDb);
  const catalog = JSON.parse(await readFile(new URL("../presets.json", import.meta.url), "utf8"));
  globalThis.fetch = async () => ({ ok: true, json: async () => catalog });
  await import("../app.js?scenario=local-data-read-failure");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("Workspace ready"), "read-failure landing");
  clickAction(dom, "navigate", { view: "presets" });
  await waitFor(() => dom.elements.get("main-content").innerHTML.includes("Local preset storage could not be loaded"), "local read error");
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="new-preset"[^>]*disabled/);
  assert.match(dom.elements.get("main-content").innerHTML, /data-action="import-bootstrap-presets"[^>]*disabled/);
  assert.match(dom.elements.get("main-content").innerHTML, /Program 1/);
  clickAction(dom, "import-bootstrap-presets");
  await waitFor(() => dom.elements.get("global-message").textContent.includes("import is disabled"), "blocked import");
  assert.deepEqual(indexedDb.values.get(LOCAL_KEYS.localPresets), existing);
  assert.equal(bluetooth.calls, 0);
});
