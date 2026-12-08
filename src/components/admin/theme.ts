/** Admin colour theme. The choice belongs to the person and the device, so it lives in localStorage. */
export const THEME_KEY = "admin-theme";
export const THEMES = ["light", "dark", "system"] as const;
export type AdminTheme = (typeof THEMES)[number];

export const themeLabels: Record<AdminTheme, string> = {
  light: "ღია",
  dark: "მუქი",
  system: "მოწყობილობის მიხედვით",
};

/**
 * Runs before the first paint, so a dark-theme user never sees a white flash.
 * An unset value behaves like "system" until the person chooses.
 */
export const themeBootScript = `(function(){var d=document.documentElement,t;try{t=localStorage.getItem(${JSON.stringify(THEME_KEY)})}catch(e){}d.dataset.adminTheme=t==="light"||t==="dark"||t==="system"?t:"system";d.dataset.adminThemeChosen=t?"1":"0"})()`;
