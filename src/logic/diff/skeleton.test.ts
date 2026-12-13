import { skeletonKey, splitIndent } from "./skeleton";

describe("skeletonKey", () => {
  it("訳しても同じ鍵になる", () => {
    expect(skeletonKey('  <p>Read <a href="x">this</a> first.</p>')).toBe(
      skeletonKey('  <p><a href="x">これ</a>を最初に読む。</p>'),
    );
  });

  it("タグだけの行と本文のある行を区別する", () => {
    expect(skeletonKey("<ul>")).toBe("<ul>");
    expect(skeletonKey("<li>item")).toBe("<li>|T");
    expect(skeletonKey("plain text")).toBe("|T");
  });

  it("空行は空文字", () => {
    expect(skeletonKey("   ")).toBe("");
  });

  it("属性やタグ名の大文字小文字は無視する", () => {
    expect(skeletonKey('<DIV class="a">')).toBe(skeletonKey("<div>"));
  });

  it("コメントは本文として扱う", () => {
    expect(skeletonKey("<!-- 翻訳元リビジョン: x -->")).toBe("<!---->|T");
  });
});

describe("splitIndent", () => {
  it("行頭の空白と本文に分ける", () => {
    expect(splitIndent("    <p>a</p> ")).toEqual({
      indent: "    ",
      body: "<p>a</p> ",
    });
  });
});

describe("時間が行の長さに比例する", () => {
  // 閉じていない「<」が並ぶ行で、行の長さの 2 乗の時間が掛からない（掛かると数秒〜数分固まる）
  it("閉じていないタグが 4 万個並ぶ行を、すぐに処理する", () => {
    const started = performance.now();
    skeletonKey("<a".repeat(40_000));
    skeletonKey(`<${"a".repeat(80_000)}`);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
