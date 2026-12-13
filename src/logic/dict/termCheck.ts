import { isOpen, type Glossary, type GlossaryEntry } from "./glossary";
import { blankTags } from "./tags";

export interface TermCheck {
  entry: GlossaryEntry;
  /**
   * ok: 用語集の訳語が訳文にある
   * missing: 訳語が訳文に見当たらない
   * ng: 使わない訳語が訳文にある
   * open: 訳語が決まっていないので確かめない
   */
  status: "ok" | "missing" | "ng" | "open";
  /** ng のとき、訳文にあった使わない訳語 */
  found: string[];
  /** ng のとき、訳文の中でその語がある範囲。訳語への置き換えに使う */
  spots?: Spot[];
}

export interface Spot {
  start: number;
  end: number;
}

/** 本文の中で、用語に当たる範囲。plain は、訳文がなくて確かめていない用語 */
export interface TermMark {
  start: number;
  end: number;
  status: TermCheck["status"] | "plain";
}

export interface LineAnalysis {
  checks: TermCheck[];
  sourceMarks: TermMark[];
  targetMarks: TermMark[];
}

/** 比べる前に、タグと空白を除いて小文字にする */
const squash = (text: string): string =>
  blankTags(text).replace(/\s+/g, "").toLowerCase();

/** squash した文字列と、その各文字が元の文字列のどこにあったか */
function squashWithPositions(text: string): { text: string; at: number[] } {
  const blanked = blankTags(text);
  let out = "";
  const at: number[] = [];
  for (let i = 0; i < blanked.length; i++) {
    const char = blanked[i];
    if (!/\s/.test(char)) {
      const lower = char.toLowerCase();
      out += lower.length === 1 ? lower : char;
      at.push(i);
    }
  }
  return { text: out, at };
}

function findAll(text: string, needle: string): number[] {
  const found: number[] = [];
  if (needle === "") {
    return found;
  }
  for (
    let i = text.indexOf(needle);
    i !== -1;
    i = text.indexOf(needle, i + needle.length)
  ) {
    found.push(i);
  }
  return found;
}

/** 当て終えた部分を埋める文字。訳文には現れない */
const VOID = "\u0000";
/** これより短い訳語は、表記の揺れを探さない（別の語に当たりやすい） */
const NEAR_MIN_LENGTH = 4;
/** 訳語の長さに対して、違ってよい文字数の割合 */
const NEAR_RATIO = 0.34;

/** 編集距離（1 文字の挿入・削除・置き換えの最小回数） */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next.push(
        Math.min(
          row[j] + 1,
          next[j - 1] + 1,
          row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
        ),
      );
    }
    row = next;
  }
  return row[b.length];
}

/**
 * text の中から、form に近い部分（表記の揺れ）を探す。
 * 同じ文字で始まるものに限る。当て終えた部分はまたがない。
 */
/** 字の種類。ひらがな、カタカナ（長音を含む）、漢字、そのほか */
function script(ch: string): string {
  if (/[\u3041-\u309f]/.test(ch)) {
    return "hiragana";
  }
  if (/[\u30a0-\u30ff]/.test(ch)) {
    return "katakana";
  }
  return /\p{Script=Han}/u.test(ch) ? "han" : "other";
}

/** 候補が訳語の言い換えとしてどれだけ不自然か。小さいほどよい */
function fit(candidate: string, form: string): number {
  const sameEnd = script(candidate.at(-1) ?? "") === script(form.at(-1) ?? "");
  return (sameEnd ? 0 : 100) + Math.abs(candidate.length - form.length);
}

function nearest(
  text: string,
  form: string,
): { from: number; length: number; distance: number } | null {
  if (form.length < NEAR_MIN_LENGTH) {
    return null;
  }
  const limit = Math.max(1, Math.floor(form.length * NEAR_RATIO));
  let best: { from: number; length: number; distance: number } | null = null;
  for (const from of findAll(text, form[0])) {
    for (
      let length = form.length - limit;
      length <= form.length + limit && from + length <= text.length;
      length++
    ) {
      const candidate = text.slice(from, from + length);
      const d = candidate.includes(VOID) ? Infinity : distance(candidate, form);
      // 同じ近さなら、末尾の字の種類が訳語と同じで、長さが訳語に近いほうを取る。
      // 短いほうを取ると置き換えたあとに末尾の字が残り、長いほうを取ると後ろの助詞を巻き込む
      const closer =
        best === null ||
        d < best.distance ||
        (d === best.distance &&
          fit(candidate, form) <
            fit(text.slice(best.from, best.from + best.length), form));
      if (d <= limit && closer) {
        best = { from, length, distance: d };
      }
    }
  }
  return best;
}

const PRIORITY: TermMark["status"][] = ["ng", "missing", "ok", "open", "plain"];

/** 重なった範囲は、重いもの（使わない訳語 > 見当たらない > …）を残す */
function withoutOverlaps(marks: TermMark[]): TermMark[] {
  const kept: TermMark[] = [];
  const ordered = [...marks].sort(
    (a, b) => PRIORITY.indexOf(a.status) - PRIORITY.indexOf(b.status),
  );
  for (const mark of ordered) {
    if (!kept.some((k) => mark.start < k.end && k.start < mark.end)) {
      kept.push(mark);
    }
  }
  return [...kept].sort((a, b) => a.start - b.start);
}

/**
 * 訳語の欄から、訳文にあるはずの文字列の候補を取り出す。
 * 改行で区切った訳語はどれか 1 つあればよい。
 * 「○○」（任意の語の場所）と、先頭の「(…する)」のような補足は除いて比べる。
 */
export function expectedForms(ja: string): string[] {
  return ja
    .split("\n")
    .map((form) =>
      squash(form.replace(/^\([^)]*…[^)]*\)/, "").replaceAll("○○", "")),
    )
    .filter((form) => form !== "");
}

/**
 * 原文の行に現れる用語について、訳文の行が用語集どおりかを確かめ、
 * 原文と訳文のどこが用語に当たるかも返す。訳文のない行（target が null）は確かめない。
 * 英語のない行（日本語の書き方の決まり）は、使わない訳語が訳文にあるときだけ返す。
 * 文字列の一致で見るだけなので、結果は「要確認」の目安として使う。
 */
export function analyzeLine(
  glossary: Glossary,
  source: string,
  target: string | null,
): LineAnalysis {
  const matches = glossary.findIn(blankTags(source));
  const inSource = [...new Set(matches.map((m) => m.entry))];
  const squashed = squashWithPositions(target ?? "");
  const targetMarks: TermMark[] = [];
  const mark = (from: number, length: number, status: "ok" | "ng"): void => {
    targetMarks.push({
      start: squashed.at[from],
      end: squashed.at[from + length - 1] + 1,
      status,
    });
  };

  // 訳文のうち、まだどの用語にも当てていない部分。当てた部分は同じ長さの空きに置き換える。
  // こうすると、1 つの箇所を 2 つの用語で二重に指摘しない
  let rest = squashed.text;
  const claim = (from: number, length: number, status: "ok" | "ng"): Spot => {
    mark(from, length, status);
    rest =
      rest.slice(0, from) + VOID.repeat(length) + rest.slice(from + length);
    return {
      start: squashed.at[from],
      end: squashed.at[from + length - 1] + 1,
    };
  };

  const judge = (entry: GlossaryEntry, needForm: boolean): TermCheck => {
    if (isOpen(entry)) {
      return { entry, status: "open", found: [] };
    }
    const forms = expectedForms(entry.ja);
    const longNgFirst = [...entry.ng].sort((x, y) => y.length - x.length);
    const spots: Spot[] = [];
    const found = new Set<string>();
    const claimNg = (ng: string): void => {
      const needle = squash(ng);
      for (const from of findAll(rest, needle)) {
        found.add(ng);
        spots.push(claim(from, needle.length, "ng"));
      }
    };
    // 正しい訳語を含む使わない訳語（ブラウザ に対する ブラウザー）は、先に探す。
    // あとにすると、正しい訳語として当てた部分に隠れて見つからない
    for (const ng of longNgFirst) {
      if (forms.some((form) => squash(ng).includes(form))) {
        claimNg(ng);
      }
    }
    // 正しい訳語を先に当てる。正しい訳語の一部が使わない訳語と同じ字面でも（コンテンツ制作者 と 制作者）、
    // 使わない訳語としては数えない
    let present = false;
    for (const form of forms) {
      for (const from of findAll(rest, form)) {
        present = true;
        claim(from, form.length, "ok");
      }
    }
    // 長い語から探す。「ユーザー」を「ユーザ」として拾わないため
    longNgFirst.forEach(claimNg);
    if (found.size > 0) {
      return {
        entry,
        status: "ng",
        found: longNgFirst.filter((ng) => found.has(ng)),
        spots,
      };
    }
    if (present || !needForm) {
      return { entry, status: "ok", found: [] };
    }
    // 訳語がそのままの形では見当たらない。表記の揺れ（ユーザインターフェイス など）を探す
    const [near] = forms
      .map((form) => nearest(rest, form))
      .filter((hit) => hit !== null)
      .sort((x, y) => x.distance - y.distance);
    if (near) {
      const text = (target ?? "").slice(
        squashed.at[near.from],
        squashed.at[near.from + near.length - 1] + 1,
      );
      return {
        entry,
        status: "ng",
        found: [text.replace(/<[^<>]*>/g, "")],
        spots: [claim(near.from, near.length, "ng")],
      };
    }
    return { entry, status: "missing", found: [] };
  };

  // 長い用語から先に確かめる。user interface の訳を、user の使わない訳語として拾わないため
  const longestFirst = [...inSource].sort((x, y) => y.en.length - x.en.length);
  const judged = new Map(
    longestFirst.map((entry) => [entry, judge(entry, true)]),
  );
  const fromSource = inSource.map((entry) => judged.get(entry) as TermCheck);
  const writing = glossary.entries
    .filter((entry) => entry.en === "-")
    .map((entry) => judge(entry, false))
    .filter((check) => check.status === "ng");

  const statusOf = new Map(fromSource.map((c) => [c.entry, c.status]));
  const sourceMarks = matches.map((m): TermMark => ({
    start: m.index,
    end: m.index + m.length,
    status: target === null ? "plain" : (statusOf.get(m.entry) ?? "plain"),
  }));
  return {
    checks: [...fromSource, ...writing],
    sourceMarks: withoutOverlaps(sourceMarks),
    targetMarks: target === null ? [] : withoutOverlaps(targetMarks),
  };
}

export function checkTerms(
  glossary: Glossary,
  source: string,
  target: string,
): TermCheck[] {
  return analyzeLine(glossary, source, target).checks;
}

/**
 * 使わない訳語や表記の揺れを、用語集の訳語に置き換えた訳文を返す。
 * 機械的に置き換えられないときは null:
 * 訳語が複数ある（及び / かつ）、任意の語や補足を含む（障害のある○○）、範囲がタグをまたぐ。
 */
export function fixTarget(target: string, check: TermCheck): string | null {
  const { ja } = check.entry;
  const spots = check.spots ?? [];
  const blanked = blankTags(target);
  if (
    check.status !== "ng" ||
    spots.length === 0 ||
    ja.includes("\n") ||
    ja.includes("○○") ||
    ja.includes("…") ||
    // 範囲にタグ（コード例のタグを含む）が掛かっていたら、置き換えない
    spots.some(
      (spot) =>
        target.slice(spot.start, spot.end) !==
        blanked.slice(spot.start, spot.end),
    )
  ) {
    return null;
  }
  // 後ろから置き換える。前の範囲の位置がずれない
  return [...spots]
    .sort((x, y) => y.start - x.start)
    .reduce(
      (text, spot) => text.slice(0, spot.start) + ja + text.slice(spot.end),
      target,
    );
}
