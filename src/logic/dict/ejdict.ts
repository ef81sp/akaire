export interface DictEntry {
  head: string;
  meanings: string[];
}

export type Dictionary = Map<string, DictEntry[]>;

/**
 * ejdict-hand の TSV（見出し語 TAB 語義）を読む。
 * 見出し語はカンマ区切りで異表記を並べることがあり、語義は " / " で区切られる。
 * 引くときの鍵は小文字にした見出し語。
 */
export function parseEjdict(tsv: string): Dictionary {
  const dict: Dictionary = new Map();
  for (const line of tsv.split("\n")) {
    const tab = line.indexOf("\t");
    if (tab <= 0) {
      continue;
    }
    const heads = line.slice(0, tab);
    const entry: DictEntry = {
      head: heads,
      meanings: line
        .slice(tab + 1)
        .split(" / ")
        .map((m) => m.trim())
        .filter(Boolean),
    };
    for (const head of new Set(
      heads.split(",").map((h) => h.trim().toLowerCase()),
    )) {
      if (head === "") {
        continue;
      }
      const list = dict.get(head);
      if (list) {
        list.push(entry);
      } else {
        dict.set(head, [entry]);
      }
    }
  }
  return dict;
}
