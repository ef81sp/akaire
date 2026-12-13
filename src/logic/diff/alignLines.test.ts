import { alignLines } from "./alignLines";

const lines = (s: string): string[] => s.split("\n");

describe("alignLines", () => {
  it("連続して訳した行を 1行ずつ対にする", () => {
    const source = lines(
      "<ul>\n<li>One</li>\n<li>Two</li>\n<li>Three</li>\n</ul>",
    );
    const target = lines("<ul>\n<li>一</li>\n<li>二</li>\n<li>三</li>\n</ul>");
    expect(alignLines(source, target)).toEqual([
      { kind: "same", source: 0, target: 0 },
      { kind: "pair", source: 1, target: 1 },
      { kind: "pair", source: 2, target: 2 },
      { kind: "pair", source: 3, target: 3 },
      { kind: "same", source: 4, target: 4 },
    ]);
  });

  it("訳文だけにある行は相手を空にして、後続の行をずらさない", () => {
    const source = lines("<h1>Title</h1>\n<p>Body</p>");
    const target = lines(
      "<h1>題</h1>\n<!-- 翻訳元リビジョン: x -->\n<p>本文</p>",
    );
    expect(alignLines(source, target)).toEqual([
      { kind: "pair", source: 0, target: 0 },
      { kind: "targetOnly", source: null, target: 1 },
      { kind: "pair", source: 1, target: 2 },
    ]);
  });

  it("原文だけにある行も同様に扱う", () => {
    const source = lines("<p>A</p>\n<hr>\n<p>B</p>");
    const target = lines("<p>あ</p>\n<p>い</p>");
    expect(alignLines(source, target)).toEqual([
      { kind: "pair", source: 0, target: 0 },
      { kind: "sourceOnly", source: 1, target: null },
      { kind: "pair", source: 1 + 1, target: 1 },
    ]);
  });

  it("骨格が違う行は位置で対にして mismatch にする", () => {
    const source = lines("<div>\n<p>Use <code>x</code>.</p>\n</div>");
    const target = lines("<div>\n<p>x を使う。</p>\n</div>");
    expect(alignLines(source, target)[1]).toEqual({
      kind: "mismatch",
      source: 1,
      target: 1,
    });
  });

  it("どの行も一度だけ現れ、順序を保つ", () => {
    const source = lines("a\n<p>\nb\nc\n</p>\n<x>");
    const target = lines("<p>\nあ\n</p>\nい\nう");
    const rows = alignLines(source, target);
    expect(rows.flatMap((r) => (r.source === null ? [] : [r.source]))).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
    expect(rows.flatMap((r) => (r.target === null ? [] : [r.target]))).toEqual([
      0, 1, 2, 3, 4,
    ]);
  });
});

describe("差が大きすぎるとき", () => {
  it("行番号どうしで対にしても、同じ行は same、骨格が同じ行は pair にする", () => {
    // 偶数行だけ骨格を変え、差を打ち切りの上限より大きくする
    const source = Array.from({ length: 5000 }, (_, i) => `<p>s${i}</p>`);
    const target = source.map((line, i) => {
      if (i % 2 === 0) {
        return `<div>t${i}</div>`;
      }
      return i % 4 === 1 ? line : `<p>t${i}</p>`;
    });
    const rows = alignLines(source, target);
    expect(rows).toHaveLength(5000);
    expect(rows[0].kind).toBe("mismatch");
    expect(rows[1].kind).toBe("same");
    expect(rows[3].kind).toBe("pair");
  });
});
