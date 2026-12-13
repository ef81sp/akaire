import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";

import type {
  Pull,
  PullComment,
  PullFile,
  RepoFile,
  ReviewComment,
  ReviewEvent,
} from "@/logic/github/client";

import { alignLines, type AlignedRow } from "@/logic/diff/alignLines";
import { kvGet, kvSet } from "@/logic/kv";
import { rightLinesInPatch } from "@/logic/patch";
import { parseSourceRevision } from "@/logic/revision";
import { suggestionBody } from "@/logic/suggestion";

import { useApi } from "./api";
import { useSettings } from "./settings";

export interface FileEntry {
  path: string;
  /** 行コメントを付けられる行（1 始まり）。null は制限が分からない */
  commentable: Set<number> | null;
}

export interface OpenFile {
  path: string;
  /** この内容を取った PR の head。下書きの行番号が有効かを決める */
  base: string;
  target: string[];
  source: string[];
  sourceLabel: string;
  sourceNote: string;
  rows: AlignedRow[];
}

interface Draft {
  base: string;
  /** 訳文の行の添字（0 始まり）→ 書き換えた行（suggestion になる） */
  edits: Record<number, string>;
  /** 訳文の行の添字 → コメントの本文 */
  notes: Record<number, string>;
}

/** 次に開いたときに元の画面へ戻すための控え */
interface Session {
  pull: Pull | null;
  path: string | null;
}

const DRAFTS_KEY = "akaire:drafts";
const CURSORS_KEY = "akaire:cursors";
const SESSION_KEY = "akaire:session";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** 端末に残した値を読む。壊れているか、オブジェクトでなければ空として扱う */
function loadRecord(key: string): Record<string, unknown> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    return isRecord(saved) ? saved : {};
  } catch {
    return {};
  }
}

const isStrings = (value: unknown): value is Record<number, string> =>
  isRecord(value) && Object.values(value).every((v) => typeof v === "string");

const isDraft = (value: unknown): value is Draft =>
  isRecord(value) &&
  typeof value.base === "string" &&
  isStrings(value.edits) &&
  isStrings(value.notes);

function loadDrafts(): Record<string, Draft> {
  return Object.fromEntries(
    Object.entries(loadRecord(DRAFTS_KEY)).filter(
      (entry): entry is [string, Draft] => isDraft(entry[1]),
    ),
  );
}

function loadSession(): Session {
  const saved = loadRecord(SESSION_KEY);
  const { pull } = saved;
  const valid =
    isRecord(pull) &&
    typeof pull.number === "number" &&
    typeof pull.headSha === "string";
  return {
    pull: valid ? (pull as unknown as Pull) : null,
    path: typeof saved.path === "string" ? saved.path : null,
  };
}

function loadCursors(): Record<string, number> {
  return Object.fromEntries(
    Object.entries(loadRecord(CURSORS_KEY)).filter(
      (entry): entry is [string, number] => Number.isInteger(entry[1]),
    ),
  );
}

/** ファイルの内容を行に分ける。末尾の改行 1 つは行の終わりなので、空の行を作らない */
const toLines = (text: string): string[] =>
  text.replace(/\r?\n$/, "").split(/\r?\n/);

function message(e: unknown): string {
  // fetch は、通信そのものができないと TypeError を投げる（文言はブラウザごとに違う英語）
  if (e instanceof TypeError) {
    return "ネットワークに接続できない";
  }
  return e instanceof Error ? e.message : String(e);
}

export const useWorkspace = defineStore("workspace", () => {
  const api = useApi();
  const { settings } = useSettings();

  const session = loadSession();

  const pulls = ref<Pull[]>([]);
  const pull = ref<Pull | null>(session.pull);
  const lastPath = ref<string | null>(session.path);
  const files = shallowRef<FileEntry[]>([]);
  const comments = shallowRef<PullComment[]>([]);
  const file = shallowRef<OpenFile | null>(null);
  const busy = ref("");
  const error = ref("");
  /** GitHub から取り直せず、端末の控えを表示している */
  const stale = ref(false);
  /** url は、GitHub の該当ページがあるときだけ入れる */
  const notice = ref<{ text: string; url: string } | null>(null);
  /** レビューを送っている最中。二重に送らないために見る */
  const sending = ref(false);

  /** 端末に保存する。容量の超過などで失敗したら、画面に知らせる */
  function save(key: string, value: unknown): void {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      error.value =
        "端末に保存できなかった。このまま閉じると、下書きが失われる";
    }
  }

  watch([pull, lastPath], () => {
    const next: Session = { pull: pull.value, path: lastPath.value };
    save(SESSION_KEY, next);
  });

  // 書きかけは端末に残し、アプリを閉じても消えないようにする
  const drafts = ref(loadDrafts());
  watch(drafts, (value) => save(DRAFTS_KEY, value), { deep: true });
  // 別のタブで下書きが変わったら取り込む。取り込まないと、あとで保存したタブが相手の分を消す
  window.addEventListener("storage", (event) => {
    if (event.key === DRAFTS_KEY) {
      drafts.value = loadDrafts();
    }
  });

  /** 注目している行（rows の添字）。一覧と 1 行表示で共有し、ファイルごとに覚える */
  const cursor = ref<number | null>(null);
  const cursors = loadCursors();
  watch(cursor, (index) => {
    const open = file.value;
    if (open && index !== null) {
      cursors[keyIn(scope.value, open.path)] = index;
      save(CURSORS_KEY, cursors);
    }
  });

  /** いま見ている PR を表す鍵。読み込みの途中で PR が変わったら結果を捨てるのにも使う */
  const scope = computed(
    () => `pr:${settings.repo}#${pull.value?.number ?? 0}`,
  );
  const keyIn = (scopeKey: string, path: string): string =>
    `${scopeKey}\n${path}`;
  const draftKey = (path: string): string => keyIn(scope.value, path);

  const draft = computed<Draft | null>(() =>
    file.value ? (drafts.value[draftKey(file.value.path)] ?? null) : null,
  );

  function ensureDraft(): Draft | null {
    const open = file.value;
    if (!open) {
      return null;
    }
    const key = draftKey(open.path);
    drafts.value[key] ??= { base: open.base, edits: {}, notes: {} };
    return drafts.value[key];
  }

  function prune(path: string): void {
    const key = draftKey(path);
    const d = drafts.value[key];
    if (
      d &&
      Object.keys(d.edits).length === 0 &&
      Object.keys(d.notes).length === 0
    ) {
      delete drafts.value[key];
    }
  }

  /**
   * いまの PR の、いまの head に対する下書き。ファイルごと。
   * head が変わる前の下書きは行番号がずれているので、数えないし送らない
   */
  const scopedDrafts = computed(() => {
    const prefix = `${scope.value}\n`;
    const head = pull.value?.headSha;
    return Object.entries(drafts.value)
      .filter(([key, d]) => key.startsWith(prefix) && d.base === head)
      .map(([key, d]) => ({ path: key.slice(prefix.length), draft: d }));
  });

  /** PR の head が変わる前の下書きを捨てる。捨てた件数を返す */
  function dropOutdatedDrafts(scopeKey: string, head: string): number {
    const prefix = `${scopeKey}\n`;
    let dropped = 0;
    for (const [key, d] of Object.entries(drafts.value)) {
      if (key.startsWith(prefix) && d.base !== head) {
        dropped += draftLines(d).length;
        delete drafts.value[key];
      }
    }
    return dropped;
  }

  const draftLines = (d: Draft): number[] =>
    [...new Set([...Object.keys(d.edits), ...Object.keys(d.notes)])]
      .map(Number)
      .filter((line) => Number.isInteger(line) && line >= 0)
      .sort((a, b) => a - b);

  /**
   * 行コメントを付けられる行か。GitHub は PR の差分に含まれる行にだけ受け付け、
   * 1 件でも外れているとレビュー全体を拒む。
   * 変更ファイルの一覧がまだ届いていないファイルは、分かるまで付けられないことにする
   */
  function commentableIn(path: string, line: number): boolean {
    const entry = files.value.find((f) => f.path === path);
    if (!entry) {
      return false;
    }
    return entry.commentable === null || entry.commentable.has(line + 1);
  }

  /** レビューとして送るコメントの一覧 */
  const reviewComments = computed<ReviewComment[]>(() =>
    scopedDrafts.value.flatMap(({ path, draft: d }) =>
      draftLines(d)
        .filter((line) => commentableIn(path, line))
        .map((line) => ({
          path,
          line: line + 1,
          body:
            line in d.edits
              ? suggestionBody(d.edits[line], d.notes[line])
              : d.notes[line],
        })),
    ),
  );

  /** まだ送っていないコメントの数（PR 全体）。送る内容と同じものを数える */
  const pendingCount = computed(() => reviewComments.value.length);

  const draftCountByPath = computed(() => {
    const counts = new Map<string, number>();
    for (const { path } of reviewComments.value) {
      counts.set(path, (counts.get(path) ?? 0) + 1);
    }
    return counts;
  });

  const commentsByLine = computed(() => {
    const byLine = new Map<number, PullComment[]>();
    for (const c of comments.value) {
      if (c.path === file.value?.path && c.line !== null) {
        byLine.set(c.line, [...(byLine.get(c.line) ?? []), c]);
      }
    }
    return byLine;
  });

  async function task<T>(
    label: string,
    run: () => Promise<T>,
  ): Promise<T | null> {
    busy.value = label;
    error.value = "";
    try {
      return await run();
    } catch (e) {
      error.value = `${label}に失敗: ${message(e)}`;
      return null;
    } finally {
      busy.value = "";
    }
  }

  /**
   * 端末に控えがあればすぐ表示し、そのあと GitHub から取り直して差し替える。
   * 取り直しに失敗しても（圏外など）、控えの表示は残る。
   */
  async function cached<T>(
    key: string,
    fetcher: () => Promise<T>,
    apply: (value: T) => void,
  ): Promise<void> {
    const hit = await kvGet(key);
    if (hit !== undefined) {
      try {
        apply(JSON.parse(hit) as T);
      } catch {
        // 壊れた控えは無視して取り直す
      }
    }
    try {
      const fresh = await fetcher();
      stale.value = false;
      apply(fresh);
      await kvSet(key, JSON.stringify(fresh));
    } catch (e) {
      if (hit === undefined) {
        throw e;
      }
      stale.value = true;
    }
  }

  async function loadFiles(): Promise<void> {
    const target = pull.value;
    const scopeKey = scope.value;
    if (!target) {
      return;
    }
    await task("PR の取得", () =>
      cached(
        `pull:${scopeKey}@${target.headSha}`,
        async () => {
          const [changed, existing] = await Promise.all([
            api.github.listPullFiles(settings.repo, target.number),
            api.github.listPullComments(settings.repo, target.number),
          ]);
          return { changed, existing };
        },
        (data: { changed: PullFile[]; existing: PullComment[] }) => {
          if (scope.value !== scopeKey) {
            return;
          }
          files.value = data.changed
            .filter((f) => f.status !== "removed")
            .map((f) => ({
              path: f.path,
              commentable: f.patch === null ? null : rightLinesInPatch(f.patch),
            }));
          comments.value = data.existing;
        },
      ),
    );
  }

  /** 原文の最新版。取れなければ、前に取った控えを使う（圏外でも開けるように） */
  async function latestSource(
    path: string,
  ): Promise<{ raw: string | null; failed: boolean }> {
    const key = `raw:${settings.upstream}@HEAD:${path}`;
    try {
      const raw = await api.github.getRaw(settings.upstream, "HEAD", path);
      if (raw !== null) {
        await kvSet(key, raw);
      }
      return { raw, failed: false };
    } catch {
      return { raw: (await kvGet(key)) ?? null, failed: true };
    }
  }

  async function loadSource(
    path: string,
    text: string,
  ): Promise<Pick<OpenFile, "source" | "sourceLabel" | "sourceNote">> {
    const revision = parseSourceRevision(text);
    /*
     * 原文は、設定した原文のリポジトリからだけ取る。訳文のコメントが別のリポジトリを指していても従わない。
     * 従うと、PR の作者が用意した「原文」と同じ行は差分なしとして隠れ、レビューから外せてしまう
     */
    const trusted =
      revision !== null &&
      revision.repo.toLowerCase() === settings.upstream.toLowerCase();
    const pinned =
      revision && trusted
        ? await api.rawAtSha(settings.upstream, revision.sha, path)
        : null;
    const latest =
      pinned === null ? await latestSource(path) : { raw: null, failed: false };
    const raw = pinned ?? latest.raw;
    const short = revision?.sha.slice(0, 7);
    const label =
      pinned === null
        ? `${settings.upstream}@HEAD`
        : `${settings.upstream}@${short}`;
    let note = "";
    if (latest.failed && raw === null) {
      note = "原文を取得できなかった";
    } else if (raw === null) {
      note = "原文に同じパスのファイルがない";
    } else if (latest.failed) {
      note = "原文を取得できなかったため、前に取得した最新版と比較している";
    } else if (!revision) {
      note = "翻訳元リビジョンの記載がないため、原文の最新版と比較している";
    } else if (!trusted) {
      note = `翻訳元リビジョンが原文のリポジトリ（${settings.upstream}）以外を指しているため、原文の最新版と比較している`;
    } else if (pinned === null) {
      note = `翻訳元リビジョン ${short} が ${settings.upstream} に存在しないため、原文の最新版と比較している`;
    }
    return {
      source: raw === null ? [] : toLines(raw),
      sourceLabel: label,
      sourceNote: note,
    };
  }

  /** いちばん新しい openFile の番号。遅れて届いた古い取得の結果を捨てるのに使う */
  let openTicket = 0;

  async function openFile(path: string): Promise<void> {
    const target = pull.value;
    const scopeKey = scope.value;
    if (!target) {
      return;
    }
    openTicket += 1;
    const ticket = openTicket;
    // 取得の途中で、PR、head、開くファイルのどれかが変わっていたら、この結果は古い
    const outdated = (): boolean =>
      ticket !== openTicket ||
      scope.value !== scopeKey ||
      pull.value?.headSha !== target.headSha;
    await task("ファイルの取得", async () => {
      // PR の head を指定した内容は変わらないので、控えがあれば取り直さない
      const key = `file:${scopeKey}@${target.headSha}:${path}`;
      let fetched: RepoFile | null = null;
      try {
        const hit = await kvGet(key);
        const saved: unknown = hit === undefined ? null : JSON.parse(hit);
        if (isRecord(saved) && typeof saved.text === "string") {
          fetched = saved as unknown as RepoFile;
        }
      } catch {
        // 壊れた控えは無視して取り直す
      }
      if (!fetched) {
        fetched = await api.github.getFile(
          target.headRepo || settings.repo,
          path,
          target.headSha,
        );
        await kvSet(key, JSON.stringify(fetched));
      }
      const source = await loadSource(path, fetched.text);
      if (outdated()) {
        return;
      }
      const lines = toLines(fetched.text);
      const rows = alignLines(source.source, lines);
      cursor.value = null;
      file.value = {
        path,
        base: target.headSha,
        target: lines,
        ...source,
        rows,
      };
      cursor.value = cursors[keyIn(scopeKey, path)] ?? null;
      // 開き終えてから覚える。開く途中で固まるファイルを、次の起動で開き直さないため
      lastPath.value = path;
    });
  }

  /** PR の変更ファイルを読み込み、前に開いていたファイルがあれば開き直す */
  async function enter(): Promise<void> {
    files.value = [];
    comments.value = [];
    file.value = null;
    const reopen = lastPath.value;
    await Promise.all([
      loadFiles(),
      reopen ? openFile(reopen) : Promise.resolve(),
    ]);
  }

  async function start(): Promise<void> {
    const { repo } = settings;
    await task("PR 一覧の取得", () =>
      cached(
        `pulls:${repo}`,
        () => api.github.listPulls(repo),
        (list) => {
          // 取得の途中で設定のリポジトリが変わっていたら、前のリポジトリの一覧は使わない
          if (settings.repo !== repo) {
            return;
          }
          pulls.value = list;
          // 選んでいた PR に push があれば、新しい head に合わせる
          const current = list.find((p) => p.number === pull.value?.number);
          if (current && current.headSha !== pull.value?.headSha) {
            pull.value = current;
          }
          if (current) {
            const dropped = dropOutdatedDrafts(scope.value, current.headSha);
            if (dropped > 0) {
              notice.value = {
                text: `PR が更新されて行番号が変わったため、下書き ${dropped} 件を破棄した`,
                url: "",
              };
            }
          }
        },
      ),
    );
    if (settings.repo === repo) {
      await enter();
    }
  }

  async function setPull(next: Pull): Promise<void> {
    if (next.number !== pull.value?.number) {
      lastPath.value = null;
    }
    pull.value = next;
    await enter();
  }

  /** 設定でリポジトリを変えたときに、前のリポジトリの選択を忘れる */
  function forget(): void {
    pull.value = null;
    lastPath.value = null;
    pulls.value = [];
  }

  /** 訳文の行を書き換える。元と同じに戻したら下書きから外す */
  function setEdit(line: number, text: string): void {
    const open = file.value;
    const d = ensureDraft();
    if (!open || !d) {
      return;
    }
    if (text === open.target[line]) {
      delete d.edits[line];
    } else {
      d.edits[line] = text;
    }
    prune(open.path);
  }

  function setNote(line: number, text: string): void {
    const open = file.value;
    const d = ensureDraft();
    if (!open || !d) {
      return;
    }
    if (text.trim() === "") {
      delete d.notes[line];
    } else {
      d.notes[line] = text;
    }
    prune(open.path);
  }

  /** 下書きの 1 行分（書き換えとコメント）を捨てる。開いていないファイルの下書きも捨てられる */
  function discardDraft(path: string, line: number): void {
    const d = drafts.value[draftKey(path)];
    if (d) {
      delete d.edits[line];
      delete d.notes[line];
      prune(path);
    }
  }

  /** ファイルを開き、訳文の行（0 始まり）へ移る。開けなければ何もしない */
  async function goTo(path: string, line: number): Promise<void> {
    if (file.value?.path !== path) {
      await openFile(path);
    }
    const open = file.value;
    if (open?.path !== path) {
      return;
    }
    const index = open.rows.findIndex((row) => row.target === line);
    if (index !== -1) {
      cursor.value = index;
    }
  }

  /** いま開いているファイルの行に、コメントや書き換えを付けられるか */
  function canEdit(line: number): boolean {
    const open = file.value;
    return (
      open !== null &&
      line >= 0 &&
      line < open.target.length &&
      commentableIn(open.path, line)
    );
  }

  async function submitReview(event: ReviewEvent, body: string): Promise<void> {
    const target = pull.value;
    const scopeKey = scope.value;
    if (!target || sending.value) {
      return;
    }
    // 送る内容と、送ったら消す下書きを、送る前に決める。応答を待つ間に PR を切り替えても取り違えない
    const outgoing = reviewComments.value;
    const sentKeys = scopedDrafts.value.map(({ path }) =>
      keyIn(scopeKey, path),
    );
    sending.value = true;
    try {
      const result = await task("レビューの送信", () =>
        api.github.createReview(settings.repo, target.number, {
          commitId: target.headSha,
          event,
          body,
          comments: outgoing,
        }),
      );
      if (!result) {
        return;
      }
      for (const key of sentKeys) {
        delete drafts.value[key];
      }
      notice.value = { text: "レビューを送信した", url: result.url };
      // 送信は済んでいる。コメントの取り直しに失敗しても、送信の失敗とは扱わない
      try {
        const latest = await api.github.listPullComments(
          settings.repo,
          target.number,
        );
        if (scope.value === scopeKey) {
          comments.value = latest;
        }
      } catch {
        // 次に PR を開いたときに取り直す
      }
    } finally {
      sending.value = false;
    }
  }

  return {
    pulls,
    pull,
    files,
    file,
    cursor,
    draft,
    busy,
    error,
    stale,
    notice,
    sending,
    pendingCount,
    draftCountByPath,
    comments,
    commentsByLine,
    reviewComments,
    start,
    setPull,
    forget,
    openFile,
    setEdit,
    setNote,
    canEdit,
    discardDraft,
    goTo,
    submitReview,
  };
});
