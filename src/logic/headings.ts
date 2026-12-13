// 閉じていない見出しが並ぶ行でも時間が行の長さに比例するよう、中に次の見出しの開始を含めない
const HEADING = /<h([1-6])\b[^<>]*>((?:(?!<h[1-6]\b).)*?)<\/h\1>/gi;

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
};

function plainText(html: string): string {
  return html
    .replace(/<[^<>]*>/g, "")
    .replace(/&(?:amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity])
    .replace(/\s+/g, " ")
    .trim();
}

export interface Heading {
  /** 見出しレベル（h1 なら 1） */
  level: number;
  text: string;
}

/**
 * upTo 行目（0 始まり、その行を含む）までに現れた見出しから、
 * その行が属する見出しの階層（h1 > h2 > h3 …）を返す。
 * 1 行に収まった見出しだけを読む。飛ばされた階層（h1 の次が h3 など）は含めない。
 */
export function headingTrail(
  lines: readonly string[],
  upTo: number,
): Heading[] {
  let trail: Heading[] = [];
  const last = Math.min(upTo, lines.length - 1);
  for (let i = 0; i <= last; i++) {
    // コメントにした見出しは読まない
    const line = lines[i].replace(/<!--(?:(?!<!--).)*?-->/g, "");
    for (const match of line.matchAll(HEADING)) {
      const level = Number(match[1]);
      // 同じか下位の見出しを外してから、この見出しを足す
      trail = [
        ...trail.filter((h) => h.level < level),
        { level, text: plainText(match[2]) },
      ];
    }
  }
  return trail;
}
