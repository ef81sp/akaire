import { createGlossary, isOpen, parseGlossary } from "./glossary";

const TSV = [
  "ほうほう\t英語\t対応する日本語\t日本語のNG例（現訳）\t備考\t達成基準番号",
  '1\tauthor\tコンテンツ制作者\t"制作者\n著者"\t「制」作者\t',
  "2\tuser\t利用者\tユーザー\t\t",
  "3\tuser agent\tユーザーエージェント\t\t\t",
  "4\t\t空の英語\t\t\t",
].join("\n");

describe("parseGlossary", () => {
  it("見出し行の列名から欄を読む", () => {
    const entries = parseGlossary(TSV);
    expect(entries).toHaveLength(3);
    expect(entries[0]).toEqual({
      en: "author",
      ja: "コンテンツ制作者",
      ng: ["制作者", "著者"],
      note: "「制」作者",
    });
  });
});

describe("createGlossary", () => {
  const glossary = createGlossary(parseGlossary(TSV));

  it("文中の用語を位置の順に見つける", () => {
    const found = glossary.findIn("Authors must tell the user.");
    expect(found.map((m) => m.entry.ja)).toEqual([
      "コンテンツ制作者",
      "利用者",
    ]);
    expect(found[0]).toMatchObject({ index: 0, length: 7 });
  });

  it("長い用語を優先し、重なる短い用語は出さない", () => {
    const found = glossary.findIn("The user agent helps users.");
    expect(found.map((m) => m.entry.en)).toEqual(["user agent", "user"]);
  });

  it("単語の一部には一致しない", () => {
    expect(glossary.findIn("authority and superuser")).toEqual([]);
  });

  it("見出し語で引ける（複数形も）", () => {
    expect(glossary.lookup("Users").map((e) => e.ja)).toEqual(["利用者"]);
    expect(glossary.lookup("user  agent").map((e) => e.ja)).toEqual([
      "ユーザーエージェント",
    ]);
  });
});

describe("用語集の特殊な書き方", () => {
  const glossary = createGlossary(
    parseGlossary(
      [
        "ほうほう\t英語\t対応する日本語\t日本語のNG例（現訳）\t備考",
        '1\t"spacebar\nspace bar"\tスペースキー\tスペースバー\t',
        "2\t-\t読み方\t読みかた\t",
        "3\t*** with disabilities\t障害のある○○\t障害者\t",
        "4\tneed to (do)\t(…する)必要がある\t\t",
        "5\t(and encouraged)\t(そして推奨される)\t\t",
        "6\tCaptions (Prerecorded)\tキャプション (収録済み)\t\t",
        "7\tkeyboard accessible\tキーボード操作可能\t\t",
        "8\tKeyboard Accessible\tキーボードアクセス可能\t\t",
        "9\tmedia alternative\tメディアによる代替\t-\t",
        "10\tPerceivable\t\t知覚可能\tママで",
        "11\titems\t協議中\tアイテム\t",
      ].join("\n"),
    ),
  );
  const found = (text: string): string[] =>
    glossary.findIn(text).map((m) => m.entry.ja);

  it("改行で区切った別の書き方は、どれでも見つかる", () => {
    expect(found("Press the space bar.")).toEqual(["スペースキー"]);
    expect(found("Press the Spacebar.")).toEqual(["スペースキー"]);
    expect(glossary.lookup("space bar").map((e) => e.ja)).toEqual([
      "スペースキー",
    ]);
  });

  it("英語が「-」の行は文中で探さないが、一覧には残る", () => {
    expect(found("a - b")).toEqual([]);
    expect(glossary.entries.map((e) => e.ja)).toContain("読み方");
  });

  it("*** は任意の 1 語に当たる", () => {
    expect(found("for users with disabilities")).toEqual(["障害のある○○"]);
    expect(glossary.lookup("people with disabilities")).toHaveLength(1);
  });

  it("補足の括弧は外して探し、達成基準の名前の括弧は残す", () => {
    expect(found("You need to check it (and encouraged).")).toEqual([
      "(…する)必要がある",
      "(そして推奨される)",
    ]);
    expect(found("Add captions.")).toEqual([]);
    expect(found("1.2.2 Captions (Prerecorded)")).toEqual([
      "キャプション (収録済み)",
    ]);
  });

  it("同じ英語に 2 つの行があれば、両方を出す", () => {
    expect(found("Make it keyboard accessible.")).toEqual([
      "キーボード操作可能",
      "キーボードアクセス可能",
    ]);
  });

  it("NG 例の「-」は「なし」として扱う", () => {
    expect(glossary.lookup("media alternative")[0].ng).toEqual([]);
  });

  it("訳語が空か「協議中」の行は、未確定として見分けられる", () => {
    expect(glossary.lookup("perceivable").map(isOpen)).toEqual([true]);
    expect(glossary.lookup("items").map(isOpen)).toEqual([true]);
    expect(glossary.lookup("spacebar").map(isOpen)).toEqual([false]);
  });
});
