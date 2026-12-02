/**
 * Thin, failure-safe wrapper around localStorage.
 * Private browsing modes and blocked site data can make localStorage throw;
 * every call here degrades to "nothing stored" instead of breaking the app.
 */

const PREFIX = 'couponDrops.';

export function loadJSON(key, fallback) {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage unavailable — keep working in memory only */
  }
}

export function removeKey(key) {
  try {
    window.localStorage.removeItem(PREFIX + key);
  } catch {
    /* ignore */
  }
}
