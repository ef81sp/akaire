import { inlineDiff } from "./inlineDiff";

const show = (before: string, after: string): string =>
  inlineDiff(before, after)
    .map((p) =>
      p.op === "same" ? p.text : `${p.op === "del" ? "[-" : "[+"}${p.text}]`,
    )
    .join("");

describe("inlineDiff", () => {
  it("同じ行は、変わらない部分だけになる", () => {
    expect(
      inlineDiff("<p>同じ</p>", "<p>同じ</p>").every((p) => p.op === "same"),
    ).toBe(true);
  });

  it("日本語は語の単位で比べる。1 文字だけの違いでも、語を丸ごと示す", () => {
    expect(
      show(
        "<p>ほぼすべてのユーザインターフェイスコンポーネントを解釈できます。</p>",
        "<p>ほぼすべてのユーザインタフェースコンポーネントを解釈できる。</p>",
      ),
    ).toBe(
      "<p>ほぼすべてのユーザ[-インターフェイス][+インタフェース]コンポーネントを解釈[-できます][+できる]。</p>",
    );
  });

  it("英数字は語の単位で比べる", () => {
    expect(show("the user agent", "the browser agent")).toBe(
      "the [-user][+browser] agent",
    );
  });

  it("足しただけ、消しただけも示す", () => {
    expect(show("利用者", "利用者（修正）")).toBe("利用者[+（修正）]");
    expect(show("とても長い文", "長い文")).toBe("[-とても]長い文");
  });

  it("タグは 1 つずつ分ける", () => {
    const pieces = inlineDiff("<b>a</b>", "<i>a</i>");
    expect(pieces.filter((p) => p.tag).map((p) => `${p.op}:${p.text}`)).toEqual(
      ["del:<b>", "add:<i>", "del:</b>", "add:</i>"],
    );
  });
});
