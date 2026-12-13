/**
 * Myers の O(ND) 差分。キーの列同士を比べ、編集操作の列を返す。
 * 差が maxD を超えたら null を返す（呼び出し側で位置合わせに切り替える）。
 */
export type DiffOp =
  | { type: "equal"; a: number; b: number }
  | { type: "delete"; a: number }
  | { type: "insert"; b: number };

export function diffKeys(
  a: readonly string[],
  b: readonly string[],
  maxD = 2000,
): DiffOp[] | null {
  const n = a.length;
  const m = b.length;
  const max = Math.min(n + m, maxD);
  const offset = max + 1;
  const v = new Int32Array(2 * max + 3);
  // trace[d] は d 回目の探索を始める前の v（k = -d-1 .. d+1 の範囲）
  const trace: Int32Array[] = [];

  for (let d = 0; d <= max; d++) {
    trace.push(v.slice(offset - d - 1, offset + d + 2));
    for (let k = -d; k <= d; k += 2) {
      const down =
        k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1]);
      let x = down ? v[offset + k + 1] : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x++;
        y++;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) {
        return backtrack(trace, n, m);
      }
    }
  }
  return null;
}

function backtrack(trace: Int32Array[], n: number, m: number): DiffOp[] {
  const ops: DiffOp[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 1; d >= 0; d--) {
    const vd = trace[d];
    const off = d + 1;
    const k = x - y;
    const down = k === -d || (k !== d && vd[off + k - 1] < vd[off + k + 1]);
    const prevK = down ? k + 1 : k - 1;
    const prevX = vd[off + prevK];
    const prevY = prevX - prevK;
    while (x > prevX && y > prevY) {
      x--;
      y--;
      ops.push({ type: "equal", a: x, b: y });
    }
    if (d > 0) {
      if (x === prevX) {
        ops.push({ type: "insert", b: prevY });
      } else {
        ops.push({ type: "delete", a: prevX });
      }
    }
    x = prevX;
    y = prevY;
  }
  return ops.reverse();
}
