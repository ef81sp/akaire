import { lineItems } from "./lineWords";

const texts = (line: string): string[] => lineItems(line).map((i) => i.text);

describe("lineItems", () => {
  it("熟語を先に、単語を出現順に並べ、役に立たない語は除く", () => {
    expect(texts("The screen reader announces it.")).toEqual([
      "screen reader announces",
      "screen reader",
      "screen",
      "reader announces",
      "reader",
      "announces",
    ]);
  });

  it("タグや句読点をまたぐ熟語は作らず、タグの中の語は引かない", () => {
    expect(
      texts(
        '<p class="note">Design <a href="x.html">patterns</a>, widgets</p>',
      ),
    ).toEqual(["Design", "patterns", "widgets"]);
  });

  it("同じ語句は一度だけ。引く鍵には原形が入る", () => {
    const items = lineItems("Alerts, alerts.");
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ text: "Alerts", phrase: false });
    expect(items[0].keys).toContain("alert");
  });

  it("本文がなければ空", () => {
    expect(lineItems("<ul>")).toEqual([]);
  });
});
