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

export function renderBalloonSvg(progress, { size = 200, interactive = false, action = "", currentTemp = null, targetTemp = null } = {}) {
  const fillPercent = progress.displayPercent;
  const W = size;
  const H = size * 1.7;
  const cx = W / 2;

  // Balloon: tall cylinder with rounded top
  const balloonW = W * 0.5;
  const balloonX = cx - balloonW / 2;
  const balloonTop = H * 0.06;
  const balloonBottom = H * 0.70;
  const balloonH = balloonBottom - balloonTop;
  const cornerR = balloonW * 0.3;

  // Connector between balloon and base
  const connW = W * 0.08;
  const connTop = balloonBottom;
  const connBottom = H * 0.75;

  // Base: truncated cone with rounded bottom (wider at bottom)
  const baseTop = connBottom;
  const baseBottom = H * 0.97;
  const baseTopW = W * 0.3;
  const baseBottomW = W * 0.7;
  const baseRoundR = W * 0.08;

  // Fill geometry
  const fillY = balloonBottom - (balloonH * fillPercent / 100);

  const steps = progress.steps;
  const currentStep = steps[progress.currentStepIndex];
  const stepColor = currentStep?.color ?? "#5eead4";

  const balloonPath = `M ${balloonX} ${balloonBottom}
    L ${balloonX} ${balloonTop + cornerR}
    Q ${balloonX} ${balloonTop} ${balloonX + cornerR} ${balloonTop}
    L ${balloonX + balloonW - cornerR} ${balloonTop}
    Q ${balloonX + balloonW} ${balloonTop} ${balloonX + balloonW} ${balloonTop + cornerR}
    L ${balloonX + balloonW} ${balloonBottom}
    Z`;

  const basePath = `M ${cx - baseTopW / 2} ${baseTop}
    L ${cx + baseTopW / 2} ${baseTop}
    L ${cx + baseBottomW / 2} ${baseBottom - baseRoundR}
    Q ${cx + baseBottomW / 2} ${baseBottom} ${cx + baseBottomW / 2 - baseRoundR} ${baseBottom}
    L ${cx - baseBottomW / 2 + baseRoundR} ${baseBottom}
    Q ${cx - baseBottomW / 2} ${baseBottom} ${cx - baseBottomW / 2} ${baseBottom - baseRoundR}
    Z`;

  const clipId = "balloon-clip";
  const gradId = "fill-grad";

  const interactiveAttrs = interactive && action
    ? ` class="balloon-svg balloon-interactive" data-action="${action}" role="button" tabindex="0" style="cursor:pointer"`
    : ` class="balloon-svg"`;

  return `<svg${interactiveAttrs} viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Balloon fill: ${fillPercent}% of target${interactive && action ? '. Tap to ' + (action === 'request-start' ? 'start' : 'stop') : ''}">
    <defs>
      <clipPath id="${clipId}"><path d="${balloonPath}"/></clipPath>
      <linearGradient id="${gradId}" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stop-color="${stepColor}" stop-opacity="0.85"/>
        <stop offset="100%" stop-color="${stepColor}" stop-opacity="0.45"/>
      </linearGradient>
      <linearGradient id="base-grad" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#1e293b"/>
        <stop offset="50%" stop-color="#334155"/>
        <stop offset="100%" stop-color="#1e293b"/>
      </linearGradient>
    </defs>

    <!-- Base (cone) -->
    <path d="${basePath}" fill="url(#base-grad)" stroke="rgba(148,163,184,0.3)" stroke-width="1.5"/>
    <!-- Base display panel with temperature -->
    <rect x="${cx - W * 0.14}" y="${baseTop + (baseBottom - baseTop) * 0.25}" width="${W * 0.28}" height="${(baseBottom - baseTop) * 0.35}" rx="4" fill="#0f172a" stroke="rgba(148,163,184,0.2)" stroke-width="1"/>
    ${currentTemp !== null ? `<text x="${cx}" y="${baseTop + (baseBottom - baseTop) * 0.25 + (baseBottom - baseTop) * 0.18}" text-anchor="middle" class="base-temp-current" fill="${stepColor}" font-size="${W * 0.075}" font-weight="700" font-family="ui-monospace, monospace">${currentTemp.toFixed(0)}°</text>` : ""}
    ${targetTemp !== null ? `<text x="${cx}" y="${baseTop + (baseBottom - baseTop) * 0.25 + (baseBottom - baseTop) * 0.32}" text-anchor="middle" class="base-temp-target" fill="#64748b" font-size="${W * 0.045}" font-family="ui-monospace, monospace">→ ${targetTemp.toFixed(0)}°</text>` : ""}
    <!-- Heat indicator (glowing dot when heating) -->
    ${progress.runnerState === "heating" || progress.runnerState === "transition" ? `<circle cx="${cx + W * 0.18}" cy="${baseTop + (baseBottom - baseTop) * 0.15}" r="${W * 0.02}" fill="#fb7185" class="heat-indicator"/>` : ""}

    <!-- Connector -->
    <rect x="${cx - connW / 2}" y="${connTop}" width="${connW}" height="${connBottom - connTop}" rx="2" fill="#475569" stroke="rgba(148,163,184,0.3)" stroke-width="1"/>

    <!-- Balloon outline -->
    <path d="${balloonPath}" fill="rgba(148,163,184,0.04)" stroke="rgba(148,163,184,0.3)" stroke-width="2"/>

    <!-- Balloon fill -->
    <g clip-path="url(#${clipId})">
      <rect x="${balloonX}" y="${fillY}" width="${balloonW}" height="${balloonBottom - fillY + 5}"
        fill="url(#${gradId})" class="balloon-fill-rect"/>
    </g>

    <!-- Balloon outline (accent) -->
    <path d="${balloonPath}" fill="none" stroke="${stepColor}" stroke-width="2" stroke-opacity="0.5"/>

    <!-- Percentage text -->
    <text x="${cx}" y="${balloonTop + balloonH * 0.45}" text-anchor="middle"
      class="balloon-percent-text" fill="#e8eef7" font-size="${W * 0.16}" font-weight="800">${fillPercent}%</text>
    ${progress.estimatedMl !== null ? `<text x="${cx}" y="${balloonTop + balloonH * 0.45 + W * 0.1}" text-anchor="middle" class="balloon-volume-text" fill="#94a3b8" font-size="${W * 0.07}">~${(progress.estimatedMl / 1000).toFixed(1)} L</text>` : ""}
    ${interactive && action ? `<text x="${cx}" y="${H * 0.99}" text-anchor="middle" fill="${stepColor}" font-size="${W * 0.06}" font-weight="600" opacity="0.7">${action === "request-start" ? "▶ Tap to begin experiment" : "■ Tap to halt"}</text>` : ""}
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
