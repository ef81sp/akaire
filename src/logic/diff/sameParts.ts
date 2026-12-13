import { diffKeys } from "./myers";

export interface LinePart {
  text: string;
  /** タグ（コメントの開始・終了を含む） */
  tag: boolean;
  /** 相手の行にも同じものがある */
  same: boolean;
}

interface Token {
  text: string;
  tag: boolean;
  /** 比べる対象（タグと語）。空白と記号は、両隣に合わせる */
  solid: boolean;
}

const TOKEN =
  /<!--|-->|<\/?[a-zA-Z][^<>]*>|[A-Za-z0-9][\w.'’-]*|\p{L}+|\s+|[^]/gu;

function tokenize(line: string): Token[] {
  return [...line.matchAll(TOKEN)].map(([text]) => {
    const tag = text.startsWith("<") || text === "-->";
    return { text, tag, solid: tag || /^[\p{L}\p{N}]/u.test(text) };
  });
}

/**
 * 空白と記号は、前後の語やタグがどちらも相手と同じときだけ、同じとみなす。
 * タグだけに挟まれた記号は、訳した文の句読点かもしれないので、同じとみなさない。
 */
function fillGaps(tokens: Token[], same: boolean[]): boolean[] {
  const nearest = (from: number, step: number): number | null => {
    for (let i = from + step; i >= 0 && i < tokens.length; i += step) {
      if (tokens[i].solid) {
        return i;
      }
    }
    return null;
  };
  return tokens.map((token, i) => {
    if (token.solid) {
      return same[i];
    }
    const around = [nearest(i, -1), nearest(i, 1)].filter((at) => at !== null);
    return (
      around.every((at) => same[at]) && around.some((at) => !tokens[at].tag)
    );
  });
}

function merge(tokens: Token[], same: boolean[]): LinePart[] {
  const parts: LinePart[] = [];
  tokens.forEach((token, i) => {
    const last = parts.at(-1);
    // タグは 1 つずつ分ける。本文は、同じ扱いのものをつなぐ
    if (last && !last.tag && !token.tag && last.same === same[i]) {
      last.text += token.text;
    } else {
      parts.push({ text: token.text, tag: token.tag, same: same[i] });
    }
  });
  return parts;
}

/**
 * 行をタグと本文に分け、相手の行（against）にも同じ順で現れる部分に印を付ける。
 * 相手の行を渡さなければ、印はすべて偽になる。
 */
export function lineParts(line: string, against?: string): LinePart[] {
  const tokens = tokenize(line);
  const same = tokens.map(() => false);
  if (against !== undefined) {
    const solid = tokens.flatMap((token, i) => (token.solid ? [i] : []));
    const other = tokenize(against)
      .filter((token) => token.solid)
      .map((token) => token.text);
    const ops = diffKeys(
      solid.map((i) => tokens[i].text),
      other,
    );
    for (const op of ops ?? []) {
      if (op.type === "equal") {
        same[solid[op.a]] = true;
      }
    }
  }
  return merge(tokens, against === undefined ? same : fillGaps(tokens, same));
}
