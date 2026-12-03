import { createSignal } from "solid-js";

export type ThemeChoice = "system" | "light" | "dark";

const systemDark = matchMedia("(prefers-color-scheme: dark)");
const [themeChoice, setChoice] = createSignal<ThemeChoice>(localStorage.theme ?? "system");
const [systemPrefersDark, setSystemPrefersDark] = createSignal(systemDark.matches);

/** Whether the selected theme resolves to dark mode. */
export function isDarkTheme() {
  const choice = themeChoice();
  return choice === "dark" || (choice === "system" && systemPrefersDark());
}

function apply() {
  const root = document.documentElement;
  // The theme changes at once everywhere: without this, controls with colour transitions fade into it while the rest snaps.
  root.classList.add("theme-switching");
  root.classList.toggle("dark", isDarkTheme());
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.remove("theme-switching")));
}

systemDark.addEventListener("change", (event) => {
  setSystemPrefersDark(event.matches);
  apply();
});

export { themeChoice };

export function setThemeChoice(c: ThemeChoice) {
  setChoice(c);
  if (c === "system") localStorage.removeItem("theme");
  else localStorage.theme = c;
  apply();
}
