import { encodeBase64 } from "../base64";
import { GitHubError, createGitHub, type RateLimit } from "./client";

interface Call {
  url: string;
  init: RequestInit | undefined;
}

function fakeFetch(
  responses: {
    status?: number;
    body: unknown;
    headers?: Record<string, string>;
  }[],
): { fetch: typeof globalThis.fetch; calls: Call[] } {
  const calls: Call[] = [];
  let i = 0;
  const fake = ((url: string, init?: RequestInit) => {
    calls.push({ url, init });
    const r = responses[Math.min(i++, responses.length - 1)];
    const body = typeof r.body === "string" ? r.body : JSON.stringify(r.body);
    return Promise.resolve(
      new Response(body, { status: r.status ?? 200, headers: r.headers }),
    );
  }) as typeof globalThis.fetch;
  return { fetch: fake, calls };
}

const headersOf = (call: Call): Record<string, string> =>
  call.init?.headers as Record<string, string>;

describe("createGitHub", () => {
  it("トークンがあれば Authorization を付け、なければ付けない", async () => {
    const a = fakeFetch([{ body: [] }]);
    await createGitHub({ token: "t0ken", fetch: a.fetch }).listPulls("o/r");
    expect(headersOf(a.calls[0]).Authorization).toBe("Bearer t0ken");

    const b = fakeFetch([{ body: [] }]);
    expect(await createGitHub({ fetch: b.fetch }).listPulls("o/r")).toEqual([]);
    expect(headersOf(b.calls[0]).Authorization).toBeUndefined();
  });

  it("残り回数を通知する", async () => {
    const rates: RateLimit[] = [];
    const { fetch } = fakeFetch([
      {
        body: [],
        headers: { "x-ratelimit-remaining": "58", "x-ratelimit-reset": "1700" },
      },
    ]);
    await createGitHub({
      fetch,
      onRateLimit: (r) => rates.push(r),
    }).listPulls("o/r");
    expect(rates).toEqual([{ remaining: 58, reset: 1700 }]);
  });

  it("失敗は状態コードとメッセージつきの GitHubError にする", async () => {
    const { fetch } = fakeFetch([
      { status: 409, body: { message: "does not match" } },
    ]);
    const error = await createGitHub({ fetch })
      .listPulls("o/r")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GitHubError);
    expect(error).toMatchObject({ status: 409, message: "does not match" });
  });

  it("トークンの権限が足りない失敗は、確認する点を日本語で伝える", async () => {
    const { fetch } = fakeFetch([
      {
        status: 403,
        body: { message: "Resource not accessible by personal access token" },
      },
    ]);
    const error = await createGitHub({ token: "t", fetch })
      .listPulls("o/r")
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      status: 403,
      message:
        "トークンの権限不足（組織の承認待ち、Resource owner、Pull requests: Read and write を確認）",
    });
  });

  it("回数の上限に達したら、戻るまでの時間を伝える", async () => {
    const reset = String(Math.floor(Date.now() / 1000) + 600);
    const { fetch } = fakeFetch([
      {
        status: 403,
        body: { message: "API rate limit exceeded" },
        headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": reset },
      },
    ]);
    const error = await createGitHub({ fetch })
      .listPulls("o/r")
      .catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 403 });
    expect((error as Error).message).toMatch(
      /上限に達した。約 10 分後.*トークン/,
    );
  });

  it("ファイルの中身を UTF-8 で読む", async () => {
    const { fetch, calls } = fakeFetch([
      {
        body: {
          content: encodeBase64("<p>訳</p>\n"),
          encoding: "base64",
          sha: "abc",
        },
      },
    ]);
    const file = await createGitHub({ fetch }).getFile(
      "o/r",
      "a b/c.html",
      "main",
    );
    expect(file).toEqual({ text: "<p>訳</p>\n", sha: "abc" });
    expect(calls[0].url).toBe(
      "https://api.github.com/repos/o/r/contents/a%20b/c.html?ref=main",
    );
  });

  it("中身が省かれた応答（1MB を超えるファイル）は、空のファイルとして扱わずに失敗させる", async () => {
    const { fetch } = fakeFetch([
      { body: { content: "", encoding: "none", sha: "abc" } },
    ]);
    await expect(
      createGitHub({ fetch }).getFile("o/r", "big.html", "main"),
    ).rejects.toThrow("大きすぎ");
  });

  it("owner/repo の形でないリポジトリや、上の階層を指すパスでは、リクエストを送らない", async () => {
    const { fetch, calls } = fakeFetch([]);
    const github = createGitHub({ fetch });
    await expect(github.listPulls("../..")).rejects.toThrow("リポジトリ");
    await expect(github.listPulls("o/r/extra")).rejects.toThrow("リポジトリ");
    await expect(github.getFile("o/r", "a/../b", "main")).rejects.toThrow(
      "パス",
    );
    expect(calls).toHaveLength(0);
  });

  it("raw の取得は API を通さず、404 は null", async () => {
    const { fetch, calls } = fakeFetch([{ status: 404, body: "Not Found" }]);
    expect(
      await createGitHub({ token: "t", fetch }).getRaw("o/r", "sha1", "a.html"),
    ).toBeNull();
    expect(calls[0].url).toBe(
      "https://raw.githubusercontent.com/o/r/sha1/a.html",
    );
    expect(calls[0].init).toBeUndefined();
  });

  it("100 件ちょうどなら次のページも取る", async () => {
    const full = Array.from({ length: 100 }, (_, i) => ({
      filename: `f${i}.html`,
      status: "modified",
    }));
    const { fetch, calls } = fakeFetch([
      { body: full },
      { body: [{ filename: "last.html", status: "added" }] },
    ]);
    const files = await createGitHub({ fetch }).listPullFiles("o/r", 7);
    expect(files).toHaveLength(101);
    expect(calls.map((c) => c.url.split("?")[1])).toEqual([
      "per_page=100&page=1",
      "per_page=100&page=2",
    ]);
  });

  it("PR と変更ファイルを読みやすい形にする", async () => {
    const pulls = fakeFetch([
      {
        body: [
          {
            number: 7,
            title: "訳",
            user: { login: "alice" },
            head: { sha: "h", ref: "ja", repo: { full_name: "alice/r" } },
          },
        ],
      },
    ]);
    expect(await createGitHub({ fetch: pulls.fetch }).listPulls("o/r")).toEqual(
      [
        {
          number: 7,
          title: "訳",
          author: "alice",
          headSha: "h",
          headRepo: "alice/r",
          headRef: "ja",
        },
      ],
    );

    const files = fakeFetch([
      { body: [{ filename: "a.html", status: "modified" }] },
    ]);
    expect(
      await createGitHub({ fetch: files.fetch }).listPullFiles("o/r", 7),
    ).toEqual([{ path: "a.html", status: "modified", patch: null }]);
  });

  it("レビューは変更後の側の行コメントとしてまとめて送る", async () => {
    const { fetch, calls } = fakeFetch([
      { body: { html_url: "https://review" } },
    ]);
    const result = await createGitHub({ token: "t", fetch }).createReview(
      "o/r",
      7,
      {
        commitId: "h",
        event: "COMMENT",
        body: "",
        comments: [{ path: "a.html", line: 12, body: "```suggestion\nx\n```" }],
      },
    );
    expect(result).toEqual({ url: "https://review" });
    expect(calls[0].url).toBe(
      "https://api.github.com/repos/o/r/pulls/7/reviews",
    );
    expect(JSON.parse(calls[0].init?.body as string)).toEqual({
      commit_id: "h",
      event: "COMMENT",
      body: "",
      comments: [
        {
          path: "a.html",
          line: 12,
          side: "RIGHT",
          body: "```suggestion\nx\n```",
        },
      ],
    });
  });
});
