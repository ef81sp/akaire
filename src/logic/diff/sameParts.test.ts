import { lineParts } from "./sameParts";

const marked = (line: string, against?: string): string =>
  lineParts(line, against)
    .map((part) => (part.same ? `[${part.text}]` : part.text))
    .join("");

describe("lineParts", () => {
  it("相手の行を渡さなければ、タグと本文に分けるだけ", () => {
    expect(lineParts("<p>Hello <b>world</b></p>")).toEqual([
      { text: "<p>", tag: true, same: false },
      { text: "Hello ", tag: false, same: false },
      { text: "<b>", tag: true, same: false },
      { text: "world", tag: false, same: false },
      { text: "</b>", tag: true, same: false },
      { text: "</p>", tag: true, same: false },
    ]);
  });

  it("タグと、訳さずに残した語に印を付ける", () => {
    const source = "<p>Before using ARIA, read <code>aria-label</code>.</p>";
    const target = "<p>ARIA を使う前に、<code>aria-label</code> を読む。</p>";
    expect(marked(target, source)).toBe(
      "[<p>][ARIA] を使う前に、[<code>][aria-label][</code>] を読む。[</p>]",
    );
    expect(marked(source, target)).toBe(
      "[<p>]Before using [ARIA], read [<code>][aria-label][</code>].[</p>]",
    );
  });

  it("空白と記号は、前後がどちらも同じときだけ印を付ける", () => {
    expect(
      marked("<li>WAI-ARIA 1.2 (draft)</li>", "<li>WAI-ARIA 1.2（草案）</li>"),
    ).toBe("[<li>][WAI-ARIA 1.2] (draft)[</li>]");
  });

  it("同じ行なら全体に印が付く", () => {
    expect(marked("<code>x = 1;</code>", "<code>x = 1;</code>")).toBe(
      "[<code>][x = 1;][</code>]",
    );
  });
});
