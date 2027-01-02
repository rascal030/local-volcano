import { decodePrjstat1, decodePrjstat2, decodeTemperature } from "./ble-codec.js?v=0.2.1";
import { BleOperationQueue } from "./ble-queue.js?v=0.2.1";
import { VOLCANO_UUIDS } from "./volcano-ble.js?v=0.2.1";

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
    queue = null,
    generation = 1,
    diagnostics = null,
    characteristics = {},
    timeoutMs = 5000,
    confirmTimeoutMs = 2000,
    confirmPollMs = 100,
    now = () => performance.now(),
    wallNow = () => Date.now(),
    timers = globalThis
  }) {
    this.controlService = controlService;
    this.statusService = statusService;
    this.generation = generation;
    this.diagnostics = diagnostics;
    this.characteristics = { ...(characteristics ?? {}) };
    this.timeoutMs = timeoutMs;
    this.confirmTimeoutMs = confirmTimeoutMs;
    this.confirmPollMs = confirmPollMs;
    this.now = now;
    this.wallNow = wallNow;
    this.timers = timers;
    this.queue = queue ?? new BleOperationQueue({
      generation,
      diagnostics,
      now,
      timers,
      defaultTimeoutMs: timeoutMs
    });
    this.ready = null;
  }

  getReady() {
    if (!this.ready) {
      this.ready = this.initialize(this.controlService, this.statusService);
      this.ready.catch(() => {});
    }
    return this.ready;
  }

  async initialize(controlService, statusService) {
    const definitions = [
      ["target", controlService, VOLCANO_UUIDS.targetTemperature],
      ["heaterOn", controlService, VOLCANO_UUIDS.heaterOn],
      ["heaterOff", controlService, VOLCANO_UUIDS.heaterOff],
      ["pumpOn", controlService, VOLCANO_UUIDS.pumpOn],
      ["pumpOff", controlService, VOLCANO_UUIDS.pumpOff],
      ["currentTemperature", controlService, VOLCANO_UUIDS.currentTemperature],
      ["prjstat1", statusService, VOLCANO_UUIDS.prjstat1],
      ["prjstat2", statusService, VOLCANO_UUIDS.prjstat2]
    ];
    const characteristics = { ...this.characteristics };
    for (const [name, service, characteristicUuid] of definitions) {
      if (characteristics[name]) continue;
      characteristics[name] = await this.queue.run(`initialize.${name}`, () => service.getCharacteristic(characteristicUuid), {
        timeoutMs: this.timeoutMs
      });
    }
    this.characteristics = characteristics;
    return characteristics;
  }

  async enqueue(stage, operation, { kind = "routine", allowWhenUncertain = false } = {}) {
    const characteristics = await this.getReady();
    return this.queue.run(stage, () => operation(characteristics), {
      timeoutMs: this.timeoutMs,
      kind,
      allowWhenUncertain
    });
  }

  async readCharacteristics(characteristics) {
    const prjstat1Value = await characteristics.prjstat1.readValue();
    const prjstat2Value = await characteristics.prjstat2.readValue();
    const currentValue = await characteristics.currentTemperature.readValue();
    const targetValue = await characteristics.target.readValue();
    return {
      prjstat1: decodePrjstat1(prjstat1Value),
      prjstat2: decodePrjstat2(prjstat2Value),
      currentTemperature: decodeTemperature(currentValue),
      targetTemperature: decodeTemperature(targetValue),
      capturedAt: this.wallNow(),
      complete: true
    };
  }

  recordConfirmation(stage, outcome, startedAt, error = null) {
    try {
      this.diagnostics?.record?.({
        generation: this.generation,
        stage,
        operation: "confirmation",
        outcome,
        queueWaitMs: null,
        executionMs: Math.max(0, this.now() - startedAt),
        errorName: error?.browserName ?? error?.name ?? null,
        errorMessage: error?.browserMessage ?? error?.message ?? null,
        errorCode: error?.browserCode ?? error?.code ?? null
      });
    } catch {}
  }

  async confirm(characteristics, predicate, message, stage) {
    const startedAt = this.now();
    this.recordConfirmation(stage, "started", startedAt);
    try {
      while (true) {
        const status = await this.readCharacteristics(characteristics);
        if (predicate(status)) {
          this.recordConfirmation(stage, "success", startedAt);
          return status;
        }
        if (this.now() - startedAt >= this.confirmTimeoutMs) {
          throw new Error(message);
        }
        await new Promise(resolve => this.timers.setTimeout(resolve, this.confirmPollMs));
      }
    } catch (error) {
      this.recordConfirmation(stage, "error", startedAt, error);
      throw error;
    }
  }

  async readStatus({ recovery = false } = {}) {
    return this.enqueue("status.read", characteristics => this.readCharacteristics(characteristics), {
      kind: recovery ? "recovery-read" : "routine",
      allowWhenUncertain: recovery
    });
  }

  async assertSafeToStart() {
    const status = await this.readStatus();
    validateSafeStart(status);
    return status;
  }

  async setTargetTemperature(temperatureC) {
    const encoded = encodeTargetTemperature(temperatureC);
    return this.enqueue("target.write", async characteristics => {
      await characteristics.target.writeValue(encoded);
      return this.confirm(
        characteristics,
        status => status.targetTemperature !== null && Math.abs(status.targetTemperature - temperatureC) <= 0.11,
        "Target temperature write was not confirmed.",
        "target.confirm"
      );
    });
  }

  async setHeater(enabled) {
    return this.enqueue("heater.write", async characteristics => {
      const characteristic = enabled ? characteristics.heaterOn : characteristics.heaterOff;
      await characteristic.writeValue(new Uint8Array([enabled ? 1 : 0]));
      return this.confirm(
        characteristics,
        status => status.prjstat1.heaterRequested === enabled,
        "Heater state write was not confirmed.",
        "heater.confirm"
      );
    });
  }

  async setPump(enabled) {
    return this.enqueue("pump.write", async characteristics => {
      const characteristic = enabled ? characteristics.pumpOn : characteristics.pumpOff;
      await characteristic.writeValue(new Uint8Array([enabled ? 1 : 0]));
      return this.confirm(
        characteristics,
        status => status.prjstat1.pumpRequested === enabled,
        "Pump state write was not confirmed.",
        "pump.confirm"
      );
    });
  }

  async stop() {
    return this.enqueue("stop", async characteristics => {
      await characteristics.pumpOff.writeValue(new Uint8Array([0]));
      await characteristics.heaterOff.writeValue(new Uint8Array([0]));
      return this.confirm(
        characteristics,
        status => !status.prjstat1.pumpRequested && !status.prjstat1.heaterRequested,
        "Stop was not confirmed; verify the Volcano physically.",
        "stop.confirm"
      );
    }, { kind: "safe-stop", allowWhenUncertain: true });
  }
}
