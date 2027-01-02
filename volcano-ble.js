import {
  decodeAscii,
  decodePrjstat1,
  decodePrjstat2,
  decodeTemperature
} from "./ble-codec.js?v=0.3.0";
import { BleOperationError, BleOperationQueue } from "./ble-queue.js?v=0.3.0";

const UUID_SUFFIX = "5354-4f52-5a26-4249434b454c";
const uuid = prefix => `${prefix}-${UUID_SUFFIX}`;

export const VOLCANO_UUIDS = Object.freeze({
  controlService: uuid("10110000"),
  statusService: uuid("10100000"),
  currentTemperature: uuid("10110001"),
  targetTemperature: uuid("10110003"),
  heaterOn: uuid("1011000f"),
  heaterOff: uuid("10110010"),
  pumpOn: uuid("10110013"),
  pumpOff: uuid("10110014"),
  bleFirmware: uuid("10100004"),
  firmware: uuid("10100005"),
  model: uuid("10100007"),
  serialNumber: uuid("10100008"),
  prjstat1: uuid("1010000c"),
  prjstat2: uuid("1010000d")
});

export function createVolcanoDeviceRequestOptions(browserNavigator) {
  const userAgent = browserNavigator.userAgent ?? "";
  const isIOS = /iPhone|iPad|iPod|WebBLE\/1/.test(userAgent) ||
    (browserNavigator.platform === "MacIntel" && browserNavigator.maxTouchPoints > 1);

  if (isIOS) {
    return {
      filters: [{ namePrefix: "S&B" }],
      acceptAllDevices: false
    };
  }

  return {
    filters: [
      { services: [VOLCANO_UUIDS.controlService] },
      { namePrefix: "S&B VOLCANO H" },
      { namePrefix: "VOLCANO H" }
    ],
    optionalServices: [VOLCANO_UUIDS.controlService, VOLCANO_UUIDS.statusService]
  };
}

export class VolcanoReadonlyClient {
  constructor({
    onIdentity,
    onTemperature,
    onTargetTemperature,
    onStatus,
    onDisconnect,
    onHealthEvent = null,
    onTransportActivity = null,
    diagnostics = null,
    queueFactory = null,
    initialGeneration = 0,
    now = () => performance.now(),
    timers = globalThis
  } = {}) {
    this.onIdentity = onIdentity;
    this.onTemperature = onTemperature;
    this.onTargetTemperature = onTargetTemperature;
    this.onStatus = onStatus;
    this.onDisconnect = onDisconnect;
    this.onHealthEvent = onHealthEvent;
    this.onTransportActivity = onTransportActivity;
    this.diagnostics = diagnostics;
    this.queueFactory = queueFactory;
    this.now = now;
    this.timers = timers;
    this.device = null;
    this.services = null;
    this.characteristics = null;
    this.queue = null;
    this.generation = initialGeneration;
    this.gattListener = null;
    this.listeners = [];
    this.status = { prjstat1: null, prjstat2: null };
  }

  get connected() {
    return Boolean(this.device?.gatt?.connected);
  }

  createQueue(generation) {
    const factory = this.queueFactory ?? (options => new BleOperationQueue(options));
    return factory({
      generation,
      diagnostics: this.diagnostics,
      now: this.now,
      timers: this.timers,
      onStateChange: event => {
        if (generation === this.generation) this.onHealthEvent?.(event);
      },
      onTransportActivity: () => {
        if (generation === this.generation) this.onTransportActivity?.({ generation });
      }
    });
  }

  assertGeneration(generation) {
    if (generation !== this.generation) {
      throw new BleOperationError("connect", "connection_invalidated", "Connection attempt is no longer active.", { generation });
    }
  }

  async connect({ device: providedDevice = null } = {}) {
    if (!navigator.bluetooth) {
      throw new Error("Web Bluetooth is unavailable. Open this page in Bluefy over HTTPS.");
    }
    if (this.connected) {
      return;
    }

    const generation = ++this.generation;
    const queue = this.createQueue(generation);
    this.queue = queue;
    this.characteristics = null;
    this.status = { prjstat1: null, prjstat2: null };

    try {
      const device = providedDevice ?? await navigator.bluetooth.requestDevice(createVolcanoDeviceRequestOptions(navigator));
      this.assertGeneration(generation);
      this.device = device;
      this.gattListener = () => this.handleGattDisconnect(generation);
      device.addEventListener("gattserverdisconnected", this.gattListener);

      const server = await queue.run("gatt.connect", () => device.gatt.connect());
      this.assertGeneration(generation);
      const controlService = await queue.run("discovery.controlService", () => server.getPrimaryService(VOLCANO_UUIDS.controlService));
      this.assertGeneration(generation);
      const statusService = await queue.run("discovery.statusService", () => server.getPrimaryService(VOLCANO_UUIDS.statusService));
      this.assertGeneration(generation);
      this.services = { controlService, statusService };

      const currentTemperature = await this.getCharacteristic(controlService, VOLCANO_UUIDS.currentTemperature, queue, generation, "discovery.currentTemperature");
      const targetTemperature = await this.getCharacteristic(controlService, VOLCANO_UUIDS.targetTemperature, queue, generation, "discovery.targetTemperature");
      const prjstat1 = await this.getCharacteristic(statusService, VOLCANO_UUIDS.prjstat1, queue, generation, "discovery.prjstat1");
      const prjstat2 = await this.getCharacteristic(statusService, VOLCANO_UUIDS.prjstat2, queue, generation, "discovery.prjstat2");
      const heaterOn = await this.getCharacteristic(controlService, VOLCANO_UUIDS.heaterOn, queue, generation, "discovery.heaterOn");
      const heaterOff = await this.getCharacteristic(controlService, VOLCANO_UUIDS.heaterOff, queue, generation, "discovery.heaterOff");
      const pumpOn = await this.getCharacteristic(controlService, VOLCANO_UUIDS.pumpOn, queue, generation, "discovery.pumpOn");
      const pumpOff = await this.getCharacteristic(controlService, VOLCANO_UUIDS.pumpOff, queue, generation, "discovery.pumpOff");
      this.characteristics = {
        currentTemperature,
        target: targetTemperature,
        prjstat1,
        prjstat2,
        heaterOn,
        heaterOff,
        pumpOn,
        pumpOff
      };

      const identity = await this.readIdentity(statusService, queue, generation);
      this.assertGeneration(generation);
      this.onIdentity?.(identity);

      await this.subscribe(currentTemperature, value => {
        this.onTemperature?.(decodeTemperature(value));
      }, queue, generation, "notifications.currentTemperature");
      await this.subscribe(targetTemperature, value => {
        this.onTargetTemperature?.(decodeTemperature(value));
      }, queue, generation, "notifications.targetTemperature");
      await this.subscribe(prjstat1, value => {
        this.status.prjstat1 = decodePrjstat1(value);
        this.emitStatus(generation);
      }, queue, generation, "notifications.prjstat1");
      await this.subscribe(prjstat2, value => {
        this.status.prjstat2 = decodePrjstat2(value);
        this.emitStatus(generation);
      }, queue, generation, "notifications.prjstat2");
      this.assertGeneration(generation);
    } catch (error) {
      if (generation === this.generation) {
        await this.disconnect();
      }
      throw error;
    }
  }

  async getCharacteristic(service, characteristicUuid, queue, generation, stage) {
    const characteristic = await queue.run(stage, () => service.getCharacteristic(characteristicUuid));
    this.assertGeneration(generation);
    return characteristic;
  }

  getControlServices() {
    if (!this.connected || !this.services || !this.characteristics || !this.queue) {
      throw new Error("Volcano is not connected.");
    }
    return {
      ...this.services,
      characteristics: { ...this.characteristics },
      queue: this.queue,
      generation: this.generation,
      diagnostics: this.diagnostics
    };
  }

  async readIdentity(statusService, queue, generation) {
    const fields = [
      ["model", VOLCANO_UUIDS.model],
      ["serialNumber", VOLCANO_UUIDS.serialNumber],
      ["firmware", VOLCANO_UUIDS.firmware],
      ["bleFirmware", VOLCANO_UUIDS.bleFirmware]
    ];
    const identity = {};

    for (const [field, characteristicUuid] of fields) {
      try {
        const characteristic = await this.getCharacteristic(statusService, characteristicUuid, queue, generation, `identity.${field}.discovery`);
        const value = await queue.run(`identity.${field}.read`, () => characteristic.readValue());
        this.assertGeneration(generation);
        identity[field] = decodeAscii(value);
      } catch (error) {
        if (error?.name === "NotFoundError" || error?.browserName === "NotFoundError") {
          identity[field] = null;
          continue;
        }
        throw error;
      }
    }

    return identity;
  }

  async subscribe(characteristic, callback, queue, generation, stage) {
    await queue.run(`${stage}.start`, () => characteristic.startNotifications());
    this.assertGeneration(generation);
    const listener = event => {
      if (generation !== this.generation) return;
      this.onTransportActivity?.({ generation });
      callback(event.target.value);
    };
    characteristic.addEventListener("characteristicvaluechanged", listener);
    this.listeners.push({ characteristic, listener, generation });
    const value = await queue.run(`${stage}.read`, () => characteristic.readValue());
    this.assertGeneration(generation);
    callback(value);
  }

  emitStatus(generation) {
    if (generation !== this.generation) return;
    this.onStatus?.({
      prjstat1: this.status.prjstat1,
      prjstat2: this.status.prjstat2
    });
  }

  handleGattDisconnect(generation) {
    if (generation !== this.generation) return;
    const queue = this.queue;
    this.generation += 1;
    this.cleanup();
    this.device = null;
    this.queue = null;
    queue?.invalidate("gattserverdisconnected");
    this.onDisconnect?.();
  }

  cleanup() {
    this.services = null;
    this.characteristics = null;
    for (const { characteristic, listener } of this.listeners) {
      characteristic.removeEventListener("characteristicvaluechanged", listener);
    }
    this.listeners = [];
    if (this.device && this.gattListener) {
      this.device.removeEventListener("gattserverdisconnected", this.gattListener);
    }
    this.gattListener = null;
  }

  async disconnect() {
    const device = this.device;
    const queue = this.queue;
    this.generation += 1;
    this.cleanup();
    this.device = null;
    this.queue = null;
    queue?.invalidate("explicit_disconnect");
    if (device?.gatt?.connected) {
      device.gatt.disconnect();
    }
  }
}
