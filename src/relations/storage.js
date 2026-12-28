import { STORAGE_KEYS } from "../shared/utils.js";

const DEFAULTS = { whitelist: [] };

export function loadRelationsConfig() {
  try {
    const parsed = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.relationsConfig),
    );
    if (!parsed || typeof parsed !== "object") {
      return { ...DEFAULTS, whitelist: [] };
    }
    return {
      ...DEFAULTS,
      ...parsed,
      whitelist: Array.isArray(parsed.whitelist) ? parsed.whitelist : [],
    };
  } catch {
    return { ...DEFAULTS, whitelist: [] };
  }
}

export function saveRelationsConfig(config) {
  localStorage.setItem(STORAGE_KEYS.relationsConfig, JSON.stringify(config));
}
