const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/**
 * PR の patch（unified diff）から、変更後のファイルでコメントを付けられる行番号（1 始まり）を集める。
 * GitHub は diff の塊に含まれる行（追加行と文脈行）にだけ行コメントを受け付ける。
 */
export function rightLinesInPatch(patch: string): Set<number> {
  const lines = new Set<number>();
  let right = 0;
  for (const line of patch.split("\n")) {
    const hunk = HUNK.exec(line);
    if (hunk) {
      right = Number(hunk[1]);
    } else if (line.startsWith("+") || line.startsWith(" ")) {
      lines.add(right);
      right++;
    }
  }
  return lines;
}
