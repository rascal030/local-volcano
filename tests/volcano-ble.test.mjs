import test from "node:test";
import assert from "node:assert/strict";
import { VolcanoControl } from "../control.js";
import {
  VOLCANO_UUIDS,
  VolcanoReadonlyClient,
  createVolcanoDeviceRequestOptions
} from "../volcano-ble.js";

const iosExpected = {
  filters: [{ namePrefix: "S&B" }],
  acceptAllDevices: false
};

test("iPhone uses the official S&B short-prefix discovery options", () => {
  const options = createVolcanoDeviceRequestOptions({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    platform: "iPhone",
    maxTouchPoints: 5
  });
  assert.deepEqual(options, iosExpected);
  assert.equal("optionalServices" in options, false);
});

test("iPad and WebBLE use the same iOS discovery options", () => {
  for (const userAgent of ["Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)", "WebBLE/1"]) {
    assert.deepEqual(createVolcanoDeviceRequestOptions({ userAgent, platform: "", maxTouchPoints: 0 }), iosExpected);
  }
});

test("iPadOS desktop user agent is detected through touch support", () => {
  const options = createVolcanoDeviceRequestOptions({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    platform: "MacIntel",
    maxTouchPoints: 5
  });
  assert.deepEqual(options, iosExpected);
});

test("desktop retains name/service filters and optional Volcano services", () => {
  const options = createVolcanoDeviceRequestOptions({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    platform: "MacIntel",
    maxTouchPoints: 0
  });
  assert.deepEqual(options.filters, [
    { services: [VOLCANO_UUIDS.controlService] },
    { namePrefix: "S&B VOLCANO H" },
    { namePrefix: "VOLCANO H" }
  ]);
  assert.deepEqual(options.optionalServices, [
    VOLCANO_UUIDS.controlService,
    VOLCANO_UUIDS.statusService
  ]);
});

test("each device request receives independent options", () => {
  const browserNavigator = { userAgent: "Desktop", platform: "MacIntel", maxTouchPoints: 0 };
  const first = createVolcanoDeviceRequestOptions(browserNavigator);
  first.optionalServices.length = 0;
  const second = createVolcanoDeviceRequestOptions(browserNavigator);
  assert.equal(second.optionalServices.length, 2);
});

function uint16(value) {
  const buffer = new ArrayBuffer(2);
  new DataView(buffer).setUint16(0, value, true);
  return buffer;
}

function createFakeDevice({ failRead = null } = {}) {
  let active = 0;
  let maximumActive = 0;
  const listeners = new Map();
  const gattListeners = new Set();
  const notifications = new Set();
  const discoveries = [];
  const events = [];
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
    if (characteristicUuid === failRead) throw new Error("identity exploded");
    if (characteristicUuid === VOLCANO_UUIDS.currentTemperature || characteristicUuid === VOLCANO_UUIDS.targetTemperature) return uint16(1800);
    if (characteristicUuid === VOLCANO_UUIDS.prjstat1 || characteristicUuid === VOLCANO_UUIDS.prjstat2) return uint16(0);
    if (characteristicUuid === VOLCANO_UUIDS.model) return new TextEncoder().encode("Volcano Hybrid");
    if (characteristicUuid === VOLCANO_UUIDS.serialNumber) return new TextEncoder().encode("SERIAL123");
    if (characteristicUuid === VOLCANO_UUIDS.firmware) return new TextEncoder().encode("1.0");
    if (characteristicUuid === VOLCANO_UUIDS.bleFirmware) return new TextEncoder().encode("2.0");
    return uint16(0);
  };
  const characteristic = characteristicUuid => ({
    readValue: () => operation(() => valueFor(characteristicUuid)),
    startNotifications: () => operation(() => {
      notifications.add(characteristicUuid);
      events.push(`notify:${characteristicUuid}`);
    }),
    addEventListener: (name, listener) => {
      if (!listeners.has(characteristicUuid)) listeners.set(characteristicUuid, new Set());
      listeners.get(characteristicUuid).add(listener);
    },
    removeEventListener: (name, listener) => listeners.get(characteristicUuid)?.delete(listener)
  });
  const characteristics = new Map();
  const characteristicFor = characteristicUuid => {
    if (!characteristics.has(characteristicUuid)) characteristics.set(characteristicUuid, characteristic(characteristicUuid));
    return characteristics.get(characteristicUuid);
  };
  const service = {
    getCharacteristic: characteristicUuid => operation(() => {
      discoveries.push(characteristicUuid);
      events.push(`discover:${characteristicUuid}`);
      return characteristicFor(characteristicUuid);
    })
  };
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
    characteristics,
    notifications,
    discoveries,
    events,
    getMaxActive: () => maximumActive,
    emit: (characteristicUuid, value) => {
      for (const listener of listeners.get(characteristicUuid) ?? []) listener({ target: { value } });
    }
  };
}

function installNavigator(t, device, { requestDevice = null, getDevices = null } = {}) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      userAgent: "Desktop",
      platform: "MacIntel",
      maxTouchPoints: 0,
      bluetooth: {
        requestDevice: requestDevice ?? (async () => device),
        ...(getDevices ? { getDevices } : {})
      }
    }
  });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "navigator", descriptor);
    else delete globalThis.navigator;
  });
}

test("client setup is serialized and shares its queue and discoveries with control", async t => {
  const fake = createFakeDevice();
  installNavigator(t, fake.device);
  let identity = null;
  const client = new VolcanoReadonlyClient({ initialGeneration: 41, onIdentity: value => { identity = value; } });
  await client.connect();

  assert.equal(identity.serialNumber, "SERIAL123");
  assert.equal(fake.getMaxActive(), 1);
  assert.equal(fake.notifications.size, 4);
  const required = [
    VOLCANO_UUIDS.currentTemperature,
    VOLCANO_UUIDS.targetTemperature,
    VOLCANO_UUIDS.prjstat1,
    VOLCANO_UUIDS.prjstat2,
    VOLCANO_UUIDS.heaterOn,
    VOLCANO_UUIDS.heaterOff,
    VOLCANO_UUIDS.pumpOn,
    VOLCANO_UUIDS.pumpOff
  ];
  const firstNotification = fake.events.findIndex(event => event.startsWith("notify:"));
  for (const characteristicUuid of required) {
    assert.equal(fake.discoveries.filter(uuid => uuid === characteristicUuid).length, 1);
    assert.equal(fake.events.indexOf(`discover:${characteristicUuid}`) < firstNotification, true);
  }
  const context = client.getControlServices();
  assert.equal(context.queue, client.queue);
  assert.equal(context.generation, 42);
  assert.equal(context.generation, client.generation);
  assert.equal(Object.keys(context.characteristics).length, 8);
  const discoveryCount = fake.discoveries.length;
  const control = new VolcanoControl(context);
  const status = await control.readStatus();
  assert.equal(status.complete, true);
  assert.equal(fake.discoveries.length, discoveryCount);
  assert.equal(fake.getMaxActive(), 1);
  const queue = client.queue;
  await client.disconnect();
  assert.equal(queue.state, "invalidated");
  assert.equal(client.connected, false);
  assert.equal(client.characteristics, null);
});

test("client reuses a supplied granted device without requestDevice", async t => {
  const fake = createFakeDevice();
  let deviceRequests = 0;
  installNavigator(t, fake.device, {
    requestDevice: async () => {
      deviceRequests += 1;
      throw new Error("Device chooser must not open");
    }
  });
  const client = new VolcanoReadonlyClient();
  await client.connect({ device: fake.device });
  assert.equal(deviceRequests, 0);
  assert.equal(client.connected, true);
  assert.equal(fake.notifications.size, 4);
  assert.equal(fake.getMaxActive(), 1);
  const control = new VolcanoControl(client.getControlServices());
  assert.equal((await control.readStatus()).complete, true);
  await client.disconnect();
  assert.equal(client.connected, false);
});

test("unexpected disconnect invalidates old callbacks and cannot disconnect a new generation", async t => {
  const fake = createFakeDevice();
  installNavigator(t, fake.device);
  let disconnects = 0;
  let statusUpdates = 0;
  const client = new VolcanoReadonlyClient({
    onDisconnect: () => { disconnects += 1; },
    onStatus: () => { statusUpdates += 1; }
  });
  await client.connect();
  const oldGeneration = client.generation;
  const oldQueue = client.queue;
  fake.device.emitDisconnect();

  assert.equal(disconnects, 1);
  assert.equal(oldQueue.state, "invalidated");
  const updatesAfterDisconnect = statusUpdates;
  fake.emit(VOLCANO_UUIDS.prjstat1, uint16(1));
  assert.equal(statusUpdates, updatesAfterDisconnect);

  await client.connect();
  client.handleGattDisconnect(oldGeneration);
  assert.equal(disconnects, 1);
  assert.equal(client.connected, true);
  await client.disconnect();
});

test("identity read failures are not swallowed", async t => {
  const fake = createFakeDevice({ failRead: VOLCANO_UUIDS.serialNumber });
  installNavigator(t, fake.device);
  const client = new VolcanoReadonlyClient();
  await assert.rejects(client.connect(), /identity exploded/);
  assert.equal(client.connected, false);
  assert.equal(fake.getMaxActive(), 1);
});
