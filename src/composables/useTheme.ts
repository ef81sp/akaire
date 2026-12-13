import { onBeforeUnmount, watchEffect } from "vue";

import { useSettings } from "@/stores/settings";

const THEME_COLOR = { light: "#f6f7f9", dark: "#14181d" } as const;

/**
 * テーマを決めて、ルートの要素に data-theme を置く。
 * 既定は OS の設定に従い、アプリの設定で上書きできる。
 */
export function useTheme(): void {
  const { settings } = useSettings();
  const dark = window.matchMedia("(prefers-color-scheme: dark)");

  function apply(): void {
    const system = dark.matches ? "dark" : "light";
    const theme = settings.theme === "auto" ? system : settings.theme;
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", THEME_COLOR[theme]);
  }

  watchEffect(apply);
  dark.addEventListener("change", apply);
  onBeforeUnmount(() => dark.removeEventListener("change", apply));
}
