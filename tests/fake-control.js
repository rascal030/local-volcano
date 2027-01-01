import { validateSafeStart } from "../control.js";

export class FakeControl {
  constructor({ autoReach = true } = {}) {
    this.autoReach = autoReach;
    this.current = 20;
    this.target = 20;
    this.heater = false;
    this.pump = false;
    this.fault = false;
    this.serviceMode = false;
    this.failStop = false;
    this.calls = [];
    this.onRead = null;
  }

  snapshot() {
    return {
      prjstat1: {
        raw: 0,
        heaterRequested: this.heater,
        heaterFault: false,
        commonFault: false,
        regulationRunning: this.heater,
        setpointReached: this.current >= this.target,
        pumpRequested: this.pump,
        pumpEnabled: this.pump,
        pumpFault: false
      },
      prjstat2: {
        raw: 0,
        fault: this.fault,
        fahrenheit: false,
        serviceMode: this.serviceMode
      },
      currentTemperature: this.current,
      targetTemperature: this.target
    };
  }

  async assertSafeToStart() {
    this.calls.push("assertSafe");
    validateSafeStart(this.snapshot());
    return this.snapshot();
  }

  async setTargetTemperature(value) {
    this.calls.push(`target:${value}`);
    this.target = value;
    if (this.autoReach) {
      this.current = value;
    }
    return this.snapshot();
  }

  async setHeater(enabled) {
    this.calls.push(`heater:${enabled}`);
    this.heater = enabled;
    return this.snapshot();
  }

  async setPump(enabled) {
    this.calls.push(`pump:${enabled}`);
    this.pump = enabled;
    return this.snapshot();
  }

  async readStatus() {
    this.calls.push("read");
    if (this.onRead) {
      this.onRead();
    }
    return this.snapshot();
  }

  async stop() {
    this.calls.push("stop");
    if (this.failStop) {
      throw new Error("Stop failed");
    }
    this.heater = false;
    this.pump = false;
    return this.snapshot();
  }
}

export function fakeTime() {
  let value = 0;
  return {
    now: () => value,
    advance: milliseconds => { value += milliseconds; },
    delayFn: async milliseconds => { value += milliseconds; }
  };
}

export function manualDelay() {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  return {
    delayFn: () => pending,
    release: () => release()
  };
}

export async function waitForState(session, state) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (session.state === state) {
      return;
    }
    await new Promise(resolve => setImmediate(resolve));
  }
  throw new Error(`Timed out waiting for state ${state}; current state is ${session.state}.`);
}
