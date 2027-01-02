import { delay } from "./timing.js?v=0.3.0";

export function assertNoFault(status) {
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
}

export async function waitForTemperature({
  control,
  targetC,
  now,
  delayFn = delay,
  toleranceC = 2,
  dwellMs = 1500,
  timeoutMs = 120000,
  pollIntervalMs = 500,
  shouldContinue = () => true,
  onSample = () => {}
}) {
  const startedAt = now();
  let stableSince = null;
  let latestStatus = null;

  while (shouldContinue()) {
    const status = await control.readStatus();
    latestStatus = status;
    onSample(status);
    if (!shouldContinue()) {
      break;
    }
    assertNoFault(status);
    const current = status.currentTemperature;
    const withinTolerance = current !== null && Math.abs(current - targetC) <= toleranceC;
    const timestamp = now();

    if (withinTolerance) {
      if (stableSince === null) {
        stableSince = timestamp;
      }
      if (timestamp - stableSince >= dwellMs) {
        return { completed: true, status };
      }
    } else {
      stableSince = null;
    }

    if (timestamp - startedAt >= timeoutMs) {
      throw new Error(`Temperature ${targetC} °C was not reached within the safe timeout.`);
    }
    await delayFn(pollIntervalMs);
  }

  return { completed: false, status: latestStatus };
}
