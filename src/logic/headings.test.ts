import { headingTrail } from "./headings";

const lines = [
  "<h1>About</h1>",
  "<p>intro</p>",
  '<h2 id="a">Design <code>Patterns</code> &amp; Widgets</h2>',
  "<h3>Alert</h3>",
  "<p>text</p>",
  "<h2>Practices</h2>",
  "<p>more</p>",
];

const trail = (source: string[], upTo: number): string[] =>
  headingTrail(source, upTo).map((h) => `h${h.level} ${h.text}`);

describe("headingTrail", () => {
  it("その行までの見出しの階層を返す", () => {
    expect(trail(lines, 1)).toEqual(["h1 About"]);
    expect(trail(lines, 4)).toEqual([
      "h1 About",
      "h2 Design Patterns & Widgets",
      "h3 Alert",
    ]);
  });

  it("上位の見出しが出たら、下位の見出しを外す", () => {
    expect(trail(lines, 6)).toEqual(["h1 About", "h2 Practices"]);
  });

  it("見出しの行そのものも含める", () => {
    expect(trail(lines, 3)).toEqual([
      "h1 About",
      "h2 Design Patterns & Widgets",
      "h3 Alert",
    ]);
  });

  it("階層が飛んでいても、ある見出しだけを返す", () => {
    expect(trail(["<h1>A</h1>", "<h3>C</h3>", "x"], 2)).toEqual([
      "h1 A",
      "h3 C",
    ]);
  });

  it("見出しがなければ空", () => {
    expect(trail(["<p>x</p>"], 0)).toEqual([]);
    expect(trail([], 5)).toEqual([]);
  });
});
