// 用語集の TSV から、アプリに同梱するファイル（public/dict/glossary.tsv）を作る。
//   pnpm glossary <用語集.tsv のパス>
// 使う 4 列（英語、対応する日本語、NG 例、備考）だけを残す。
// 更新者の名前や議論の URL などの列は、配信するファイルに入れない。
import { readFileSync, writeFileSync } from "node:fs";

import { parseTsv } from "../src/logic/dict/tsv.ts";

const KEEP = ["英語", "対応する日本語", "日本語のNG例", "備考"];
const OUT = new URL("../public/dict/glossary.tsv", import.meta.url);

const [, , source] = process.argv;
if (!source) {
  console.error("使い方: pnpm glossary <用語集.tsv のパス>");
  process.exit(1);
}

const [header, ...rows] = parseTsv(readFileSync(source, "utf8"));
const columns = KEEP.map((name) => header.findIndex((h) => h.startsWith(name)));
const missing = KEEP.filter((_, i) => columns[i] === -1);
if (missing.length > 0) {
  console.error(`見出し行に列がない: ${missing.join("、")}`);
  process.exit(1);
}

const cell = (value) =>
  /["\t\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
const [en, ...rest] = columns;
// 訳語が決まっていない行も、現訳か備考があれば残す
const kept = rows.filter(
  (row) =>
    (row[en] ?? "").trim() !== "" &&
    rest.some((i) => (row[i] ?? "").trim() !== ""),
);
const lines = [
  KEEP,
  ...kept.map((row) => columns.map((i) => (row[i] ?? "").trim())),
];
writeFileSync(
  OUT,
  `${lines.map((row) => row.map(cell).join("\t")).join("\n")}\n`,
);
process.stdout.write(`${kept.length} 語を書き出した: ${OUT.pathname}\n`);
