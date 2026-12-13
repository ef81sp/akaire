import { parseSourceRevision } from "./revision";

describe("parseSourceRevision", () => {
  it("コメントからリポジトリと sha を読む", () => {
    const text =
      "<h1>x</h1>\n  <!-- 翻訳元リビジョン: https://github.com/w3c/aria-practices/tree/18c1a2fca626f7aeb33270e23ae9b18833e2164d -->\n";
    expect(parseSourceRevision(text)).toEqual({
      repo: "w3c/aria-practices",
      sha: "18c1a2fca626f7aeb33270e23ae9b18833e2164d",
    });
  });

  it("コメントがなければ null", () => {
    expect(parseSourceRevision("<p>no</p>")).toBeNull();
  });
});
