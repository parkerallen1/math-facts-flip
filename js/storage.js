// localStorage persistence: one key, one versioned JSON object.
import { normalizeProgress, emptyProgress } from './logic.js';

export const STORAGE_KEY = 'mathFactsFlip';

export function loadProgress() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeProgress(JSON.parse(raw)) : emptyProgress();
  } catch {
    // Storage blocked or corrupted: run with fresh in-memory progress.
    return emptyProgress();
  }
}

export function saveProgress(progress) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    return true;
  } catch {
    return false;
  }
}
