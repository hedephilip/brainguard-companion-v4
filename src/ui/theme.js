/* BrainGuard Companion — theme application.
 *
 * Kept out of app.js so the settings screen can apply a theme without importing
 * the router (which imports the settings screen). One definition, no cycle.
 */

export const THEMES = ["system", "light", "dark"];

export function nextTheme(theme) {
  return THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
}

export function applyTheme(theme) {
  const root = document.documentElement;
  if (theme === "light" || theme === "dark") root.setAttribute("data-theme", theme);
  else root.removeAttribute("data-theme");

  /* The drawer button is the shortcut; the settings screen is the full control. */
  const button = document.getElementById("themeBtn");
  if (button) {
    button.setAttribute("aria-label", `Theme: ${theme}. Switch to ${nextTheme(theme)}`);
    const use = button.querySelector("use");
    if (use) use.setAttribute("href", theme === "dark" ? "#i-sun" : "#i-moon");
  }
}
