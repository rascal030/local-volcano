const TEMP_MIN = 40;
const TEMP_MAX = 230;

function temperatureColor(temperatureC) {
  const t = Math.max(0, Math.min(1, (temperatureC - TEMP_MIN) / (TEMP_MAX - TEMP_MIN)));
  const r = Math.round(56 + t * (251 - 56));
  const g = Math.round(189 - t * (189 - 113));
  const b = Math.round(248 - t * (248 - 133));
  return `rgb(${r}, ${g}, ${b})`;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function createFillProgress({ schedule, snapshot, profile }) {
  if (!schedule || !snapshot) {
    return {
      targetRatio: 0,
      displayPercent: 0,
      estimatedMl: null,
      isStale: false,
      isComplete: false,
      steps: schedule?.steps.map(step => ({
        index: step.index,
        temperatureC: step.temperatureC,
        durationMs: step.durationMs,
        state: "upcoming",
        color: temperatureColor(step.temperatureC)
      })) ?? []
    };
  }

  const elapsedMs = snapshot.elapsedMs ?? 0;
  const totalDurationMs = schedule.totalDurationMs;
  const rawRatio = totalDurationMs > 0 ? elapsedMs / totalDurationMs : 0;
  const targetRatio = clamp(rawRatio, 0, 1);
  const isStale = rawRatio > 1;
  const isComplete = snapshot.state === "complete" && !isStale;
  const displayPercent = Math.round(targetRatio * 100);

  let estimatedMl = null;
  if (profile?.nominalCapacityMl && profile?.targetFillPercent) {
    const targetVolumeMl = profile.nominalCapacityMl * (profile.targetFillPercent / 100);
    estimatedMl = Math.round(targetVolumeMl * targetRatio);
  }

  const currentStepIndex = snapshot.stepIndex ?? 0;
  const runnerState = snapshot.state ?? "idle";

  const steps = schedule.steps.map(step => {
    let stepState = "upcoming";
    if (isComplete || step.index < currentStepIndex) {
      stepState = "completed";
    } else if (step.index === currentStepIndex) {
      if (runnerState === "filling") stepState = "filling";
      else if (runnerState === "heating" || runnerState === "transition") stepState = "heating";
      else if (["stopping", "stopped", "aborted", "unknown"].includes(runnerState)) stepState = "paused";
      else if (runnerState === "complete") stepState = "completed";
      else stepState = "filling";
    }
    return {
      index: step.index,
      temperatureC: step.temperatureC,
      durationMs: step.durationMs,
      sharePercent: step.sharePercent,
      state: stepState,
      color: temperatureColor(step.temperatureC)
    };
  });

  return {
    targetRatio,
    displayPercent,
    estimatedMl,
    isStale,
    isComplete,
    currentStepIndex,
    runnerState,
    elapsedMs,
    totalDurationMs,
    steps
  };
}

export function renderBalloonSvg(progress, { size = 200 } = {}) {
  const fillPercent = progress.displayPercent;
  const fillHeight = size * 0.72 * (fillPercent / 100);
  const balloonTop = size * 0.08;
  const balloonBottom = size * 0.80;
  const balloonHeight = balloonBottom - balloonTop;
  const fillY = balloonBottom - (balloonHeight * fillPercent / 100);
  const cx = size / 2;
  const rx = size * 0.32;
  const ry = size * 0.36;

  const steps = progress.steps;
  const currentStep = steps[progress.currentStepIndex];
  const stepColor = currentStep?.color ?? "#5eead4";

  return `<svg class="balloon-svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Balloon fill: ${fillPercent}% of target">
    <defs>
      <clipPath id="balloon-clip">
        <ellipse cx="${cx}" cy="${balloonTop + balloonHeight / 2}" rx="${rx}" ry="${ry}"/>
      </clipPath>
      <linearGradient id="fill-gradient" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stop-color="${stepColor}" stop-opacity="0.9"/>
        <stop offset="100%" stop-color="${stepColor}" stop-opacity="0.5"/>
      </linearGradient>
    </defs>
    <ellipse cx="${cx}" cy="${balloonTop + balloonHeight / 2}" rx="${rx}" ry="${ry}"
      fill="none" stroke="rgba(148,163,184,0.3)" stroke-width="2"/>
    <g clip-path="url(#balloon-clip)">
      <rect x="0" y="${fillY}" width="${size}" height="${balloonBottom - fillY + 10}"
        fill="url(#fill-gradient)" class="balloon-fill-rect"/>
    </g>
    <ellipse cx="${cx}" cy="${balloonTop + balloonHeight / 2}" rx="${rx}" ry="${ry}"
      fill="none" stroke="${stepColor}" stroke-width="2" stroke-opacity="0.6"/>
    <rect x="${cx - 4}" y="${balloonBottom}" width="8" height="${size * 0.06}" rx="2" fill="rgba(148,163,184,0.4)"/>
    <text x="${cx}" y="${balloonTop + balloonHeight / 2 + 8}" text-anchor="middle"
      class="balloon-percent-text" fill="#e8eef7" font-size="${size * 0.14}" font-weight="800">${fillPercent}%</text>
    ${progress.estimatedMl !== null ? `<text x="${cx}" y="${balloonTop + balloonHeight / 2 + size * 0.12}" text-anchor="middle" class="balloon-volume-text" fill="#94a3b8" font-size="${size * 0.06}">~${(progress.estimatedMl / 1000).toFixed(1)} L</text>` : ""}
  </svg>`;
}

export function renderStepTimeline(steps, { showLabels = true } = {}) {
  if (!steps || steps.length === 0) return "";
  const segments = steps.map(step => {
    const stateClass = `timeline-segment-${step.state}`;
    const label = showLabels ? `<span class="timeline-segment-label">${step.temperatureC}°</span>` : "";
    return `<div class="timeline-segment ${stateClass}" style="flex-grow:${step.sharePercent ?? 1};--segment-color:${step.color}" title="Step ${step.index + 1}: ${step.temperatureC}°C · ${step.state}">
      ${label}
    </div>`;
  }).join("");
  return `<div class="step-timeline" role="img" aria-label="Program steps: ${steps.map(s => `Step ${s.index + 1} at ${s.temperatureC}°C, ${s.state}`).join("; ")}">${segments}</div>`;
}

export function renderPresetTimelineBar(preset) {
  if (!preset?.steps?.length) return "";
  const segments = preset.steps.map((step, index) => {
    const color = temperatureColor(step.temperatureC);
    return `<div class="preset-timeline-segment" style="flex-grow:${step.sharePercent};--segment-color:${color}" title="${step.temperatureC}°C · ${step.sharePercent}%"></div>`;
  }).join("");
  const temps = preset.steps.map(s => s.temperatureC).join("° → ") + "°";
  return `<div class="preset-timeline" role="img" aria-label="Temperature profile: ${temps} C">${segments}</div>
    <div class="preset-timeline-labels"><span>${preset.steps[0].temperatureC}°</span><span>${preset.steps[preset.steps.length - 1].temperatureC}°</span></div>`;
}
