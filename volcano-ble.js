import {
  decodeAscii,
  decodePrjstat1,
  decodePrjstat2,
  decodeTemperature
} from "./ble-codec.js";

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
  constructor({ onIdentity, onTemperature, onTargetTemperature, onStatus, onDisconnect } = {}) {
    this.onIdentity = onIdentity;
    this.onTemperature = onTemperature;
    this.onTargetTemperature = onTargetTemperature;
    this.onStatus = onStatus;
    this.onDisconnect = onDisconnect;
    this.device = null;
    this.services = null;
    this.listeners = [];
    this.status = { prjstat1: null, prjstat2: null };
    this.handleGattDisconnect = this.handleGattDisconnect.bind(this);
  }

  get connected() {
    return Boolean(this.device?.gatt?.connected);
  }

  async connect() {
    if (!navigator.bluetooth) {
      throw new Error("Web Bluetooth is unavailable. Open this page in Bluefy over HTTPS.");
    }
    if (this.connected) {
      return;
    }

    const device = await navigator.bluetooth.requestDevice(createVolcanoDeviceRequestOptions(navigator));

    this.device = device;
    device.addEventListener("gattserverdisconnected", this.handleGattDisconnect);

    try {
      const server = await device.gatt.connect();
      const [controlService, statusService] = await Promise.all([
        server.getPrimaryService(VOLCANO_UUIDS.controlService),
        server.getPrimaryService(VOLCANO_UUIDS.statusService)
      ]);
      this.services = { controlService, statusService };

      const currentTemperature = await controlService.getCharacteristic(VOLCANO_UUIDS.currentTemperature);
      const targetTemperature = await controlService.getCharacteristic(VOLCANO_UUIDS.targetTemperature);
      const prjstat1 = await statusService.getCharacteristic(VOLCANO_UUIDS.prjstat1);
      const prjstat2 = await statusService.getCharacteristic(VOLCANO_UUIDS.prjstat2).catch(() => null);

      const identity = await this.readIdentity(statusService);
      this.onIdentity?.(identity);

      await this.subscribe(currentTemperature, value => {
        this.onTemperature?.(decodeTemperature(value));
      });
      await this.subscribe(targetTemperature, value => {
        this.onTargetTemperature?.(decodeTemperature(value));
      });
      await this.subscribe(prjstat1, value => {
        this.status.prjstat1 = decodePrjstat1(value);
        this.emitStatus();
      });
      if (prjstat2) {
        await this.subscribe(prjstat2, value => {
          this.status.prjstat2 = decodePrjstat2(value);
          this.emitStatus();
        });
      }
    } catch (error) {
      await this.disconnect();
      throw error;
    }
  }

  getControlServices() {
    if (!this.connected || !this.services) {
      throw new Error("Volcano is not connected.");
    }
    return this.services;
  }

  async readIdentity(statusService) {
    const fields = [
      ["model", VOLCANO_UUIDS.model],
      ["serialNumber", VOLCANO_UUIDS.serialNumber],
      ["firmware", VOLCANO_UUIDS.firmware],
      ["bleFirmware", VOLCANO_UUIDS.bleFirmware]
    ];
    const identity = {};

    for (const [field, characteristicUuid] of fields) {
      try {
        const characteristic = await statusService.getCharacteristic(characteristicUuid);
        identity[field] = decodeAscii(await characteristic.readValue());
      } catch {
        identity[field] = null;
      }
    }

    return identity;
  }

  async subscribe(characteristic, callback) {
    await characteristic.startNotifications();
    const listener = event => callback(event.target.value);
    characteristic.addEventListener("characteristicvaluechanged", listener);
    this.listeners.push({ characteristic, listener });
    callback(await characteristic.readValue());
  }

  emitStatus() {
    this.onStatus?.({
      prjstat1: this.status.prjstat1,
      prjstat2: this.status.prjstat2
    });
  }

  handleGattDisconnect() {
    this.cleanup();
    this.device = null;
    this.onDisconnect?.();
  }

  cleanup() {
    this.services = null;
    for (const { characteristic, listener } of this.listeners) {
      characteristic.removeEventListener("characteristicvaluechanged", listener);
    }
    this.listeners = [];
    if (this.device) {
      this.device.removeEventListener("gattserverdisconnected", this.handleGattDisconnect);
    }
  }

  async disconnect() {
    const device = this.device;
    this.cleanup();
    this.device = null;
    if (device?.gatt?.connected) {
      device.gatt.disconnect();
    }
  }
}
