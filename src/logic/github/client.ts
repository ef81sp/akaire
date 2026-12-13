import { decodeBase64 } from "../base64";

export class GitHubError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "GitHubError";
    this.status = status;
  }
}

export interface RateLimit {
  remaining: number;
  /** 回数が戻る時刻（UNIX 秒） */
  reset: number;
}

export interface RepoFile {
  text: string;
  /** blob の sha */
  sha: string;
}

export interface Pull {
  number: number;
  title: string;
  author: string;
  headSha: string;
  /** head のあるリポジトリ（fork のことがある） */
  headRepo: string;
  headRef: string;
}

export interface PullFile {
  path: string;
  status: string;
  /** 大きすぎる差分では GitHub が patch を返さない */
  patch: string | null;
}

export interface PullComment {
  id: number;
  path: string;
  /** 変更後のファイルの行番号。古くなったコメントは null */
  line: number | null;
  author: string;
  body: string;
}

export interface ReviewComment {
  path: string;
  line: number;
  body: string;
}

export type ReviewEvent = "COMMENT" | "APPROVE" | "REQUEST_CHANGES";

export interface GitHubOptions {
  token?: string;
  fetch?: typeof fetch;
  onRateLimit?: (rate: RateLimit) => void;
}

const API = "https://api.github.com";
const RAW = "https://raw.githubusercontent.com";
const PER_PAGE = 100;
// PR の変更ファイルは GitHub が 3,000 件までしか返さない。そこまでは読む
const MAX_PAGES = 30;
const MAX_DETAIL = 300;

/** パスを URL に入れる形にする。上の階層を指す区切り（. と ..）は受け付けない */
function encodePath(path: string): string {
  const parts = path.split("/");
  if (parts.some((part) => part === "." || part === "..")) {
    throw new GitHubError(0, `パスが正しくない: ${path}`);
  }
  return parts.map(encodeURIComponent).join("/");
}

const REPO = /^[\w.-]+\/[\w.-]+$/;

/** owner/repo の形だけを通す。URL の別の場所を指す値（../.. など）を API のパスに入れない */
function checkRepo(repo: string): string {
  if (!REPO.test(repo) || repo.split("/").some((part) => /^\.+$/.test(part))) {
    throw new GitHubError(0, `リポジトリの指定が正しくない: ${repo}`);
  }
  return repo;
}

// GitHub の応答のうち、このアプリが読む欄だけの型
interface ApiPull {
  number: number;
  title: string;
  user: { login: string } | null;
  head: { sha: string; ref: string; repo: { full_name: string } | null };
}

export type GitHub = ReturnType<typeof createGitHub>;

// oxlint-disable-next-line typescript/explicit-module-boundary-types, typescript/explicit-function-return-type -- 戻り値の型は実装から導き、GitHub 型として公開する
export function createGitHub(options: GitHubOptions = {}) {
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);

  async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }
    if (init.body) {
      headers["Content-Type"] = "application/json";
    }
    const response = await doFetch(`${API}${path}`, { ...init, headers });
    const remaining = response.headers.get("x-ratelimit-remaining");
    const reset = response.headers.get("x-ratelimit-reset");
    if (remaining !== null && reset !== null) {
      options.onRateLimit?.({
        remaining: Number(remaining),
        reset: Number(reset),
      });
    }
    if (!response.ok && remaining === "0" && reset !== null) {
      const minutes = Math.max(
        1,
        Math.ceil((Number(reset) * 1000 - Date.now()) / 60_000),
      );
      throw new GitHubError(
        response.status,
        `API の回数の上限に達した。約 ${minutes} 分後に戻る${options.token ? "" : "（設定でトークンを入れると 1 時間に 5,000 回になる）"}`,
      );
    }
    if (!response.ok) {
      const detail = (await response.json().catch(() => null)) as {
        message?: string;
        errors?: unknown[];
      } | null;
      // fine-grained PAT が、対象のリポジトリか操作を許されていない
      if (
        response.status === 403 &&
        detail?.message?.includes("not accessible by personal access token")
      ) {
        throw new GitHubError(
          403,
          "トークンの権限不足（組織の承認待ち、Resource owner、Pull requests: Read and write を確認）",
        );
      }
      const extra = detail?.errors
        ? ` ${JSON.stringify(detail.errors).slice(0, MAX_DETAIL)}`
        : "";
      throw new GitHubError(
        response.status,
        `${detail?.message ?? response.statusText}${extra}`,
      );
    }
    return (await response.json()) as T;
  }

  async function paged<T>(path: string): Promise<T[]> {
    const all: T[] = [];
    const sep = path.includes("?") ? "&" : "?";
    for (let page = 1; page <= MAX_PAGES; page++) {
      // oxlint-disable-next-line no-await-in-loop -- 次のページがあるかは前のページを見ないと分からない
      const items = await api<T[]>(
        `${path}${sep}per_page=${PER_PAGE}&page=${page}`,
      );
      all.push(...items);
      if (items.length < PER_PAGE) {
        break;
      }
    }
    return all;
  }

  const toPull = (p: ApiPull): Pull => ({
    number: p.number,
    title: p.title,
    author: p.user?.login ?? "",
    headSha: p.head.sha,
    headRepo: p.head.repo?.full_name ?? "",
    headRef: p.head.ref,
  });

  return {
    async getFile(repo: string, path: string, ref: string): Promise<RepoFile> {
      const data = await api<{
        content: string;
        encoding: string;
        sha: string;
      }>(
        `/repos/${checkRepo(repo)}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`,
      );
      // 1MB を超えるファイルは中身が空で返る。空のファイルとして表示すると、中身を見ないまま承認できてしまう
      if (data.encoding !== "base64") {
        throw new GitHubError(
          0,
          "ファイルが大きすぎて内容を取得できない（1MB まで）",
        );
      }
      return { text: decodeBase64(data.content), sha: data.sha };
    },

    /**
     * 公開リポジトリのファイルを raw.githubusercontent.com から取る。
     * API の回数を使わない。見つからなければ null。
     */
    async getRaw(
      repo: string,
      ref: string,
      path: string,
    ): Promise<string | null> {
      const response = await doFetch(
        `${RAW}/${checkRepo(repo)}/${encodeURIComponent(ref)}/${encodePath(path)}`,
      );
      if (response.status === 404) {
        return null;
      }
      if (!response.ok) {
        throw new GitHubError(response.status, response.statusText);
      }
      return response.text();
    },

    async listPulls(repo: string): Promise<Pull[]> {
      const pulls = await paged<ApiPull>(
        `/repos/${checkRepo(repo)}/pulls?state=open`,
      );
      return pulls.map(toPull);
    },

    async listPullFiles(repo: string, number: number): Promise<PullFile[]> {
      const files = await paged<{
        filename: string;
        status: string;
        patch?: string;
      }>(`/repos/${checkRepo(repo)}/pulls/${number}/files`);
      return files.map((f) => ({
        path: f.filename,
        status: f.status,
        patch: f.patch ?? null,
      }));
    },

    async listPullComments(
      repo: string,
      number: number,
    ): Promise<PullComment[]> {
      const comments = await paged<{
        id: number;
        path: string;
        line: number | null;
        side?: string;
        user: { login: string } | null;
        body: string;
      }>(`/repos/${checkRepo(repo)}/pulls/${number}/comments`);
      // 削除された行（LEFT）に付いたコメントは、訳文の同じ番号の行とは別の行なので除く
      return comments
        .filter((c) => c.side !== "LEFT")
        .map((c) => ({
          id: c.id,
          path: c.path,
          line: c.line,
          author: c.user?.login ?? "",
          body: c.body,
        }));
    },

    /** 行コメントをまとめて 1 件のレビューとして送る */
    async createReview(
      repo: string,
      number: number,
      review: {
        commitId: string;
        event: ReviewEvent;
        body: string;
        comments: ReviewComment[];
      },
    ): Promise<{ url: string }> {
      const data = await api<{ html_url: string }>(
        `/repos/${checkRepo(repo)}/pulls/${number}/reviews`,
        {
          method: "POST",
          body: JSON.stringify({
            commit_id: review.commitId,
            event: review.event,
            body: review.body,
            comments: review.comments.map((c) => ({
              path: c.path,
              line: c.line,
              side: "RIGHT",
              body: c.body,
            })),
          }),
        },
      );
      return { url: data.html_url };
    },
  };
}
