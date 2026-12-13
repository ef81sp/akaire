/**
 * GitHub の suggestion ブロックを含むコメント本文を作る。
 * 提案する文にバッククォートの連なりがあれば、それより長い柵で囲む。
 */
export function suggestionBody(replacement: string, note = ""): string {
  const longest = Math.max(
    0,
    ...(replacement.match(/`+/g) ?? []).map((run) => run.length),
  );
  const fence = "`".repeat(Math.max(3, longest + 1));
  // 本文をすべて消した行は、字下げだけを残さず空の行にする
  const line = replacement.trim() === "" ? "" : replacement;
  const block = `${fence}suggestion\n${line}\n${fence}`;
  const text = note.trim();
  if (text === "") {
    return block;
  }
  // コメントに閉じていないコードブロックがあると、suggestion がその中に飲み込まれる。閉じてから続ける
  const fences = text.match(/^\s*(?:`{3,}|~{3,})/gm) ?? [];
  const open = fences.length % 2 === 1 ? `\n${fences.at(-1)?.trim()}` : "";
  return `${text}${open}\n\n${block}`;
}
