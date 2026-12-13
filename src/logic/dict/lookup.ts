import type { DictEntry, Dictionary } from "./ejdict";
import type { Glossary, GlossaryEntry } from "./glossary";

import { lemmaCandidates } from "./lemma";

export type LookupResult =
  | { kind: "glossary"; key: string; entry: GlossaryEntry }
  | { kind: "dict"; key: string; entry: DictEntry };

export interface Lookup {
  /** 文の offset 文字目にある単語と、それを含む熟語を引く（長い熟語が先） */
  at(text: string, offset: number): LookupResult[];
  /** 選択した語句や入力した語を引く */
  search(query: string): LookupResult[];
}

interface Token {
  word: string;
  start: number;
  end: number;
}

const WORD = /[A-Za-z][A-Za-z'’-]*/g;
const MAX_PHRASE = 5;

function tokenize(text: string): Token[] {
  return [...text.matchAll(WORD)].map((m) => ({
    word: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** 熟語の候補。そのまま、先頭の語を原形に、末尾の語を原形に、の順 */
export function variants(words: string[]): string[] {
  const lower = words.map((w) => w.toLowerCase());
  const out = [lower.join(" ")];
  if (lower.length === 1) {
    return lemmaCandidates(lower[0]);
  }
  for (const first of lemmaCandidates(lower[0])) {
    out.push([first, ...lower.slice(1)].join(" "));
  }
  for (const last of lemmaCandidates(lower[lower.length - 1])) {
    out.push([...lower.slice(0, -1), last].join(" "));
  }
  return [...new Set(out)];
}

const adjacent = (text: string, tokens: Token[]): boolean =>
  tokens.every(
    (t, i) => i === 0 || /^\s+$/.test(text.slice(tokens[i - 1].end, t.start)),
  );

/** offset 文字目の単語を含む熟語（長い順）と、その単語。語の並びで返す */
function phrasesAt(text: string, offset: number): string[][] {
  const tokens = tokenize(text);
  const i = tokens.findIndex((t) => t.start <= offset && offset <= t.end);
  if (i === -1) {
    return [];
  }
  const phrases: string[][] = [];
  for (let len = MAX_PHRASE; len >= 2; len--) {
    for (let start = Math.max(0, i - len + 1); start <= i; start++) {
      const window = tokens.slice(start, start + len);
      if (window.length === len && adjacent(text, window)) {
        phrases.push(window.map((t) => t.word));
      }
    }
  }
  phrases.push([tokens[i].word]);
  return phrases;
}

/** 入力した語句の全体（5 語まで）と、各単語 */
function phrasesIn(query: string): string[][] {
  const words = tokenize(query).map((t) => t.word);
  const phrases: string[][] = [];
  if (words.length >= 2 && words.length <= MAX_PHRASE) {
    phrases.push(words);
  }
  return [...phrases, ...words.slice(0, 8).map((w) => [w])];
}

const keysOf = (phrases: string[][]): string[] => [
  ...new Set(phrases.flatMap(variants)),
];

/** 非同期の辞書（英辞郎）を引くための鍵。優先する順 */
export const candidateKeysAt = (text: string, offset: number): string[] =>
  keysOf(phrasesAt(text, offset));

export const candidateKeysFor = (query: string): string[] =>
  keysOf(phrasesIn(query));

export function createLookup(
  glossary: Glossary | null,
  dict: Dictionary | null,
): Lookup {
  const find = (words: string[], into: LookupResult[]): void => {
    const seen = new Set(into.map((r) => r.entry));
    for (const key of variants(words)) {
      for (const entry of glossary?.lookup(key) ?? []) {
        if (!seen.has(entry)) {
          seen.add(entry);
          into.push({ kind: "glossary", key, entry });
        }
      }
      for (const entry of dict?.get(key) ?? []) {
        if (!seen.has(entry)) {
          seen.add(entry);
          into.push({ kind: "dict", key, entry });
        }
      }
    }
  };

  return {
    at(text, offset) {
      const results: LookupResult[] = [];
      for (const words of phrasesAt(text, offset)) {
        find(words, results);
      }
      return results;
    },

    search(query) {
      const results: LookupResult[] = [];
      for (const words of phrasesIn(query)) {
        find(words, results);
      }
      // 日本語や部分一致でも用語集を引けるようにする
      const needle = query.trim().toLowerCase();
      if (needle.length >= 2 && glossary) {
        const seen = new Set(results.map((r) => r.entry));
        for (const entry of glossary.entries) {
          if (
            !seen.has(entry) &&
            (entry.ja.toLowerCase().includes(needle) ||
              entry.en.toLowerCase().includes(needle) ||
              entry.ng.some((ng) => ng.toLowerCase().includes(needle)))
          ) {
            results.push({ kind: "glossary", key: needle, entry });
          }
        }
      }
      return results;
    },
  };
}
