"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { AdminIcon, type AdminSymbol } from "./AdminIcon";
import { THEME_KEY, themeLabels, type AdminTheme } from "./theme";

const listeners = new Set<() => void>();
function subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
function readTheme(): AdminTheme {
  const value = document.documentElement.dataset.adminTheme;
  return value === "light" || value === "dark" ? value : "system";
}

export function applyTheme(theme: AdminTheme) {
  const root = document.documentElement;
  root.dataset.adminTheme = theme;
  root.dataset.adminThemeChosen = "1";
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* private mode: the choice lasts for this visit */ }
  listeners.forEach(listener => listener());
}

function useTheme() { return useSyncExternalStore(subscribe, readTheme, () => "system" as AdminTheme); }

const options: { value: AdminTheme; icon: AdminSymbol; short: string }[] = [
  { value: "light", icon: "sun", short: "ღია" },
  { value: "dark", icon: "moon", short: "მუქი" },
  { value: "system", icon: "device", short: "ავტო" },
];

/** Compact three-way switch for the navigation footer. */
export function ThemeSwitch() {
  const theme = useTheme();
  const name = useId();
  return <fieldset className="theme-switch">
    <legend>თემა</legend>
    <div>{options.map(option => <label key={option.value} title={themeLabels[option.value]}>
      <input type="radio" name={name} value={option.value} checked={theme === option.value}
        onChange={() => applyTheme(option.value)} aria-label={themeLabels[option.value]}/>
      <AdminIcon name={option.icon} size={16}/><span aria-hidden="true">{option.short}</span>
    </label>)}</div>
  </fieldset>;
}

function Miniature({ tone }: { tone: "light" | "dark" }) {
  return <span className="theme-mini" data-tone={tone} aria-hidden="true">
    <span className="theme-mini-nav"><i/><i/><i/><i/></span>
    <span className="theme-mini-main"><b/><i/><i/><i/></span>
  </span>;
}

/** Asks once per device which theme the person prefers. */
export function ThemeWelcome() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    // Automated browsers keep the default; a modal question would block scripted checks.
    if (navigator.webdriver) return;
    if (document.documentElement.dataset.adminThemeChosen === "0" && node && !node.open) node.showModal();
  }, []);
  function choose(theme: AdminTheme) { applyTheme(theme); dialog.current?.close(); }
  return <dialog ref={dialog} className="theme-welcome" aria-labelledby="theme-welcome-title"
    onCancel={() => applyTheme("system")}>
    <h2 id="theme-welcome-title">როგორ გირჩევნია პანელი?</h2>
    <p>აირჩიე, რომელში გიადვილდება მუშაობა. არჩევანი ამ მოწყობილობაზე დაიმახსოვრება და მენიუს ბოლოში ნებისმიერ დროს შეიცვლება.</p>
    <div className="theme-welcome-options">
      <button type="button" onClick={() => choose("light")}><Miniature tone="light"/><span><AdminIcon name="sun" size={18}/>ღია</span></button>
      <button type="button" onClick={() => choose("dark")}><Miniature tone="dark"/><span><AdminIcon name="moon" size={18}/>მუქი</span></button>
    </div>
    <button type="button" className="theme-welcome-auto" onClick={() => choose("system")}>
      <AdminIcon name="device" size={18}/>მოწყობილობის პარამეტრს მივყვე
    </button>
  </dialog>;
}
