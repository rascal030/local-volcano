export class ActiveFillClock {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.accumulatedMs = 0;
    this.startedAt = null;
  }

  get running() {
    return this.startedAt !== null;
  }

  start() {
    if (this.running) {
      throw new Error("Active-fill clock is already running.");
    }
    this.startedAt = this.now();
  }

  pause() {
    if (!this.running) {
      throw new Error("Active-fill clock is not running.");
    }
    this.accumulatedMs += this.now() - this.startedAt;
    this.startedAt = null;
    return this.accumulatedMs;
  }

  elapsed() {
    return this.accumulatedMs + (this.running ? this.now() - this.startedAt : 0);
  }

  reset() {
    this.accumulatedMs = 0;
    this.startedAt = null;
  }
}

export function delay(milliseconds, timers = globalThis) {
  return new Promise(resolve => timers.setTimeout(resolve, milliseconds));
}
