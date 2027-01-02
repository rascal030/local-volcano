import { normalizePresetCatalog } from "./presets.js?v=0.4.0";
import { LOCAL_KEYS, readLocalValue, writeLocalValue } from "./store.js?v=0.4.0";

export class PresetRepository {
  constructor({
    createId = () => crypto.randomUUID(),
    readValue = readLocalValue,
    writeValue = writeLocalValue
  } = {}) {
    this.createId = createId;
    this.readValue = readValue;
    this.writeValue = writeValue;
    this.state = null;
  }

  snapshot() {
    return this.state === null ? null : structuredClone(this.state);
  }

  async load() {
    const stored = await this.readValue(LOCAL_KEYS.localPresets, null);
    this.state = stored === null ? null : normalizePresetCatalog(stored);
    return this.snapshot();
  }

  async commit(candidate) {
    const normalized = normalizePresetCatalog(candidate);
    await this.writeValue(LOCAL_KEYS.localPresets, normalized);
    this.state = normalized;
    return this.snapshot();
  }

  async importCatalog(catalog) {
    return this.commit(structuredClone(catalog));
  }

  async createPreset({ name, steps }) {
    const current = this.state ?? { schemaVersion: 1, presets: [] };
    const preset = {
      id: this.createId(),
      name: typeof name === "string" ? name.trim() : name,
      steps: structuredClone(steps)
    };
    const saved = await this.commit({
      schemaVersion: 1,
      presets: [...current.presets, preset]
    });
    return structuredClone(saved.presets.find(candidate => candidate.id === preset.id));
  }

  async updatePreset(presetId, { name, steps }) {
    if (!this.state?.presets.some(preset => preset.id === presetId)) {
      throw new Error("Local preset does not exist.");
    }
    const saved = await this.commit({
      schemaVersion: 1,
      presets: this.state.presets.map(preset => preset.id === presetId ? {
        ...preset,
        name: typeof name === "string" ? name.trim() : name,
        steps: structuredClone(steps)
      } : preset)
    });
    return structuredClone(saved.presets.find(preset => preset.id === presetId));
  }

  async deletePreset(presetId) {
    if (!this.state?.presets.some(preset => preset.id === presetId)) {
      throw new Error("Local preset does not exist.");
    }
    return this.commit({
      schemaVersion: 1,
      presets: this.state.presets.filter(preset => preset.id !== presetId)
    });
  }
}
