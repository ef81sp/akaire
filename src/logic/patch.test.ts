import { rightLinesInPatch } from "./patch";

describe("rightLinesInPatch", () => {
  it("追加行と文脈行の行番号を集め、削除行は数えない", () => {
    const patch = [
      "@@ -10,4 +10,5 @@ <body>",
      " <main>",
      "-<h1>Title</h1>",
      "+<h1>題</h1>",
      "+<!-- rev -->",
      " <p>",
      "@@ -30,2 +31,2 @@",
      "-old",
      "+new",
      " ctx",
      "\\ No newline at end of file",
    ].join("\n");
    expect([...rightLinesInPatch(patch)]).toEqual([10, 11, 12, 13, 31, 32]);
  });
});
