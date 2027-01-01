import { decodePrjstat1, decodePrjstat2, decodeTemperature } from "./ble-codec.js";
import { VOLCANO_UUIDS } from "./volcano-ble.js";

export function encodeTargetTemperature(temperatureC) {
  if (typeof temperatureC !== "number" || !Number.isFinite(temperatureC) || temperatureC < 40 || temperatureC > 230) {
    throw new Error("Target temperature must be between 40 and 230 °C.");
  }
  const buffer = new ArrayBuffer(4);
  new DataView(buffer).setUint32(0, Math.round(temperatureC * 10), true);
  return buffer;
}

export function validateSafeStart(status) {
  const first = status.prjstat1;
  const second = status.prjstat2;
  if (!first || !second) {
    throw new Error("Device status is incomplete.");
  }
  if (second.serviceMode) {
    throw new Error("Volcano service mode is active.");
  }
  if (first.heaterFault || first.commonFault || first.pumpFault || second.fault) {
    throw new Error("Volcano reports a fault.");
  }
  if (first.heaterRequested || first.pumpRequested) {
    throw new Error("Heater or pump is already active. Stop it before starting.");
  }
  return true;
}

export class VolcanoControl {
  constructor({
    controlService,
    statusService,
    timeoutMs = 5000,
    confirmTimeoutMs = 2000,
    confirmPollMs = 100,
    now = () => performance.now(),
    timers = globalThis
  }) {
    this.timeoutMs = timeoutMs;
    this.confirmTimeoutMs = confirmTimeoutMs;
    this.confirmPollMs = confirmPollMs;
    this.now = now;
    this.timers = timers;
    this.tail = Promise.resolve();
    this.ready = this.initialize(controlService, statusService);
  }

  async initialize(controlService, statusService) {
    const [target, heaterOn, heaterOff, pumpOn, pumpOff, currentTemperature, prjstat1, prjstat2] = await Promise.all([
      controlService.getCharacteristic(VOLCANO_UUIDS.targetTemperature),
      controlService.getCharacteristic(VOLCANO_UUIDS.heaterOn),
      controlService.getCharacteristic(VOLCANO_UUIDS.heaterOff),
      controlService.getCharacteristic(VOLCANO_UUIDS.pumpOn),
      controlService.getCharacteristic(VOLCANO_UUIDS.pumpOff),
      controlService.getCharacteristic(VOLCANO_UUIDS.currentTemperature),
      statusService.getCharacteristic(VOLCANO_UUIDS.prjstat1),
      statusService.getCharacteristic(VOLCANO_UUIDS.prjstat2)
    ]);
    return { target, heaterOn, heaterOff, pumpOn, pumpOff, currentTemperature, prjstat1, prjstat2 };
  }

  enqueue(operation) {
    const actual = this.tail.then(async () => operation(await this.ready));
    this.tail = actual.catch(() => {});
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = this.timers.setTimeout(() => reject(new Error("BLE command timed out.")), this.timeoutMs);
    });
    return Promise.race([actual, timeout]).finally(() => this.timers.clearTimeout(timer));
  }

  async readCharacteristics(characteristics) {
    const [prjstat1Value, prjstat2Value, currentValue, targetValue] = await Promise.all([
      characteristics.prjstat1.readValue(),
      characteristics.prjstat2.readValue(),
      characteristics.currentTemperature.readValue(),
      characteristics.target.readValue()
    ]);
    return {
      prjstat1: decodePrjstat1(prjstat1Value),
      prjstat2: decodePrjstat2(prjstat2Value),
      currentTemperature: decodeTemperature(currentValue),
      targetTemperature: decodeTemperature(targetValue)
    };
  }

  async confirm(characteristics, predicate, message) {
    const startedAt = this.now();
    while (true) {
      const status = await this.readCharacteristics(characteristics);
      if (predicate(status)) {
        return status;
      }
      if (this.now() - startedAt >= this.confirmTimeoutMs) {
        throw new Error(message);
      }
      await new Promise(resolve => this.timers.setTimeout(resolve, this.confirmPollMs));
    }
  }

  async readStatus() {
    return this.enqueue(characteristics => this.readCharacteristics(characteristics));
  }

  async assertSafeToStart() {
    const status = await this.readStatus();
    validateSafeStart(status);
    return status;
  }

  async setTargetTemperature(temperatureC) {
    const encoded = encodeTargetTemperature(temperatureC);
    return this.enqueue(async characteristics => {
      await characteristics.target.writeValue(encoded);
      return this.confirm(
        characteristics,
        status => status.targetTemperature !== null && Math.abs(status.targetTemperature - temperatureC) <= 0.11,
        "Target temperature write was not confirmed."
      );
    });
  }

  async setHeater(enabled) {
    return this.enqueue(async characteristics => {
      const characteristic = enabled ? characteristics.heaterOn : characteristics.heaterOff;
      await characteristic.writeValue(new Uint8Array([enabled ? 1 : 0]));
      return this.confirm(
        characteristics,
        status => status.prjstat1.heaterRequested === enabled,
        "Heater state write was not confirmed."
      );
    });
  }

  async setPump(enabled) {
    return this.enqueue(async characteristics => {
      const characteristic = enabled ? characteristics.pumpOn : characteristics.pumpOff;
      await characteristic.writeValue(new Uint8Array([enabled ? 1 : 0]));
      return this.confirm(
        characteristics,
        status => status.prjstat1.pumpRequested === enabled,
        "Pump state write was not confirmed."
      );
    });
  }

  async stop() {
    return this.enqueue(async characteristics => {
      await characteristics.pumpOff.writeValue(new Uint8Array([0]));
      await characteristics.heaterOff.writeValue(new Uint8Array([0]));
      return this.confirm(
        characteristics,
        status => !status.prjstat1.pumpRequested && !status.prjstat1.heaterRequested,
        "Stop was not confirmed; verify the Volcano physically."
      );
    });
  }
}
