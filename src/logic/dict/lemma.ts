const DOUBLED = /([b-df-hj-np-tv-z])\1$/;

function stems(word: string, suffix: string): string[] {
  if (!word.endsWith(suffix) || word.length <= suffix.length + 1) {
    return [];
  }
  const stem = word.slice(0, -suffix.length);
  const out = [stem, `${stem}e`];
  if (DOUBLED.test(stem)) {
    out.push(stem.slice(0, -1));
  }
  return out;
}

/**
 * 活用形から原形の候補を作る（規則変化のみ）。先頭は入力そのもの。
 * 候補が実在する語かどうかは辞書側で確かめる。
 */
export function lemmaCandidates(word: string): string[] {
  const w = word.toLowerCase().replace(/[’']s$/, "");
  const out = [w];
  if (w.endsWith("ies") || w.endsWith("ied")) {
    out.push(`${w.slice(0, -3)}y`);
  }
  if (w.endsWith("es")) {
    out.push(w.slice(0, -2));
  }
  if (w.endsWith("s") && !w.endsWith("ss")) {
    out.push(w.slice(0, -1));
  }
  out.push(...stems(w, "ed"), ...stems(w, "ing"));
  if (w.endsWith("ier") || w.endsWith("iest")) {
    out.push(`${w.replace(/ie(r|st)$/, "")}y`);
  }
  out.push(...stems(w, "er"), ...stems(w, "est"));
  if (w.endsWith("ly")) {
    out.push(w.slice(0, -2));
  }
  return [...new Set(out)];
}
