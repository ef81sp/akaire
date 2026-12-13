import { parseEjdict } from "./ejdict";
import { createGlossary } from "./glossary";
import { createLookup } from "./lookup";

const dict = parseEjdict(
  [
    "take\t《他》…を取る / 《自》効く",
    "account\t《C》勘定 / 《U》説明",
    "take into account\t…を考慮に入れる",
    "Widget,widget\t《C》小型の装置",
    "provide\t《他》…を供給する",
  ].join("\n"),
);
const glossary = createGlossary([
  { en: "user agent", ja: "ユーザーエージェント", ng: ["UA"], note: "" },
  { en: "author", ja: "コンテンツ制作者", ng: [], note: "" },
]);
const lookup = createLookup(glossary, dict);
const keys = (rs: { key: string }[]): string[] => rs.map((r) => r.key);

describe("parseEjdict", () => {
  it("語義を区切り、異表記のどれでも引ける", () => {
    expect(dict.get("take")?.[0].meanings).toEqual([
      "《他》…を取る",
      "《自》効く",
    ]);
    expect(dict.get("widget")?.[0].head).toBe("Widget,widget");
  });
});

describe("lookup.at", () => {
  const text = "It takes into account the user agents.";

  it("触れた単語を含む熟語を先に、単語を後に返す", () => {
    const at = text.indexOf("into");
    expect(keys(lookup.at(text, at))).toEqual(["take into account"]);
    expect(keys(lookup.at(text, text.indexOf("takes")))).toEqual([
      "take into account",
      "take",
    ]);
  });

  it("用語集の複合語を複数形でも引ける", () => {
    const results = lookup.at(text, text.indexOf("agents"));
    expect(results[0]).toMatchObject({
      kind: "glossary",
      entry: { ja: "ユーザーエージェント" },
    });
  });

  it("単語の上でなければ空", () => {
    expect(lookup.at("a  .  b", 3)).toEqual([]);
  });

  it("タグや句読点をまたぐ熟語は作らない", () => {
    const split = "take, into account";
    expect(keys(lookup.at(split, 0))).toEqual(["take"]);
  });
});

describe("lookup.search", () => {
  it("語句全体と各単語を引く", () => {
    expect(keys(lookup.search("Provides widgets"))).toEqual([
      "provide",
      "widget",
    ]);
  });

  it("日本語から用語集を逆引きできる", () => {
    expect(lookup.search("制作者")[0]).toMatchObject({
      kind: "glossary",
      entry: { en: "author" },
    });
    expect(lookup.search("UA")[0]).toMatchObject({
      entry: { en: "user agent" },
    });
  });

  it("辞書がなくても用語集だけで動く", () => {
    expect(createLookup(glossary, null).search("author")).toHaveLength(1);
  });
});

describe("candidateKeys", () => {
  it("触れた単語を含む熟語から単語の原形までを、優先する順に返す", async () => {
    const { candidateKeysAt, candidateKeysFor } = await import("./lookup");
    const text = "It takes into account.";
    const atKeys = candidateKeysAt(text, text.indexOf("takes"));
    expect(atKeys.indexOf("take into account")).toBeGreaterThan(-1);
    expect(atKeys.indexOf("take into account")).toBeLessThan(
      atKeys.indexOf("take"),
    );
    expect(candidateKeysFor("Provides widgets")).toEqual(
      expect.arrayContaining([
        "provides widgets",
        "provide widgets",
        "provide",
        "widget",
      ]),
    );
    expect(candidateKeysAt("a . b", 2)).toEqual([]);
  });
});
