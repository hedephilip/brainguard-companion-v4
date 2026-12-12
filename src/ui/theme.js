/* BrainGuard Companion — theme application.
 *
 * Kept out of app.js so the settings screen can apply a theme without importing
 * the router (which imports the settings screen). One definition, no cycle.
 *
 * Light is the default because the shipped design is a light clinical UI; a
 * dark-mode phone must not silently invert it. Dark stays available as an
 * explicit choice rather than following the operating system.
 */

export const THEMES = ["light", "dark"];

export const DEFAULT_THEME = "light";

export function normalizeTheme(theme) {
  /* Older documents stored "system", which no longer follows the OS. */
  return theme === "dark" ? "dark" : DEFAULT_THEME;
}

export function nextTheme(theme) {
  const current = normalizeTheme(theme);
  return THEMES[(THEMES.indexOf(current) + 1) % THEMES.length];
}

export function applyTheme(theme) {
  const next = normalizeTheme(theme);
  document.documentElement.setAttribute("data-theme", next);

  /* The drawer button is the shortcut; the settings screen is the full control. */
  const button = document.getElementById("themeBtn");
  if (button) {
    button.setAttribute("aria-label", `Theme: ${next}. Switch to ${nextTheme(next)}`);
    const use = button.querySelector("use");
    if (use) use.setAttribute("href", next === "dark" ? "#i-sun" : "#i-moon");
  }
}
