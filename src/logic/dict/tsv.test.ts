import { parseTsv } from "./tsv";

describe("parseTsv", () => {
  it("タブと改行で分ける", () => {
    expect(parseTsv("a\tb\nc\td\n")).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
  });

  it("引用符の中の改行と引用符を保つ", () => {
    expect(parseTsv('1\t"x\ny"\t"say ""hi"""\n2\tz\t')).toEqual([
      ["1", "x\ny", 'say "hi"'],
      ["2", "z", ""],
    ]);
  });
});
