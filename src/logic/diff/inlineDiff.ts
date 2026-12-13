import { diffKeys } from "./myers";

export interface DiffPiece {
  text: string;
  /** same: 変わらない / del: 元の訳文にだけある / add: 書き換え後にだけある */
  op: "same" | "del" | "add";
  tag: boolean;
}

const TAG = /(<!--|-->|<\/?[a-zA-Z][^<>]*>)/;
const isTag = (token: string): boolean =>
  token.startsWith("<") || token === "-->";

// 初めて使うときに作る。Intl.Segmenter のない環境でも、アプリの読み込みで落ちないようにする
const made: { segmenter?: Intl.Segmenter | null } = {};
function wordsOf(text: string): string[] {
  if (!("segmenter" in made)) {
    made.segmenter =
      typeof Intl.Segmenter === "function"
        ? new Intl.Segmenter("ja", { granularity: "word" })
        : null;
  }
  // ない環境では 1 文字ずつに分ける
  return made.segmenter
    ? [...made.segmenter.segment(text)].map((piece) => piece.segment)
    : [...text];
}

/**
 * タグは 1 つ、本文は語の単位に分ける。日本語の語の切れ目は Intl.Segmenter に任せる。
 * 1 文字ずつ比べると「ー」「イ」だけに色が付き、何を何に直したのか読み取れないため
 */
function tokenize(line: string): string[] {
  return line
    .split(TAG)
    .filter((part) => part !== "")
    .flatMap((part) => (isTag(part) ? [part] : wordsOf(part)));
}

/**
 * 1 行の書き換えを、変わらない部分・消した部分・足した部分に分ける。語の単位で比べる。
 * 隣り合う同じ種類の部分はつなぐ（タグは 1 つずつ分ける）。
 */
export function inlineDiff(before: string, after: string): DiffPiece[] {
  const a = tokenize(before);
  const b = tokenize(after);
  const ops = diffKeys(a, b) ?? [
    ...a.map((_, i) => ({ type: "delete" as const, a: i })),
    ...b.map((_, i) => ({ type: "insert" as const, b: i })),
  ];
  const pieces: DiffPiece[] = [];
  const push = (text: string, op: DiffPiece["op"]): void => {
    const tag = isTag(text);
    const last = pieces.at(-1);
    if (last && last.op === op && !last.tag && !tag) {
      last.text += text;
    } else {
      pieces.push({ text, op, tag });
    }
  };
  // 置き換えは「消した部分 → 足した部分」の順に並べる
  let added: string[] = [];
  const flush = (): void => {
    for (const text of added) {
      push(text, "add");
    }
    added = [];
  };
  for (const op of ops) {
    if (op.type === "insert") {
      added.push(b[op.b]);
    } else if (op.type === "delete") {
      push(a[op.a], "del");
    } else {
      flush();
      push(a[op.a], "same");
    }
  }
  flush();
  return pieces;
}
