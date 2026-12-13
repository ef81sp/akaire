import { defineStore } from "pinia";
import { reactive, watch } from "vue";

const KEY = "akaire:settings";

export interface Settings {
  /** GitHub の fine-grained PAT。空なら公開リポジトリの閲覧だけできる */
  token: string;
  /** レビューする PR のあるリポジトリ（owner/repo） */
  repo: string;
  /** 原文のリポジトリ。翻訳元リビジョンの記載がないファイルで使う */
  upstream: string;
  /** 用語集 TSV を GitHub から読む場合の場所。空なら端末に取り込んだものだけを使う */
  glossaryRepo: string;
  glossaryRef: string;
  glossaryPath: string;
  /** 対訳の見せ方。page は 1 行ずつ、list は全行の一覧 */
  view: "page" | "list";
  /** 配色。auto は OS の設定に従う */
  theme: "auto" | "light" | "dark";
  /** 1 行ずつの画面で、前後の行を本文の枠の上下に表示するか */
  context: boolean;
  /** 辞書の欄を開いているか */
  dict: boolean;
}

const DEFAULTS: Settings = {
  token: "",
  repo: "waic/aria-practices",
  upstream: "w3c/aria-practices",
  glossaryRepo: "",
  glossaryRef: "HEAD",
  glossaryPath: "用語集.tsv",
  view: "page",
  theme: "auto",
  context: true,
  // 狭い画面では辞書がシートになって本文を覆うので、閉じた状態で始める
  dict: typeof window === "undefined" || window.innerWidth >= 768,
};

const CHOICES: Record<string, string[] | undefined> = {
  view: ["page", "list"],
  theme: ["auto", "light", "dark"],
};
const REPO = /^[\w.-]+\/[\w.-]+$/;

function load(): Settings {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof saved !== "object" || saved === null) {
      return { ...DEFAULTS };
    }
    // 知っている項目だけを、型と値が合うときに取る。合わなければ既定値のままにする
    const from = saved as Record<string, unknown>;
    const settings: Record<string, unknown> = { ...DEFAULTS };
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      const value = from[key];
      const allowed = CHOICES[key];
      if (
        typeof value === typeof fallback &&
        (!allowed || allowed.includes(value as string))
      ) {
        settings[key] = value;
      }
    }
    if (!REPO.test(String(settings.repo))) {
      settings.repo = DEFAULTS.repo;
    }
    if (!REPO.test(String(settings.upstream))) {
      settings.upstream = DEFAULTS.upstream;
    }
    return settings as unknown as Settings;
  } catch {
    return { ...DEFAULTS };
  }
}

export const useSettings = defineStore("settings", () => {
  const settings = reactive(load());
  watch(
    settings,
    (value) => {
      try {
        localStorage.setItem(KEY, JSON.stringify(value));
      } catch {
        // 保存できなくても、この回の表示は続ける
      }
    },
    { deep: true },
  );
  return { settings };
});
