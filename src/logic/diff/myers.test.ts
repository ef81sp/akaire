import { diffKeys, type DiffOp } from "./myers";

function apply(a: string[], b: string[], ops: DiffOp[]): string[] {
  const out: string[] = [];
  for (const op of ops) {
    if (op.type === "equal") {
      expect(a[op.a]).toBe(b[op.b]);
      out.push(b[op.b]);
    } else if (op.type === "insert") {
      out.push(b[op.b]);
    }
  }
  return out;
}

function countEdits(ops: DiffOp[]): number {
  return ops.filter((o) => o.type !== "equal").length;
}

describe("diffKeys", () => {
  it("空同士は操作なし", () => {
    expect(diffKeys([], [])).toEqual([]);
  });

  it("同一の列はすべて equal", () => {
    const ops = diffKeys(["a", "b"], ["a", "b"]);
    expect(ops).toEqual([
      { type: "equal", a: 0, b: 0 },
      { type: "equal", a: 1, b: 1 },
    ]);
  });

  it("挿入と削除を最小の手数で求める", () => {
    const a = "ABCABBA".split("");
    const b = "CBABAC".split("");
    const ops = diffKeys(a, b)!;
    expect(apply(a, b, ops)).toEqual(b);
    expect(countEdits(ops)).toBe(5);
  });

  it("片側が空でも動く", () => {
    expect(diffKeys([], ["x", "y"])).toEqual([
      { type: "insert", b: 0 },
      { type: "insert", b: 1 },
    ]);
    expect(diffKeys(["x"], [])).toEqual([{ type: "delete", a: 0 }]);
  });

  it("a の添字と b の添字はそれぞれ昇順で全要素を一度ずつ覆う", () => {
    const a = "the quick brown fox jumps over".split(" ");
    const b = "a quick red fox leaps over there".split(" ");
    const ops = diffKeys(a, b)!;
    const as = ops.flatMap((o) => (o.type === "insert" ? [] : [o.a]));
    const bs = ops.flatMap((o) => (o.type === "delete" ? [] : [o.b]));
    expect(as).toEqual(a.map((_, i) => i));
    expect(bs).toEqual(b.map((_, i) => i));
  });

  it("差が maxD を超えたら null", () => {
    expect(diffKeys(["a", "b", "c"], ["x", "y", "z"], 2)).toBeNull();
  });
});
