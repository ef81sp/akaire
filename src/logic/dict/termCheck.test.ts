import { createGlossary, parseGlossary } from "./glossary";
import { analyzeLine, checkTerms, expectedForms, fixTarget } from "./termCheck";

const glossary = createGlossary(
  parseGlossary(
    [
      "ほうほう\t英語\t対応する日本語\t日本語のNG例（現訳）\t備考",
      '1\tauthor\tコンテンツ制作者\t"制作者\n著者"\t',
      "2\tuser\t利用者\tユーザー\t",
      '3\tand\t"及び\nかつ"\tおよび\t',
      "4\t*** with disabilities\t障害のある○○\t障害者\t",
      "5\tneed to (do)\t(…する)必要がある\tしなければならない\t",
      "6\t-\t読み方\t読みかた\t",
      "7\tPerceivable\t\t知覚可能\tママで",
      "8\tname\t名前(name)\t識別名\t",
      "9\tbrowser\tブラウザ\tブラウザー\t",
      "10\taccessibility\tアクセシビリティ\t\t",
    ].join("\n"),
  ),
);

const check = (source: string, target: string): string[] =>
  checkTerms(glossary, source, target).map(
    (c) =>
      `${c.entry.ja.split("\n")[0]}:${c.status}${c.found.length > 0 ? `(${c.found.join(",")})` : ""}`,
  );

describe("expectedForms", () => {
  it("任意の語の場所と、先頭の補足を除く", () => {
    expect(expectedForms("障害のある○○")).toEqual(["障害のある"]);
    expect(expectedForms("(…する)必要がある")).toEqual(["必要がある"]);
    expect(expectedForms("及び\nかつ")).toEqual(["及び", "かつ"]);
    expect(expectedForms("名前 (name)")).toEqual(["名前(name)"]);
  });
});

describe("checkTerms", () => {
  it("訳語があれば ok、なければ missing", () => {
    expect(
      check(
        "<p>The author and the user.</p>",
        "<p>コンテンツ制作者及び利用者。</p>",
      ),
    ).toEqual(["コンテンツ制作者:ok", "及び:ok", "利用者:ok"]);
    expect(check("The user.", "使う人。")).toEqual(["利用者:missing"]);
  });

  it("複数の訳語は、どれか 1 つあればよい", () => {
    expect(check("A and B", "A かつ B")).toEqual(["及び:ok"]);
  });

  it("使わない訳語があれば ng。正しい訳語の一部として現れる分は数えない", () => {
    expect(check("The author.", "コンテンツ制作者。")).toEqual([
      "コンテンツ制作者:ok",
    ]);
    expect(check("The author.", "制作者。")).toEqual([
      "コンテンツ制作者:ng(制作者)",
    ]);
    expect(check("The user and the author.", "ユーザーおよび著者。")).toEqual([
      "利用者:ng(ユーザー)",
      "及び:ng(および)",
      "コンテンツ制作者:ng(著者)",
    ]);
  });

  it("空白とタグの違いは無視する", () => {
    expect(check("The name.", "<b>名前</b> (name)。")).toEqual([
      "名前(name):ok",
    ]);
  });

  it("任意の語と補足のある用語も確かめる", () => {
    expect(
      check(
        "Users with disabilities need to read.",
        "障害のある利用者は読む必要がある。",
      ),
    ).toEqual([
      // users は「*** with disabilities」に含まれるので、単独の user としては数えない
      "障害のある○○:ok",
      "(…する)必要がある:ok",
    ]);
  });

  it("訳語が決まっていない用語は open", () => {
    expect(check("Perceivable", "知覚可能")).toEqual([":open"]);
  });

  it("日本語の書き方の決まりは、使わない訳語があるときだけ出す", () => {
    expect(check("How to read.", "読みかた。")).toEqual([
      "読み方:ng(読みかた)",
    ]);
    expect(check("How to read.", "読み方。")).toEqual([]);
  });
});

describe("analyzeLine", () => {
  const cut = (
    text: string,
    marks: { start: number; end: number; status: string }[],
  ): string[] => marks.map((m) => `${text.slice(m.start, m.end)}:${m.status}`);

  it("原文と訳文の、用語に当たる範囲を返す", () => {
    const source = '<p class="user">The author and the Users.</p>';
    const target = "<p>コンテンツ<b>制作者</b>とユーザー。</p>";
    const result = analyzeLine(glossary, source, target);
    expect(cut(source, result.sourceMarks)).toEqual([
      "author:ok",
      "and:missing",
      "Users:ng",
    ]);
    expect(cut(target, result.targetMarks)).toEqual([
      "コンテンツ<b>制作者:ok",
      "ユーザー:ng",
    ]);
  });

  it("訳文のない行は、原文の用語の場所だけを返す", () => {
    const result = analyzeLine(glossary, "The user.", null);
    expect(cut("The user.", result.sourceMarks)).toEqual(["user:plain"]);
    expect(result.targetMarks).toEqual([]);
  });
});

describe("同じ箇所を二重に指摘しない", () => {
  const ui = createGlossary(
    parseGlossary(
      [
        "ほうほう\t英語\t対応する日本語\t日本語のNG例（現訳）\t備考",
        '1\tuser\t利用者\t"ユーザ\nユーザー"\t',
        "2\tuser interface\tユーザインタフェース\tユーザーインタフェース\t",
        "3\tinterface\tインタフェース\tインターフェース\t",
        "4\tauthor\tコンテンツ制作者\t制作者\t",
      ].join("\n"),
    ),
  );
  const run = (source: string, target: string): string[] =>
    checkTerms(ui, source, target).map(
      (c) =>
        `${c.entry.en}:${c.status}${c.found.length > 0 ? `(${c.found.join(",")})` : ""}`,
    );

  it("表記の揺れた訳語は、その用語の指摘にまとめ、別の用語の使わない訳語としては拾わない", () => {
    expect(
      run(
        "any user interface component for users",
        "すべてのユーザインターフェイスコンポーネントを利用者に",
      ),
    ).toEqual(["user interface:ng(ユーザインターフェイス)", "user:ok"]);
  });

  it("使わない訳語として登録された形も、長い用語の指摘にまとめる", () => {
    expect(
      run("a user interface for users", "ユーザーインタフェースを利用者に"),
    ).toEqual(["user interface:ng(ユーザーインタフェース)", "user:ok"]);
  });

  it("別の場所にある使わない訳語は、今までどおり指摘する", () => {
    expect(
      run("a user interface for users", "ユーザインタフェースをユーザーに"),
    ).toEqual(["user interface:ok", "user:ng(ユーザー)"]);
  });

  it("かけ離れた語や、短い訳語は、表記の揺れとして拾わない", () => {
    expect(run("a user interface", "画面の部品")).toEqual([
      "user interface:missing",
    ]);
    expect(run("the user", "利用料")).toEqual(["user:missing"]);
  });
});

describe("fixTarget", () => {
  const fix = (source: string, target: string): (string | null)[] =>
    checkTerms(glossary, source, target)
      .filter((c) => c.status === "ng")
      .map((c) => fixTarget(target, c));

  it("使わない訳語を、用語集の訳語に置き換える（字下げとタグはそのまま）", () => {
    expect(fix("The user.", "    <p>ユーザーと <b>ユーザー</b>。</p>")).toEqual(
      ["    <p>利用者と <b>利用者</b>。</p>"],
    );
  });

  it("訳語が複数ある用語、任意の語や補足を含む用語は置き換えない", () => {
    expect(fix("A and B", "A および B")).toEqual([null]);
    expect(fix("people with disabilities", "障害者")).toEqual([null]);
    expect(fix("You need to go.", "しなければならない")).toEqual([null]);
  });

  it("範囲がタグをまたぐときは置き換えない", () => {
    expect(fix("The author.", "<b>制</b>作者。")).toEqual([null]);
    expect(fix("The user.", "ユー&lt;b&gt;ザーは")).toEqual([null]);
  });

  it("正しい訳語を含む使わない訳語（ブラウザ に対する ブラウザー）も見つけて直す", () => {
    expect(fix("Open the browser.", "ブラウザーを開く。")).toEqual([
      "ブラウザを開く。",
    ]);
  });

  it("表記の揺れは、訳語と同じ長さの範囲を置き換え、末尾の字を残さない", () => {
    expect(fix("accessibility", "アクセシビリチの向上")).toEqual([
      "アクセシビリティの向上",
    ]);
    expect(fix("accessibility", "アクセシビリテイが高い")).toEqual([
      "アクセシビリティが高い",
    ]);
  });
});

describe("コード例として書かれたタグ", () => {
  it("&lt; … &gt; の中の語は、用語として拾わない", () => {
    const source =
      "<pre><code>&lt;a role=&quot;menuitem&quot;&gt;Assistive tech users perceive this.&lt;/a&gt;";
    const target =
      "<pre><code>&lt;a role=&quot;menuitem&quot;&gt;支援技術の利用者は知覚します。&lt;/a&gt;";
    const { checks, sourceMarks } = analyzeLine(glossary, source, target);
    expect(checks.map((c) => c.entry.en)).not.toContain("role");
    expect(sourceMarks.every((m) => m.start > source.indexOf("&gt;"))).toBe(
      true,
    );
  });

  it("本文の不等号（a < b … c > d）は、タグとして扱わない", () => {
    expect(check("The user.", "a < b のユーザーは c > d")).toEqual([
      "利用者:ng(ユーザー)",
    ]);
  });

  it("タグの外の語は、今までどおり拾う", () => {
    const { checks } = analyzeLine(
      glossary,
      "&lt;a&gt;The user.&lt;/a&gt;",
      "&lt;a&gt;利用者。&lt;/a&gt;",
    );
    expect(checks.map((c) => `${c.entry.en}:${c.status}`)).toEqual(["user:ok"]);
  });
});
