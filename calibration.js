import { waitForTemperature } from "./temperature.js?v=0.2.2";
import { ActiveFillClock, delay } from "./timing.js?v=0.2.2";

export class CalibrationSession {
  constructor({
    control,
    now = () => performance.now(),
    delayFn = delay,
    onUpdate = () => {},
    toleranceC = 2,
    dwellMs = 1500,
    timeoutMs = 120000,
    pollIntervalMs = 500
  }) {
    this.control = control;
    this.now = now;
    this.delayFn = delayFn;
    this.onUpdate = onUpdate;
    this.toleranceC = toleranceC;
    this.dwellMs = dwellMs;
    this.timeoutMs = timeoutMs;
    this.pollIntervalMs = pollIntervalMs;
    this.clock = new ActiveFillClock(now);
    this.runId = 0;
    this.state = "idle";
    this.referenceTemperatureC = null;
    this.currentTemperature = null;
    this.targetTemperature = null;
    this.status = null;
    this.message = "Ready";
    this.error = null;
    this.loopPromise = null;
  }

  get active() {
    return ["heating", "ready", "filling"].includes(this.state);
  }

  snapshot() {
    return {
      state: this.state,
      active: this.active,
      elapsedMs: this.clock.elapsed(),
      referenceTemperatureC: this.referenceTemperatureC,
      currentTemperature: this.currentTemperature,
      targetTemperature: this.targetTemperature,
      status: this.status,
      message: this.message,
      error: this.error
    };
  }

  emit(message) {
    if (message) {
      this.message = message;
    }
    this.onUpdate(this.snapshot());
  }

  isCurrent(token) {
    return token === this.runId;
  }

  updateStatus(status) {
    this.status = status;
    this.currentTemperature = status.currentTemperature;
    this.targetTemperature = status.targetTemperature;
    this.emit();
  }

  start(referenceTemperatureC) {
    if (this.active || this.state === "stopping") {
      throw new Error("Calibration is already active.");
    }
    if (this.state === "unknown") {
      throw new Error("Device state is unknown. Reconnect before calibrating.");
    }
    if (typeof referenceTemperatureC !== "number" || referenceTemperatureC < 40 || referenceTemperatureC > 230) {
      throw new Error("Reference temperature must be between 40 and 230 °C.");
    }
    this.clock.reset();
    this.referenceTemperatureC = referenceTemperatureC;
    this.error = null;
    this.state = "heating";
    const token = ++this.runId;
    this.emit("Checking device status…");
    this.loopPromise = this.prepare(token).catch(error => this.abort(error.message, token));
    return this.loopPromise;
  }

  async prepare(token) {
    await this.control.assertSafeToStart();
    if (!this.isCurrent(token)) return;
    await this.control.setTargetTemperature(this.referenceTemperatureC);
    if (!this.isCurrent(token)) return;
    await this.control.setHeater(true);
    if (!this.isCurrent(token)) return;
    this.emit(`Heating to ${this.referenceTemperatureC} °C…`);
    const result = await waitForTemperature({
      control: this.control,
      targetC: this.referenceTemperatureC,
      now: this.now,
      delayFn: this.delayFn,
      toleranceC: this.toleranceC,
      dwellMs: this.dwellMs,
      timeoutMs: this.timeoutMs,
      pollIntervalMs: this.pollIntervalMs,
      shouldContinue: () => this.isCurrent(token),
      onSample: status => this.updateStatus(status)
    });
    if (!result.completed || !this.isCurrent(token)) return;
    this.state = "ready";
    this.emit("Temperature ready. Attach the balloon, then start filling.");
  }

  async startFilling() {
    if (this.state !== "ready") {
      throw new Error("Calibration is not ready for filling.");
    }
    const token = this.runId;
    this.state = "filling";
    this.emit("Starting pump…");
    try {
      const status = await this.control.setPump(true);
      if (!this.isCurrent(token)) return false;
      this.updateStatus(status);
      if (!status.prjstat1.pumpEnabled) {
        throw new Error("Pump did not enable.");
      }
      this.clock.start();
      this.emit("Filling. Tap ‘Balloon full’ at the endpoint.");
      return true;
    } catch (error) {
      await this.abort(error.message, token);
      return false;
    }
  }

  async markFull() {
    if (this.state !== "filling") {
      throw new Error("Calibration is not filling.");
    }
    const fullFillMs = Math.round(this.clock.pause());
    if (fullFillMs <= 0) {
      throw new Error("Measured fill time must be greater than zero.");
    }
    await this.finishStop("complete", "Calibration captured. Heater and pump are off.");
    if (this.state !== "complete") {
      throw new Error("Calibration was not saved because stop was not confirmed.");
    }
    return { fullFillMs, status: this.status };
  }

  async finishStop(finalState, message, error = null) {
    const token = ++this.runId;
    this.state = "stopping";
    this.error = error;
    this.emit(message);
    try {
      const status = await this.control.stop();
      if (!this.isCurrent(token)) return;
      this.updateStatus(status);
      this.state = finalState;
      this.emit(message);
    } catch (stopError) {
      if (!this.isCurrent(token)) return;
      this.state = "unknown";
      this.error = stopError.message;
      this.emit("Stop could not be confirmed. Verify the Volcano physically.");
    }
  }

  async cancel() {
    if (["idle", "stopping", "complete", "aborted"].includes(this.state)) {
      return;
    }
    await this.finishStop("aborted", "Calibration cancelled. Heater and pump are off.");
  }

  async abort(reason, token = this.runId) {
    if (!this.isCurrent(token)) {
      return;
    }
    await this.finishStop("aborted", reason, reason);
  }

  async handleVisibility(hidden) {
    if (hidden && this.active) {
      await this.abort("App moved to the background; calibration aborted.", this.runId);
    }
  }

  reset() {
    this.runId += 1;
    this.clock.reset();
    this.state = "idle";
    this.referenceTemperatureC = null;
    this.currentTemperature = null;
    this.targetTemperature = null;
    this.status = null;
    this.error = null;
    this.emit("Disconnected");
  }
}
