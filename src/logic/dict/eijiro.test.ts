// 見本の行はすべてこのテスト用に作成したもので、英辞郎のデータの写しではない
import {
  bucketOf,
  createEijiro,
  eijiroKey,
  importEijiro,
  linesOf,
  parseEijiroLine,
  type BucketStore,
} from "./eijiro";

function memoryStore(): BucketStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    putMany(records) {
      for (const [k, v] of records) {
        data.set(k, v);
      }
      return Promise.resolve();
    },
    valuesWithPrefix(prefix) {
      return Promise.resolve(
        [...data].filter(([k]) => k.startsWith(prefix)).map(([, v]) => v),
      );
    },
    clear() {
      data.clear();
      return Promise.resolve();
    },
  };
}

async function* from(lines: string[]): AsyncGenerator<string> {
  yield* lines;
}

describe("parseEijiroLine", () => {
  it("品詞つきの行を読む", () => {
    expect(
      parseEijiroLine("■abandon  {他動-1} : 〔試験用の訳語〕やめる"),
    ).toEqual({
      head: "abandon",
      pos: "他動-1",
      body: "〔試験用の訳語〕やめる",
    });
  });

  it("品詞のない行と、見出し語に記号を含む行を読む", () => {
    expect(parseEijiroLine("■sample phrase : 試験用の句")).toEqual({
      head: "sample phrase",
      pos: "",
      body: "試験用の句",
    });
    expect(
      parseEijiroLine('■"quoted" heading : 引用符つきの見出し語')?.head,
    ).toBe('"quoted" heading');
  });

  it("形式の違う行は null", () => {
    expect(parseEijiroLine("")).toBeNull();
    expect(parseEijiroLine("no marker : x")).toBeNull();
  });
});

describe("eijiroKey", () => {
  it("小文字にし、~ を除いて空白を詰める", () => {
    expect(eijiroKey("Take ~ into account")).toBe("take into account");
    expect(eijiroKey("take ～ into  account")).toBe("take into account");
  });
});

describe("bucketOf", () => {
  it("同じ鍵は同じ桶、4 桁の文字列", () => {
    expect(bucketOf("abandon")).toBe(bucketOf("abandon"));
    expect(bucketOf("abandon")).toMatch(/^\d{4}$/);
    expect(Number(bucketOf("zebra"))).toBeLessThan(4096);
  });

  it("2 語以上は先頭の 2 語で決まる", () => {
    expect(bucketOf("take into account")).toBe(bucketOf("take into custody"));
    expect(bucketOf("take into")).toBe(bucketOf("take into account"));
  });
});

describe("linesOf", () => {
  it("塊の境目をまたぐ行と CRLF を扱う", async () => {
    const stream = new ReadableStream<string>({
      start(controller) {
        for (const chunk of ["ab\r\nc", "d\ne", "f"]) {
          controller.enqueue(chunk);
        }
        controller.close();
      },
    });
    const lines: string[] = [];
    for await (const line of linesOf(stream)) {
      lines.push(line);
    }
    expect(lines).toEqual(["ab", "cd", "ef"]);
  });
});

describe("importEijiro / createEijiro", () => {
  const lines = [
    "■take  {他動-1} : 〔試験用〕～を取る",
    "■take  {名-1} : 取ること",
    "■Take : テイク◆人名",
    "■take ~ into account : ～を考慮に入れる",
    "■account  {名-1} : 計算",
    "壊れた行",
  ];

  it("取り込んだ項目を見出し語ごとにまとめて引ける", async () => {
    const store = memoryStore();
    expect(await importEijiro(from(lines), store)).toBe(5);
    const eijiro = createEijiro(store);

    expect(await eijiro.lookup("take")).toEqual([
      {
        head: "take",
        senses: [
          { pos: "他動-1", body: "〔試験用〕～を取る" },
          { pos: "名-1", body: "取ること" },
        ],
      },
      { head: "Take", senses: [{ pos: "", body: "テイク◆人名" }] },
    ]);
    expect((await eijiro.lookup("Take into account"))[0].head).toBe(
      "take ~ into account",
    );
    expect(await eijiro.lookup("nothing")).toEqual([]);
  });

  it("2 語以上の語句で始まる、より長い見出し語を引ける", async () => {
    const store = memoryStore();
    await importEijiro(
      from([
        "■take into account sample one : 試験用の句 1",
        "■take into account sample two : 試験用の句 2",
        "■take into custody : 試験用の句 3",
        "■take : 取る",
      ]),
      store,
    );
    const eijiro = createEijiro(store);
    const heads = (await eijiro.startingWith("Take into account", 10)).map(
      (e) => e.head,
    );
    expect(heads).toEqual([
      "take into account sample one",
      "take into account sample two",
    ]);
    expect(await eijiro.startingWith("take into account", 1)).toHaveLength(1);
    expect(await eijiro.startingWith("take", 10)).toEqual([]);
  });

  it("同じ桶は一度しか読まず、invalidate すると読み直す", async () => {
    const store = memoryStore();
    await importEijiro(from(lines), store);
    let reads = 0;
    const counting: BucketStore = {
      ...store,
      valuesWithPrefix(prefix) {
        reads++;
        return store.valuesWithPrefix(prefix);
      },
    };
    const eijiro = createEijiro(counting);
    await eijiro.lookup("take");
    await eijiro.lookup("take");
    expect(reads).toBe(1);
    eijiro.invalidate();
    await eijiro.lookup("take");
    expect(reads).toBe(2);
  });

  it("取り込み直すと前の内容を消す", async () => {
    const store = memoryStore();
    await importEijiro(from(lines), store);
    await importEijiro(from(["■only : 唯一の"]), store);
    const eijiro = createEijiro(store);
    expect(await eijiro.lookup("take")).toEqual([]);
    expect(await eijiro.lookup("only")).toHaveLength(1);
  });
});
