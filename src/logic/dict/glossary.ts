import { parseTsv } from "./tsv";

export interface GlossaryEntry {
  en: string;
  ja: string;
  /** 使わない訳語 */
  ng: string[];
  note: string;
}

export interface GlossaryMatch {
  entry: GlossaryEntry;
  index: number;
  length: number;
}

const COLUMNS = {
  en: "英語",
  ja: "対応する日本語",
  ng: "日本語のNG例",
  note: "備考",
} as const;

/** WAIC の用語集 TSV（見出し行つき）を読む */
export function parseGlossary(tsv: string): GlossaryEntry[] {
  const [header, ...rows] = parseTsv(tsv);
  if (!header) {
    return [];
  }
  const col = (name: string, fallback: number): number => {
    const found = header.findIndex((h) => h.startsWith(name));
    return found === -1 ? fallback : found;
  };
  const en = col(COLUMNS.en, 1);
  const ja = col(COLUMNS.ja, 2);
  const ng = col(COLUMNS.ng, 3);
  const note = col(COLUMNS.note, 4);

  return (
    rows
      .map((row) => ({
        en: (row[en] ?? "").trim(),
        ja: (row[ja] ?? "").trim(),
        ng: (row[ng] ?? "")
          .split("\n")
          .map((s) => s.trim())
          // 「-」は「なし」の印
          .filter((s) => s !== "" && s !== "-"),
        note: (row[note] ?? "").trim(),
      }))
      // 訳語が決まっていない行も、現訳か備考があれば残す（ja は空になる）
      .filter(
        (entry) =>
          entry.en !== "" &&
          (entry.ja !== "" || entry.ng.length > 0 || entry.note !== ""),
      )
  );
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export interface Glossary {
  entries: GlossaryEntry[];
  /** 文の中に現れる用語を、長い用語を優先して重なりなく返す */
  findIn(text: string): GlossaryMatch[];
  /** 見出し語が一致する用語（大文字小文字と複数形の s を無視） */
  lookup(term: string): GlossaryEntry[];
}

const WILDCARD = "***";
const MAX_TERM = 200;
const WORD = "[A-Za-z][A-Za-z-]*";

/**
 * 英語の欄から、文中で探す語句を取り出す。
 * - 改行で区切った別の書き方（spacebar / space bar など）は、それぞれ探す
 * - 「-」は原文に対応する語がない行（日本語の書き方の決まり）なので、探さない
 * - 全体を囲む括弧は外す: (and encouraged)
 * - 小文字で始まる語句の末尾の補足は外す: conform (to specifications)、need to (do)。
 *   達成基準の名前（Captions (Prerecorded) など）の括弧は名前の一部なので残す
 */
export function termsOf(en: string): string[] {
  return (
    en
      .split("\n")
      .map((term) => term.trim())
      // 長すぎる欄は用語ではない。*** が続くと探す時間が跳ね上がるので、1 つにまとめる
      .filter((term) => term !== "" && term !== "-" && term.length <= MAX_TERM)
      .map((term) => term.replace(/(?:\*{3}\s*){2,}/g, `${WILDCARD} `).trim())
      .map((term) =>
        term
          .replace(/^\((.*)\)$/, "$1")
          .replace(/^([a-z].*?)\s*\([a-z][^)]*\)$/, "$1")
          .trim(),
      )
  );
}

/** 語句を探す正規表現の本体。*** は任意の 1 語、空白は連続する空白、末尾の複数形の s を許す */
function termPattern(term: string): string {
  const body = term
    .split(WILDCARD)
    .map((part) => escapeRegExp(part).replace(/\s+/g, "\\s+"))
    .join(WORD);
  return `(?<![A-Za-z])${body}(?:e?s)?(?![A-Za-z])`;
}

/** 訳語がまだ決まっていない（空か「協議中」） */
export function isOpen(entry: GlossaryEntry): boolean {
  return entry.ja === "" || entry.ja === "協議中";
}

export function createGlossary(entries: GlossaryEntry[]): Glossary {
  const compiled = entries
    .flatMap((entry) =>
      termsOf(entry.en).map((term) => ({
        entry,
        term,
        pattern: new RegExp(termPattern(term), "gi"),
        whole: new RegExp(`^${termPattern(term)}$`, "i"),
      })),
    )
    .sort((a, b) => b.term.length - a.term.length);

  return {
    entries,
    findIn(text) {
      const taken: GlossaryMatch[] = [];
      for (const { entry, pattern } of compiled) {
        for (const match of text.matchAll(pattern)) {
          const start = match.index;
          const end = start + match[0].length;
          // 同じ範囲に別の行の用語が当たるのは許す（同じ英語に 2 つの行がある場合）
          const overlaps = taken.some(
            (t) =>
              start < t.index + t.length &&
              t.index < end &&
              !(t.index === start && t.length === match[0].length),
          );
          const repeated = taken.some(
            (t) => t.entry === entry && t.index === start,
          );
          if (!overlaps && !repeated) {
            taken.push({ entry, index: start, length: match[0].length });
          }
        }
      }
      return taken.sort((a, b) => a.index - b.index);
    },
    lookup(term) {
      const key = term.trim().replace(/\s+/g, " ");
      const found = new Set<GlossaryEntry>();
      for (const { entry, whole } of compiled) {
        if (whole.test(key)) {
          found.add(entry);
        }
      }
      return [...found];
    },
  };
}
