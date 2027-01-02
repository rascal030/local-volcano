export const HAPTIC_PATTERNS = Object.freeze({
  tap: 8,
  confirm: [15, 30, 15],
  stop: [40, 20, 40, 20, 80],
  error: [80, 40, 80, 40, 80],
  complete: [25, 40, 25, 40, 25, 40, 60],
  connect: [15, 25, 15],
  disconnect: [25, 15, 25],
  stepComplete: [20, 30, 20],
  warning: [30, 20, 30]
});

export function isHapticSupported() {
  return typeof navigator !== "undefined" && typeof navigator.vibrate === "function";
}

export function createHaptics({ enabled = true, vibrate } = {}) {
  let hapticEnabled = enabled;
  const vibrateFn = vibrate ?? (isHapticSupported() ? navigator.vibrate.bind(navigator) : null);

  return {
    get enabled() {
      return hapticEnabled;
    },
    get supported() {
      return vibrateFn !== null;
    },
    setEnabled(value) {
      hapticEnabled = Boolean(value);
    },
    play(pattern) {
      if (!hapticEnabled || !vibrateFn) return false;
      const resolved = typeof pattern === "string" ? HAPTIC_PATTERNS[pattern] : pattern;
      if (resolved === undefined) return false;
      try {
        vibrateFn(resolved);
        return true;
      } catch {
        return false;
      }
    }
  };
}
