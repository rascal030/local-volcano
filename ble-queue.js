export class BleOperationError extends Error {
  constructor(stage, code, message, { cause = null, generation = null } = {}) {
    super(`${stage}: ${message}`, cause ? { cause } : undefined);
    this.name = "BleOperationError";
    this.stage = stage;
    this.code = code;
    this.generation = generation;
    this.browserName = cause?.name ?? null;
    this.browserMessage = cause?.message ?? null;
    this.browserCode = cause?.code ?? null;
  }
}

export class BleOperationQueue {
  constructor({
    generation = 1,
    diagnostics = null,
    now = () => performance.now(),
    timers = globalThis,
    defaultTimeoutMs = 5000,
    onStateChange = null,
    onTransportActivity = null
  } = {}) {
    if (!Number.isFinite(defaultTimeoutMs) || defaultTimeoutMs <= 0) {
      throw new Error("BLE timeout must be greater than zero.");
    }
    this.generation = generation;
    this.diagnostics = diagnostics;
    this.now = now;
    this.timers = timers;
    this.defaultTimeoutMs = defaultTimeoutMs;
    this.onStateChange = onStateChange;
    this.onTransportActivity = onTransportActivity;
    this.state = "active";
    this.tail = Promise.resolve();
    this.entries = new Set();
    this.nextEntryId = 1;
  }

  get tainted() {
    return this.state !== "active";
  }

  run(stage, operation, { timeoutMs = this.defaultTimeoutMs, kind = "routine", allowWhenUncertain = false } = {}) {
    if (this.state === "invalidated") {
      return this.rejectUnavailable(stage, "connection_invalidated", "Connection generation is no longer active.", kind);
    }
    if (this.state === "uncertain" && !allowWhenUncertain) {
      return this.rejectUnavailable(stage, "connection_uncertain", "Connection is uncertain after an earlier BLE failure.", kind);
    }
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      return Promise.reject(new BleOperationError(stage, "invalid_timeout", "BLE timeout must be greater than zero.", { generation: this.generation }));
    }

    const entry = {
      id: this.nextEntryId++,
      stage,
      operation,
      kind,
      allowWhenUncertain,
      timeoutMs,
      enqueuedAt: this.now(),
      startedAt: null,
      state: "queued",
      settled: false,
      timer: null,
      resolve: null,
      reject: null,
      promise: null
    };
    entry.promise = new Promise((resolve, reject) => {
      entry.resolve = resolve;
      entry.reject = reject;
    });
    this.entries.add(entry);
    entry.timer = this.timers.setTimeout(() => this.handleTimeout(entry), timeoutMs);
    this.record(entry, "queued");
    const runPromise = this.tail.then(() => this.runEntry(entry));
    this.tail = runPromise.catch(() => {});
    return entry.promise;
  }

  async runEntry(entry) {
    try {
      if (entry.settled || entry.state !== "queued") return;
      if (this.state === "invalidated" || (this.state === "uncertain" && !entry.allowWhenUncertain)) {
        const code = this.state === "invalidated" ? "connection_invalidated" : "connection_uncertain";
        entry.state = "cancelled";
        this.settleReject(entry, new BleOperationError(entry.stage, code, "Connection cannot accept this operation.", { generation: this.generation }));
        this.record(entry, "cancelled");
        return;
      }

      entry.state = "running";
      entry.startedAt = this.now();
      try {
        const result = await entry.operation();
        if (entry.settled) {
          this.record(entry, entry.state === "invalidated" ? "late_invalidated" : "late_success");
          return;
        }
        entry.state = "succeeded";
        this.record(entry, "success");
        this.settleResolve(entry, result);
        this.callHook(this.onTransportActivity, { generation: this.generation, stage: entry.stage });
      } catch (error) {
        if (entry.settled) {
          this.record(entry, "late_error", error);
          return;
        }
        const wrapped = this.wrapError(entry, error);
        this.taint(wrapped);
        this.settleReject(entry, wrapped);
        this.record(entry, "error", wrapped);
      }
    } catch (error) {
      if (!entry.settled) {
        this.settleReject(entry, this.wrapError(entry, error));
      }
    } finally {
      if (entry.timer !== null) {
        this.timers.clearTimeout(entry.timer);
        entry.timer = null;
      }
      this.entries.delete(entry);
    }
  }

  handleTimeout(entry) {
    if (entry.settled) return;
    const error = new BleOperationError(entry.stage, "timeout", "BLE command timed out.", { generation: this.generation });
    if (entry.state === "queued") {
      entry.state = "cancelled";
      this.settleReject(entry, error);
      this.record(entry, "timeout_queued", error);
      return;
    }
    entry.state = "timed-out";
    this.taint(error);
    this.settleReject(entry, error);
    this.record(entry, "timeout_running", error);
  }

  taint(error) {
    if (this.state === "invalidated") return;
    const changed = this.state === "active";
    this.state = "uncertain";
    for (const entry of this.entries) {
      if (entry.state === "queued" && !entry.allowWhenUncertain) {
        entry.state = "cancelled";
        const cancellation = new BleOperationError(entry.stage, "connection_uncertain", "Cancelled after an earlier BLE failure.", { generation: this.generation });
        this.settleReject(entry, cancellation);
        this.record(entry, "cancelled_uncertain", cancellation);
      }
    }
    if (changed) {
      this.callHook(this.onStateChange, { type: "uncertain", generation: this.generation, error });
    }
  }

  invalidate(reason = "disconnect") {
    if (this.state === "invalidated") return;
    this.state = "invalidated";
    for (const entry of this.entries) {
      if (entry.settled) continue;
      const error = new BleOperationError(entry.stage, "connection_invalidated", "Connection generation was invalidated.", { generation: this.generation });
      entry.state = entry.state === "running" ? "invalidated" : "cancelled";
      this.settleReject(entry, error);
      this.record(entry, "invalidated", error);
    }
    this.callHook(this.onStateChange, { type: "invalidated", generation: this.generation, reason });
  }

  settleResolve(entry, value) {
    if (entry.settled) return;
    entry.settled = true;
    if (entry.timer !== null) {
      this.timers.clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.resolve(value);
  }

  settleReject(entry, error) {
    if (entry.settled) return;
    entry.settled = true;
    if (entry.timer !== null) {
      this.timers.clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.reject(error);
  }

  rejectUnavailable(stage, code, message, kind) {
    const error = new BleOperationError(stage, code, message, { generation: this.generation });
    this.recordEvent({
      generation: this.generation,
      stage,
      operation: kind,
      outcome: code,
      errorName: error.name,
      errorMessage: error.message,
      errorCode: code
    });
    return Promise.reject(error);
  }

  wrapError(entry, error) {
    if (error instanceof BleOperationError) return error;
    return new BleOperationError(entry.stage, "operation_failed", error?.message ?? String(error), {
      cause: error,
      generation: this.generation
    });
  }

  record(entry, outcome, error = null) {
    const endedAt = this.now();
    this.recordEvent({
      generation: this.generation,
      stage: entry.stage,
      operation: entry.kind,
      outcome,
      queueWaitMs: entry.startedAt === null ? endedAt - entry.enqueuedAt : entry.startedAt - entry.enqueuedAt,
      executionMs: entry.startedAt === null ? null : endedAt - entry.startedAt,
      errorName: error?.browserName ?? error?.name ?? null,
      errorMessage: error?.browserMessage ?? error?.message ?? null,
      errorCode: error?.browserCode ?? error?.code ?? null
    });
  }

  recordEvent(event) {
    try {
      this.diagnostics?.record?.(event);
    } catch {}
  }

  callHook(hook, value) {
    try {
      hook?.(value);
    } catch {}
  }
}
