const key = 'klassendeck.appearance';
export const themes = Object.freeze({ system: 'System', light: 'Hell', dark: 'Dunkel' });
export function readTheme() {
  try {
    const value = localStorage.getItem(key);
    if (Object.hasOwn(themes, value)) return value;
  } catch { /* Browser storage may be unavailable. */ }
  return 'system';
}
export function applyTheme(value, persist = false) {
  if (!Object.hasOwn(themes, value)) value = 'system';
  document.documentElement.dataset.appearance = value;
  if (persist) { try { localStorage.setItem(key, value); } catch {} }
  return value;
}
applyTheme(readTheme());
window.addEventListener('storage', event => { if (event.key === key || event.key === null) applyTheme(readTheme()); });
