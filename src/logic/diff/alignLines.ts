import { diffKeys } from "./myers";
import { skeletonKey } from "./skeleton";

/**
 * - same: 原文と訳文が完全に同じ行（タグだけの行や未訳の行）
 * - pair: 骨格が一致し、本文が違う行（訳した行）
 * - mismatch: 骨格が違うが、位置から対にした行
 * - sourceOnly / targetOnly: 相手のいない行
 */
export type RowKind =
  | "same"
  | "pair"
  | "mismatch"
  | "sourceOnly"
  | "targetOnly";

export interface AlignedRow {
  kind: RowKind;
  /** 原文の行の添字（0 始まり）。相手がいなければ null */
  source: number | null;
  /** 訳文の行の添字（0 始まり）。相手がいなければ null */
  target: number | null;
}

/** 同じ位置にある 2 行の関係 */
function kindOf(source: string, target: string): RowKind {
  if (source === target) {
    return "same";
  }
  return skeletonKey(source) === skeletonKey(target) ? "pair" : "mismatch";
}

/**
 * 原文と訳文の行を必ず 1行:1行 で対にする。
 * 骨格（タグの並び）が一致する行を錨にし、その間の行は上から順に対にする。
 */
export function alignLines(
  source: readonly string[],
  target: readonly string[],
): AlignedRow[] {
  const ops = diffKeys(source.map(skeletonKey), target.map(skeletonKey));
  const rows: AlignedRow[] = [];
  let deleted: number[] = [];
  let inserted: number[] = [];

  const flush = (): void => {
    const paired = Math.min(deleted.length, inserted.length);
    for (let i = 0; i < paired; i++) {
      rows.push({ kind: "mismatch", source: deleted[i], target: inserted[i] });
    }
    for (const s of deleted.slice(paired)) {
      rows.push({ kind: "sourceOnly", source: s, target: null });
    }
    for (const t of inserted.slice(paired)) {
      rows.push({ kind: "targetOnly", source: null, target: t });
    }
    deleted = [];
    inserted = [];
  };

  if (ops === null) {
    // 差が大きすぎる。行番号どうしで対にする。同じ行や、骨格が同じ行まで「違う」とは扱わない
    const paired = Math.min(source.length, target.length);
    for (let i = 0; i < paired; i++) {
      rows.push({ kind: kindOf(source[i], target[i]), source: i, target: i });
    }
    deleted = source.map((_, i) => i).slice(paired);
    inserted = target.map((_, i) => i).slice(paired);
    flush();
    return rows;
  }

  for (const op of ops) {
    switch (op.type) {
      case "delete":
        deleted.push(op.a);
        break;
      case "insert":
        inserted.push(op.b);
        break;
      case "equal":
        flush();
        rows.push({
          kind: source[op.a] === target[op.b] ? "same" : "pair",
          source: op.a,
          target: op.b,
        });
        break;
      default:
        break;
    }
  }
  flush();
  return rows;
}
