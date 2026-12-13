import { variants } from "./lookup";
import { TAGS } from "./tags";

/** 行に現れる語句と、それを辞書で引くための鍵（優先する順） */
export interface LineItem {
  text: string;
  keys: string[];
  phrase: boolean;
}

// 引いても役に立たない語。熟語の先頭と末尾にも使わない
const STOPWORDS = new Set(
  (
    "a an the and or but nor so yet of to in on at by for with from as into onto " +
    "is are was were be been being am do does did has have had will would shall should " +
    "can could may might must this that these those it its they them their there here " +
    "he she we you i his her our your my me us him not no if then than when while which " +
    "who whom whose what where why how all any each some such also too very more most " +
    "other only own same both few many much about over under up down out off"
  ).split(" "),
);

const WORD = /[A-Za-z][A-Za-z'’-]*/g;
const MAX_PHRASE = 3;
const MIN_WORD = 3;

/**
 * 行の本文（タグを除く）から、引く価値のある熟語と単語を出現順に並べる。
 * 熟語は 2〜3 語で、空白だけで隣り合う語から作る。タグや句読点はまたがない。
 */
export function lineItems(line: string): LineItem[] {
  // タグは語の切れ目として扱う
  const text = line.replace(TAGS, " | ").replace(/&[a-z#0-9]+;/gi, " ");
  const tokens = [...text.matchAll(WORD)].map((m) => ({
    word: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
  const stop = (word: string): boolean => STOPWORDS.has(word.toLowerCase());
  const items: LineItem[] = [];
  const seen = new Set<string>();

  const add = (words: string[], phrase: boolean): void => {
    const id = words.join(" ").toLowerCase();
    if (!seen.has(id)) {
      seen.add(id);
      items.push({ text: words.join(" "), keys: variants(words), phrase });
    }
  };

  tokens.forEach((token, i) => {
    for (let len = MAX_PHRASE; len >= 2; len--) {
      const window = tokens.slice(i, i + len);
      const adjacent = window.every(
        (t, j) =>
          j === 0 || /^\s+$/.test(text.slice(window[j - 1].end, t.start)),
      );
      if (
        window.length === len &&
        adjacent &&
        !stop(window[0].word) &&
        !stop(window[len - 1].word)
      ) {
        add(
          window.map((t) => t.word),
          true,
        );
      }
    }
    if (token.word.length >= MIN_WORD && !stop(token.word)) {
      add([token.word], false);
    }
  });
  return items;
}
