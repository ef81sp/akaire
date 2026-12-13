import { defineStore } from "pinia";
import { computed, ref, shallowRef, watch } from "vue";

import {
  createEijiro,
  importEijiro,
  linesOf,
  type EijiroEntry,
} from "@/logic/dict/eijiro";
import { parseEjdict, type Dictionary } from "@/logic/dict/ejdict";
import {
  createGlossary,
  parseGlossary,
  type Glossary,
} from "@/logic/dict/glossary";
import { lineItems } from "@/logic/dict/lineWords";
import {
  candidateKeysAt,
  candidateKeysFor,
  createLookup,
  type LookupResult,
} from "@/logic/dict/lookup";
import {
  analyzeLine,
  checkTerms,
  type LineAnalysis,
  type TermCheck,
} from "@/logic/dict/termCheck";
import { eijiroStore, kvGet, kvSet, kvDelete } from "@/logic/kv";

import { useApi } from "./api";
import { useSettings } from "./settings";

const GLOSSARY_KEY = "glossary:tsv";
const IMPORTED = "この端末に取り込み済み";
const EIJIRO_KEY = "eijiro:meta";
/** 1 回の検索で英辞郎に問い合わせる鍵の上限 */
const MAX_EIJIRO_KEYS = 60;
/** 前方一致で出す見出し語の上限 */
const MAX_LONGER = 12;

export type DictResult =
  | LookupResult
  | { kind: "eijiro"; key: string; entry: EijiroEntry };

/** いま見ている行の語句を、あらかじめ引いた結果 */
export interface LineEntry {
  head: string;
  source: "eijiro" | "ejdict";
  senses: { pos: string; body: string }[];
}

/** 1 行について先に引いておく項目の上限 */
const MAX_LINE_ENTRIES = 24;

interface EijiroMeta {
  name: string;
  entries: number;
}

export const useDictionary = defineStore("dictionary", () => {
  const api = useApi();
  const { settings } = useSettings();

  // 数万語あるので、中身まで監視しない
  const dict = shallowRef<Dictionary | null>(null);
  const glossary = shallowRef<Glossary | null>(null);
  const eijiroMeta = ref<EijiroMeta | null>(null);
  const eijiro = createEijiro(eijiroStore);
  const status = ref({ dict: "読み込み中", glossary: "読み込み中" });
  /** 英辞郎の取り込みの進み具合（0〜1）。取り込み中でなければ null */
  const importing = ref<number | null>(null);

  const query = ref("");
  const results = shallowRef<DictResult[]>([]);
  /** いま見ている行の原文。この行に現れる用語を常に出す */
  const activeSource = ref("");
  let latest = 0;

  const lookup = computed(() => createLookup(glossary.value, dict.value));

  /** いま見ている行の訳文。用語集どおりかを確かめるのに使う。訳文のない行は null */
  const activeTarget = ref<string | null>(null);
  /** いま見ている行の、訳文での行番号（0 始まり）。訳文のない行は null */
  const activeLine = ref<number | null>(null);

  /** いま見ている行の用語と、訳文が用語集どおりかの確認結果 */
  const lineTerms = computed<TermCheck[]>(() =>
    glossary.value
      ? checkTerms(glossary.value, activeSource.value, activeTarget.value ?? "")
      : [],
  );

  const NO_MARKS: LineAnalysis = {
    checks: [],
    sourceMarks: [],
    targetMarks: [],
  };

  /** 原文と訳文の行（字下げを除いた本文）の、用語に当たる範囲を求める */
  function analyze(source: string, target: string | null): LineAnalysis {
    return glossary.value
      ? analyzeLine(glossary.value, source, target)
      : NO_MARKS;
  }

  const eijiroStatus = computed(() =>
    eijiroMeta.value
      ? `${eijiroMeta.value.entries.toLocaleString()} 項目`
      : "未取り込み",
  );

  const lineEntries = shallowRef<LineEntry[]>([]);
  let lineTicket = 0;

  /** 語句を引く。英辞郎を取り込んでいればそれを、なければ同梱の英和辞書を使う */
  async function entriesFor(keys: string[]): Promise<LineEntry[]> {
    if (eijiroMeta.value) {
      for (const key of keys) {
        // oxlint-disable-next-line no-await-in-loop -- 優先する鍵から順に試し、見つかったら止める
        const found = await eijiro.lookup(key);
        if (found.length > 0) {
          return found.map((e) => ({ ...e, source: "eijiro" as const }));
        }
      }
      return [];
    }
    for (const key of keys) {
      const found = dict.value?.get(key);
      if (found) {
        return found.map((e) => ({
          head: e.head,
          source: "ejdict" as const,
          senses: e.meanings.map((body) => ({ pos: "", body })),
        }));
      }
    }
    return [];
  }

  /** いま見ている行の熟語と単語を、出現順にまとめて引いておく */
  async function refreshLine(): Promise<void> {
    lineTicket++;
    const ticket = lineTicket;
    const items = lineItems(activeSource.value);
    const found = await Promise.all(items.map((item) => entriesFor(item.keys)));
    if (ticket !== lineTicket) {
      return;
    }
    const seen = new Set<string>();
    lineEntries.value = found
      .flat()
      .filter((entry) => {
        const fresh = !seen.has(entry.head);
        seen.add(entry.head);
        return fresh;
      })
      .slice(0, MAX_LINE_ENTRIES);
  }

  // 行が変わったとき、辞書が読み込まれたとき、英辞郎を取り込んだときに引き直す
  watch([activeSource, dict, eijiroMeta], () => {
    refreshLine().catch(() => undefined);
  });

  async function loadDict(): Promise<void> {
    try {
      const response = await fetch(
        `${import.meta.env.BASE_URL}dict/ejdict.tsv`,
      );
      if (!response.ok) {
        throw new Error(String(response.status));
      }
      dict.value = parseEjdict(await response.text());
      status.value.dict = `${dict.value.size.toLocaleString()} 語`;
    } catch {
      status.value.dict = "読み込み失敗";
    }
  }

  async function loadEijiro(): Promise<void> {
    const saved = await kvGet(EIJIRO_KEY);
    try {
      const meta: unknown = saved ? JSON.parse(saved) : null;
      eijiroMeta.value =
        typeof meta === "object" &&
        meta !== null &&
        typeof (meta as EijiroMeta).entries === "number"
          ? (meta as EijiroMeta)
          : null;
    } catch {
      eijiroMeta.value = null;
    }
  }

  const glossaryImported = ref(false);

  function useGlossary(tsv: string, origin: string): void {
    const entries = parseGlossary(tsv);
    glossary.value = createGlossary(entries);
    status.value.glossary = `${entries.length} 語（${origin}）`;
    glossaryImported.value = origin === IMPORTED;
  }

  /** アプリに同梱した用語集。なければ null */
  async function bundledGlossary(): Promise<string | null> {
    const response = await fetch(
      `${import.meta.env.BASE_URL}dict/glossary.tsv`,
    );
    const text = response.ok ? await response.text() : "";
    return parseGlossary(text).length > 0 ? text : null;
  }

  /**
   * 用語集を読む。端末に取り込んだもの、アプリに同梱したもの、
   * 設定した GitHub の場所、の順に探す。
   */
  async function loadGlossary(): Promise<void> {
    status.value.glossary = "読み込み中";
    try {
      const imported = await kvGet(GLOSSARY_KEY);
      if (imported !== undefined) {
        useGlossary(imported, IMPORTED);
        return;
      }
      const bundled = await bundledGlossary().catch(() => null);
      if (bundled !== null) {
        useGlossary(bundled, "アプリに同梱");
        return;
      }
      if (!settings.glossaryRepo) {
        glossary.value = null;
        status.value.glossary = "未設定";
        return;
      }
      const text = await api.github.getRaw(
        settings.glossaryRepo,
        settings.glossaryRef,
        settings.glossaryPath,
      );
      if (text === null) {
        throw new Error("404");
      }
      useGlossary(text, settings.glossaryRepo);
    } catch {
      glossary.value = null;
      status.value.glossary = "読み込み失敗";
    }
  }

  /** 端末に取り込んだ用語集を消し、同梱のものに戻す */
  async function clearGlossary(): Promise<void> {
    await kvDelete(GLOSSARY_KEY);
    await loadGlossary();
  }

  /** 用語集の TSV ファイルを端末に取り込む */
  async function importGlossary(tsv: string): Promise<number> {
    const count = parseGlossary(tsv).length;
    if (count > 0) {
      await kvSet(GLOSSARY_KEY, tsv);
      useGlossary(tsv, IMPORTED);
    }
    return count;
  }

  /**
   * 英辞郎のテキストデータ（Shift_JIS）を端末に取り込む。
   * データは再配布できないので、この端末の保存領域にだけ置く。
   */
  async function importEijiroFile(file: File): Promise<number> {
    importing.value = 0;
    try {
      let read = 0;
      const counter = new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          read += chunk.byteLength;
          controller.enqueue(chunk);
        },
      });
      const text = file
        .stream()
        .pipeThrough(counter)
        .pipeThrough(
          new TextDecoderStream("shift_jis") as unknown as TransformStream<
            Uint8Array,
            string
          >,
        );
      const entries = await importEijiro(linesOf(text), eijiroStore, () => {
        importing.value = file.size === 0 ? 1 : read / file.size;
      });
      eijiro.invalidate();
      eijiroMeta.value = entries > 0 ? { name: file.name, entries } : null;
      await kvSet(EIJIRO_KEY, JSON.stringify(eijiroMeta.value));
      return entries;
    } finally {
      importing.value = null;
    }
  }

  /** 英辞郎の結果を、用語集の次、同梱の英和辞書の前に差し込む */
  function withEijiro(
    found: LookupResult[],
    hits: { key: string; entries: EijiroEntry[] }[],
  ): DictResult[] {
    const seen = new Set<string>();
    const fromEijiro: DictResult[] = [];
    for (const { key, entries } of hits) {
      for (const entry of entries) {
        if (!seen.has(entry.head)) {
          seen.add(entry.head);
          fromEijiro.push({ kind: "eijiro", key, entry });
        }
      }
    }
    return [
      ...found.filter((r) => r.kind === "glossary"),
      ...fromEijiro,
      ...found.filter((r) => r.kind !== "glossary"),
    ];
  }

  /** 英辞郎を鍵の一覧で引く。一致がなく phrase が 2 語以上なら、それで始まる見出し語を返す */
  async function askEijiro(
    keys: string[],
    phrase: string,
  ): Promise<{ key: string; entries: EijiroEntry[] }[]> {
    const hits = await Promise.all(
      keys.slice(0, MAX_EIJIRO_KEYS).map(async (key) => ({
        key,
        entries: await eijiro.lookup(key),
      })),
    );
    const phraseHit = hits.some(
      (h) => h.key.includes(" ") && h.entries.length > 0,
    );
    if (phraseHit || phrase === "") {
      return hits;
    }
    const longer = await eijiro.startingWith(phrase, MAX_LONGER);
    return [{ key: phrase, entries: longer }, ...hits];
  }

  /**
   * すぐ引ける辞書の結果を先に出し、英辞郎の結果が届いたら差し替える。
   * phrase は、一致がないときに前方一致で探す語句（探さないなら空）。
   */
  function show(
    text: string,
    found: LookupResult[],
    keys: string[],
    phrase = "",
  ): void {
    latest++;
    const ticket = latest;
    query.value = text;
    results.value = found;
    if (!eijiroMeta.value || keys.length === 0) {
      return;
    }
    askEijiro(keys, phrase)
      .then((hits) => {
        if (ticket === latest) {
          results.value = withEijiro(found, hits);
        }
      })
      .catch(() => undefined);
  }

  function search(text: string): void {
    if (text.trim() === "") {
      latest++;
      query.value = text;
      results.value = [];
      return;
    }
    const keys = candidateKeysFor(text);
    // 先頭の鍵は、入力した語句の全体（2 語以上のとき）
    const phrase = keys[0]?.includes(" ") ? keys[0] : "";
    show(text, lookup.value.search(text), keys, phrase);
  }

  /** 原文の文字位置から、単語とそれを含む熟語を引く */
  function lookupAt(text: string, offset: number): void {
    const keys = candidateKeysAt(text, offset);
    if (keys.length === 0) {
      return;
    }
    const found = lookup.value.at(text, offset);
    // 見出しには、見つかった最長の熟語か、触れた単語を出す
    const word = keys.find((key) => !key.includes(" ")) ?? keys[0];
    show(found[0]?.key ?? word, found, keys);
  }

  return {
    status,
    eijiroStatus,
    importing,
    query,
    results,
    activeSource,
    activeTarget,
    activeLine,
    analyze,
    lineTerms,
    lineEntries,
    loadDict,
    loadEijiro,
    loadGlossary,
    importGlossary,
    clearGlossary,
    glossaryImported,
    importEijiroFile,
    search,
    lookupAt,
  };
});
