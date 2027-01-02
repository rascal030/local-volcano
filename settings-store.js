import { LOCAL_KEYS, readLocalValue, writeLocalValue } from "./store.js";
import { DEFAULT_SETTINGS, assertValidSettings, normalizeSettings } from "./settings.js";

export class SettingsRepository {
  constructor({
    readValue = readLocalValue,
    writeValue = writeLocalValue
  } = {}) {
    this.readValue = readValue;
    this.writeValue = writeValue;
    this.state = { ...DEFAULT_SETTINGS };
  }

  snapshot() {
    return { ...this.state };
  }

  async load() {
    const stored = await this.readValue(LOCAL_KEYS.settings, null);
    this.state = normalizeSettings(stored ?? {});
    return this.snapshot();
  }

  async setDeflationCompensation(deflationCompensationMs) {
    const updated = { ...this.state, deflationCompensationMs };
    assertValidSettings(updated);
    await this.writeValue(LOCAL_KEYS.settings, updated);
    this.state = updated;
    return this.snapshot();
  }

  async setLastPreset(lastPresetId) {
    const updated = { ...this.state, lastPresetId };
    assertValidSettings(updated);
    await this.writeValue(LOCAL_KEYS.settings, updated);
    this.state = updated;
    return this.snapshot();
  }
}
