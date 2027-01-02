import { calculatePresetSchedule } from "./presets.js?v=0.3.1";
import { assertNoFault, waitForTemperature } from "./temperature.js?v=0.3.1";
import { delay } from "./timing.js?v=0.3.1";

export class PresetRunner {
  constructor({
    control,
    now = () => performance.now(),
    delayFn = delay,
    onUpdate = () => {},
    toleranceC = 2,
    dwellMs = 1500,
    timeoutMs = 120000,
    pollIntervalMs = 500,
    maxLateMs = 2000
  }) {
    this.control = control;
    this.now = now;
    this.delayFn = delayFn;
    this.onUpdate = onUpdate;
    this.toleranceC = toleranceC;
    this.dwellMs = dwellMs;
    this.timeoutMs = timeoutMs;
    this.pollIntervalMs = pollIntervalMs;
    this.maxLateMs = maxLateMs;
    this.runId = 0;
    this.state = "idle";
    this.schedule = null;
    this.stepIndex = 0;
    this.elapsedMs = 0;
    this.currentTemperature = null;
    this.targetTemperature = null;
    this.status = null;
    this.message = "Ready";
    this.error = null;
    this.loopPromise = null;
  }

  get active() {
    return ["heating", "filling", "transition"].includes(this.state);
  }

  snapshot() {
    const totalDurationMs = this.schedule?.totalDurationMs ?? 0;
    return {
      state: this.state,
      active: this.active,
      stepIndex: this.stepIndex,
      stepCount: this.schedule?.steps.length ?? 0,
      elapsedMs: this.elapsedMs,
      totalDurationMs,
      remainingMs: Math.max(0, totalDurationMs - this.elapsedMs),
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
    assertNoFault(status);
    this.status = status;
    this.currentTemperature = status.currentTemperature;
    this.targetTemperature = status.targetTemperature;
    this.emit();
  }

  start(preset, fullFillMs, { deflationCompensationMs = 0 } = {}) {
    if (this.active || this.state === "stopping") {
      throw new Error("A sequence is already active.");
    }
    if (this.state === "unknown") {
      throw new Error("Device state is unknown. Reconnect before starting.");
    }
    this.schedule = calculatePresetSchedule(preset, fullFillMs, { deflationCompensationMs });
    this.stepIndex = 0;
    this.elapsedMs = 0;
    this.error = null;
    this.state = "heating";
    const token = ++this.runId;
    this.emit("Checking device status…");
    this.loopPromise = this.run(token).catch(error => this.abort(error.message, token));
    return this.loopPromise;
  }

  async run(token) {
    const steps = this.schedule.steps;
    await this.control.assertSafeToStart();
    if (!this.isCurrent(token)) return;
    await this.control.setTargetTemperature(steps[0].temperatureC);
    if (!this.isCurrent(token)) return;
    await this.control.setHeater(true);
    if (!this.isCurrent(token)) return;

    for (let index = 0; index < steps.length; index += 1) {
      this.stepIndex = index;
      const reached = await this.waitForSetpoint(token, steps[index].temperatureC);
      if (!reached || !this.isCurrent(token)) return;
      await this.fillStep(token, index);
      if (!this.isCurrent(token)) return;
      await this.control.setPump(false);
      if (!this.isCurrent(token)) return;

      if (index < steps.length - 1) {
        this.state = "transition";
        this.emit(`Heating to ${steps[index + 1].temperatureC} °C…`);
        await this.control.setTargetTemperature(steps[index + 1].temperatureC);
        if (!this.isCurrent(token)) return;
      }
    }

    const status = await this.control.stop();
    if (!this.isCurrent(token)) return;
    this.updateStatus(status);
    this.elapsedMs = this.schedule.totalDurationMs;
    this.state = "complete";
    this.emit("Preset complete. Heater and pump are off.");
  }

  async waitForSetpoint(token, temperatureC) {
    const result = await waitForTemperature({
      control: this.control,
      targetC: temperatureC,
      now: this.now,
      delayFn: this.delayFn,
      toleranceC: this.toleranceC,
      dwellMs: this.dwellMs,
      timeoutMs: this.timeoutMs,
      pollIntervalMs: this.pollIntervalMs,
      shouldContinue: () => this.isCurrent(token),
      onSample: status => this.updateStatus(status)
    });
    return result.completed;
  }

  async fillStep(token, index) {
    const step = this.schedule.steps[index];
    this.state = "filling";
    this.emit(`Filling step ${index + 1} of ${this.schedule.steps.length}…`);
    const status = await this.control.setPump(true);
    if (!this.isCurrent(token)) return;
    this.updateStatus(status);
    if (!status.prjstat1.pumpEnabled) {
      throw new Error("Pump did not enable.");
    }

    const startedAt = this.now();
    this.elapsedMs = step.startMs;
    this.emit();

    while (this.isCurrent(token)) {
      const elapsed = this.now() - startedAt;
      if (elapsed >= step.durationMs) {
        if (elapsed - step.durationMs > this.maxLateMs) {
          throw new Error("Step timer callback was too late; sequence aborted.");
        }
        this.elapsedMs = step.endMs;
        this.emit();
        return;
      }

      const currentStatus = await this.control.readStatus();
      if (!this.isCurrent(token)) return;
      this.updateStatus(currentStatus);
      if (!currentStatus.prjstat1.pumpEnabled) {
        throw new Error("Pump stopped unexpectedly.");
      }
      this.elapsedMs = step.startMs + Math.min(step.durationMs, this.now() - startedAt);
      this.emit();
      const remaining = step.durationMs - (this.now() - startedAt);
      if (remaining > 0) {
        await this.delayFn(Math.min(this.pollIntervalMs, remaining));
      }
    }
  }

  async finishStop(finalState, message, error = null) {
    const token = ++this.runId;
    this.state = "stopping";
    this.error = error;
    this.emit(message);
    try {
      const status = await this.control.stop();
      if (!this.isCurrent(token)) return;
      this.status = status;
      this.currentTemperature = status.currentTemperature;
      this.targetTemperature = status.targetTemperature;
      this.state = finalState;
      this.emit(message);
    } catch (stopError) {
      if (!this.isCurrent(token)) return;
      this.state = "unknown";
      this.error = stopError.message;
      this.emit("Stop could not be confirmed. Verify the Volcano physically.");
    }
  }

  async stop() {
    if (["idle", "stopping", "complete", "stopped", "aborted"].includes(this.state)) {
      return;
    }
    await this.finishStop("stopped", "Stopped. Heater and pump are off.");
  }

  async abort(reason, token = this.runId) {
    if (!this.isCurrent(token)) {
      return;
    }
    await this.finishStop("aborted", reason, reason);
  }

  async handleVisibility(hidden) {
    if (hidden && this.active) {
      await this.abort("App moved to the background; sequence aborted.", this.runId);
    }
  }

  reset() {
    this.runId += 1;
    this.state = "idle";
    this.schedule = null;
    this.stepIndex = 0;
    this.elapsedMs = 0;
    this.currentTemperature = null;
    this.targetTemperature = null;
    this.status = null;
    this.error = null;
    this.emit("Disconnected");
  }
}
