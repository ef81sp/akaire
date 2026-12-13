/**
 * 英辞郎のテキストデータ（1 行 1 項目、「■見出し語  {品詞} : 訳語」）の取り込みと検索。
 *
 * 約 258 万行あり、すべてをメモリに載せると iPad では重い。
 * 見出し語のハッシュで 4096 個の桶に分け、桶ごとの文字列を保存領域に置く。
 * 引くときは 1 つの桶（数十 KB）だけを読む。
 * 取り込みは一定の行数ごとに書き出すので、桶は「桶番号:回」の鍵で複数の断片になる。
 */
export interface EijiroSense {
  pos: string;
  body: string;
}

export interface EijiroEntry {
  head: string;
  senses: EijiroSense[];
}

/** 桶の断片を置く保存領域。鍵は辞書順に並ぶ文字列 */
export interface BucketStore {
  putMany(records: [key: string, value: string][]): Promise<void>;
  /** prefix で始まる鍵の値をすべて返す */
  valuesWithPrefix(prefix: string): Promise<string[]>;
  clear(): Promise<void>;
}

const LINE = /^■(.+?)(?: {2}\{([^}]*)\})? : (.*)$/;
const MAX_LINE = 20_000;
const BUCKETS = 4096;
const FLUSH_LINES = 200_000;
const FIELD = "\t";
const BUCKET_CACHE = 256;

export function parseEijiroLine(
  line: string,
): { head: string; pos: string; body: string } | null {
  // 見出し語の行は短い。極端に長い行は読まない（読み取りに時間が掛かる）
  const match = line.length > MAX_LINE ? null : LINE.exec(line);
  return match ? { head: match[1], pos: match[2] ?? "", body: match[3] } : null;
}

/** 引くときの鍵。小文字にし、「take ~ into account」の ~ を除く */
export function eijiroKey(head: string): string {
  return head.toLowerCase().replace(/[~～]/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * 桶番号（4 桁の文字列）。2 語以上の見出し語は先頭の 2 語で桶を決める。
 * 「take into account」で始まる見出し語が同じ桶に集まり、前方一致でも引ける。
 */
export function bucketOf(key: string): string {
  const [first, second] = key.split(" ");
  const basis = second === undefined ? first : `${first} ${second}`;
  // FNV-1a
  let hash = 0x811c9dc5;
  for (let i = 0; i < basis.length; i++) {
    // oxlint-disable-next-line no-bitwise -- ハッシュ計算
    hash = Math.imul(hash ^ basis.charCodeAt(i), 0x01000193);
  }
  // oxlint-disable-next-line no-bitwise -- 符号なしにする
  return ((hash >>> 0) % BUCKETS).toString().padStart(4, "0");
}

/** 文字列の流れを行に分ける（CRLF と LF の両方） */
export async function* linesOf(
  stream: ReadableStream<string>,
): AsyncGenerator<string> {
  const reader = stream.getReader();
  let rest = "";
  for (;;) {
    // oxlint-disable-next-line no-await-in-loop -- 流れを順に読む
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    const parts = (rest + value).split("\n");
    rest = parts.pop() ?? "";
    for (const part of parts) {
      yield part.endsWith("\r") ? part.slice(0, -1) : part;
    }
  }
  if (rest !== "") {
    yield rest;
  }
}

/** 行を読み、桶に分けて保存する。読めた項目の数を返す */
export async function importEijiro(
  lines: AsyncIterable<string>,
  store: BucketStore,
  onProgress: (entries: number) => void = () => undefined,
): Promise<number> {
  await store.clear();
  let pending = new Map<string, string[]>();
  let entries = 0;
  let round = 0;

  const flush = async (): Promise<void> => {
    const records: [string, string][] = [...pending].map(([bucket, rows]) => [
      `${bucket}:${round.toString().padStart(4, "0")}`,
      rows.join("\n"),
    ]);
    pending = new Map();
    round++;
    await store.putMany(records);
    onProgress(entries);
  };

  for await (const line of lines) {
    const parsed = parseEijiroLine(line);
    if (parsed) {
      const key = eijiroKey(parsed.head);
      const bucket = bucketOf(key);
      const row = [key, parsed.head, parsed.pos, parsed.body].join(FIELD);
      const rows = pending.get(bucket);
      if (rows) {
        rows.push(row);
      } else {
        pending.set(bucket, [row]);
      }
      entries++;
      if (entries % FLUSH_LINES === 0) {
        // oxlint-disable-next-line no-await-in-loop -- メモリを空けてから次を読む
        await flush();
      }
    }
  }
  if (pending.size > 0) {
    await flush();
  }
  return entries;
}

export interface Eijiro {
  /** 鍵（小文字の見出し語）が一致する項目を、見出し語ごとにまとめて返す */
  lookup(key: string): Promise<EijiroEntry[]>;
  /** 2 語以上の語句で始まる、より長い見出し語を limit 件まで返す */
  startingWith(phrase: string, limit: number): Promise<EijiroEntry[]>;
  /** 取り込み直したあとに、覚えている桶を捨てる */
  invalidate(): void;
}

export function createEijiro(store: BucketStore): Eijiro {
  // 1 行の語をまとめて引くと同じ桶を何度も読むので、直近の桶を覚えておく
  const loaded = new Map<string, Promise<string[]>>();

  function bucket(id: string): Promise<string[]> {
    const hit = loaded.get(id);
    if (hit) {
      return hit;
    }
    const chunks = store.valuesWithPrefix(`${id}:`);
    loaded.set(id, chunks);
    if (loaded.size > BUCKET_CACHE) {
      const [oldest] = loaded.keys();
      loaded.delete(oldest);
    }
    return chunks;
  }

  async function collect(
    key: string,
    matches: (row: string) => boolean,
    limit: number,
  ): Promise<EijiroEntry[]> {
    const chunks = await bucket(bucketOf(key));
    const byHead = new Map<string, EijiroEntry>();
    for (const chunk of chunks) {
      for (const row of chunk.split("\n")) {
        if (matches(row)) {
          const [, head, pos, body] = row.split(FIELD);
          const entry = byHead.get(head) ?? { head, senses: [] };
          if (entry.senses.length === 0 && byHead.size >= limit) {
            return [...byHead.values()];
          }
          entry.senses.push({ pos, body });
          byHead.set(head, entry);
        }
      }
    }
    return [...byHead.values()];
  }

  return {
    lookup(key) {
      const wanted = eijiroKey(key);
      if (wanted === "") {
        return Promise.resolve([]);
      }
      const exact = wanted + FIELD;
      return collect(wanted, (row) => row.startsWith(exact), Infinity);
    },
    startingWith(phrase, limit) {
      const wanted = eijiroKey(phrase);
      if (!wanted.includes(" ")) {
        return Promise.resolve([]);
      }
      const longer = `${wanted} `;
      return collect(wanted, (row) => row.startsWith(longer), limit);
    },
    invalidate() {
      loaded.clear();
    },
  };
}
