// 閉じていない「<」が並ぶ行でも時間が行の長さに比例するよう、タグの中に「<」を含めず、
// 要素名は後戻りで短く取り直せないようにしている
const TAG = /<!--|-->|<\/?([a-zA-Z][\w-]*)(?![\w-])[^<>]*>/g;

/**
 * 行の「骨格」を返す。タグの並びと、本文の有無だけを残す。
 * 翻訳しても変わらない部分なので、原文と訳文の行を対応付ける鍵に使う。
 */
export function skeletonKey(line: string): string {
  const trimmed = line.trim();
  if (trimmed === "") {
    return "";
  }
  let tags = "";
  let rest = "";
  let last = 0;
  for (const match of trimmed.matchAll(TAG)) {
    rest += trimmed.slice(last, match.index);
    last = match.index + match[0].length;
    const [whole, name] = match;
    if (name === undefined) {
      tags += whole;
    } else {
      tags += whole.startsWith("</")
        ? `</${name.toLowerCase()}>`
        : `<${name.toLowerCase()}>`;
    }
  }
  rest += trimmed.slice(last);
  return rest.trim() === "" ? tags : `${tags}|T`;
}

/** 行頭の空白の幅（タブは 2 桁）と、それを除いた本文に分ける */
export function splitIndent(line: string): { indent: string; body: string } {
  const body = line.trimStart();
  return { indent: line.slice(0, line.length - body.length), body };
}
