export const DEFAULT_STATUS_STALE_MS = 10000;

export function createConnectionHealth() {
  return {
    status: "disconnected",
    attemptId: null,
    tainted: false,
    lastTransportAt: null,
    lastFreshStatusAt: null,
    error: null
  };
}

function matches(state, event) {
  return state.attemptId !== null && state.attemptId === event.attemptId;
}

export function reduceConnectionHealth(state, event, { staleAfterMs = DEFAULT_STATUS_STALE_MS } = {}) {
  if (event.type === "reset") return createConnectionHealth();
  if (event.type === "connect-start") {
    return {
      status: "connecting",
      attemptId: event.attemptId,
      tainted: false,
      lastTransportAt: null,
      lastFreshStatusAt: null,
      error: null
    };
  }
  if (!matches(state, event)) return state;

  if (event.type === "connect-success" && state.status === "connecting") {
    return {
      ...state,
      status: "healthy",
      tainted: false,
      lastTransportAt: event.timestamp,
      lastFreshStatusAt: event.timestamp,
      error: null
    };
  }
  if (event.type === "transport-activity" && ["connecting", "healthy", "uncertain"].includes(state.status)) {
    return { ...state, lastTransportAt: event.timestamp };
  }
  if (event.type === "fresh-status" && ["healthy", "uncertain"].includes(state.status)) {
    const recovered = state.status === "uncertain" && !state.tainted;
    return {
      ...state,
      status: recovered ? "healthy" : state.status,
      lastTransportAt: event.timestamp,
      lastFreshStatusAt: event.timestamp,
      error: recovered ? null : state.error
    };
  }
  if (event.type === "command-failure" && state.status !== "disconnected") {
    return {
      ...state,
      status: "uncertain",
      tainted: true,
      error: event.error ?? "BLE operation failed; device state is uncertain."
    };
  }
  if (event.type === "stale-check" && state.status === "healthy" && Number.isFinite(state.lastTransportAt) && event.timestamp - state.lastTransportAt > staleAfterMs) {
    return {
      ...state,
      status: "uncertain",
      tainted: false,
      error: "Status is stale. Refresh the status or reconnect before starting."
    };
  }
  if (event.type === "disconnect" && state.status !== "disconnected") {
    return {
      ...state,
      status: "disconnected",
      tainted: true,
      error: event.error ?? "Bluetooth disconnected; current device state is unknown."
    };
  }
  if (event.type === "connect-failure" && state.status === "connecting") {
    return { ...state, status: "disconnected", error: event.error ?? "Connection failed." };
  }
  return state;
}

export function isHealthyForStart(state) {
  return state.status === "healthy" && !state.tainted && Number.isFinite(state.lastFreshStatusAt);
}

export function canPollIdleStatus({
  attemptId,
  idlePollAttemptId,
  connected,
  connecting,
  hasControl,
  hidden,
  health,
  tainted,
  sequenceActive,
  manualCommandRunning
}) {
  return attemptId !== null && idlePollAttemptId !== attemptId && connected && !connecting && hasControl && !hidden && health === "healthy" && !tainted && !sequenceActive && !manualCommandRunning;
}
