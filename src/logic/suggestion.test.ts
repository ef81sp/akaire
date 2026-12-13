import { suggestionBody } from "./suggestion";

describe("suggestionBody", () => {
  it("提案を suggestion ブロックで囲む", () => {
    expect(suggestionBody("  <p>訳</p>")).toBe(
      "```suggestion\n  <p>訳</p>\n```",
    );
  });

  it("補足があればブロックの前に置く", () => {
    expect(suggestionBody("x", "用語集に合わせる ")).toBe(
      "用語集に合わせる\n\n```suggestion\nx\n```",
    );
  });

  it("本文に ``` があれば柵を長くする", () => {
    expect(suggestionBody("a ``` b")).toBe("````suggestion\na ``` b\n````");
  });
});

describe("suggestionBody の境目", () => {
  it("本文をすべて消した行は、字下げを残さず空の行にする", () => {
    expect(suggestionBody("    ")).toBe("```suggestion\n\n```");
  });

  it("コメントに閉じていないコードブロックがあれば、閉じてから suggestion を続ける", () => {
    expect(suggestionBody("x", "例:\n```html\n<p>")).toBe(
      "例:\n```html\n<p>\n```\n\n```suggestion\nx\n```",
    );
  });
});
