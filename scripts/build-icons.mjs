// Material Symbols（Outlined）から、アプリが使うアイコンの形だけを取り出す。
// 書体を丸ごと読み込まず、使う分の path だけをアプリに入れる。
//   pnpm icons
import { readFileSync, writeFileSync } from "node:fs";

const ROOT = new URL("../", import.meta.url);
const SOURCE = new URL(
  "node_modules/@material-symbols/svg-400/outlined/",
  ROOT,
);

// アプリでの名前 → Material Symbols の名前
const ICONS = {
  settings: "settings",
  menu_book: "menu_book",
  arrow_back: "arrow_back",
  arrow_forward: "arrow_forward",
  check: "check",
  check_circle: "check_circle",
  warning: "warning",
  error: "error",
  search: "search",
  undo: "undo",
  send: "send",
  expand_more: "keyboard_arrow_down",
  chevron_right: "chevron_right",
  chevron_left: "chevron_left",
  edit: "edit",
  unfold_more: "unfold_more",
  unfold_less: "unfold_less",
  spellcheck: "spellcheck",
  delete: "delete",
  inbox: "inbox",
  open_in_new: "open_in_new",
  help: "help",
  rate_review: "rate_review",
};

const paths = Object.fromEntries(
  Object.entries(ICONS).map(([name, file]) => {
    const svg = readFileSync(new URL(`${file}.svg`, SOURCE), "utf8");
    const d = /<path d="([^"]+)"/.exec(svg)?.[1];
    if (!d) {
      throw new Error(`${file}.svg から path を読めない`);
    }
    return [name, d];
  }),
);

writeFileSync(
  new URL("src/icons.ts", ROOT),
  `// scripts/build-icons.mjs が作る。手で直さない\n// Material Symbols (Apache License 2.0) の形。viewBox は "0 -960 960 960"\nexport const ICONS = ${JSON.stringify(paths, null, 2)} as const;\n\nexport type IconName = keyof typeof ICONS;\n`,
);

// CSS の擬似要素で描くアイコン（開閉の印、選択欄の矢印、チェック）は mask で描く
const mask = (name) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -960 960 960"><path d="${paths[name]}"/></svg>`,
  )}")`;
writeFileSync(
  new URL("src/styles/icons.css", ROOT),
  `/* scripts/build-icons.mjs が作る。手で直さない */\n:root {\n${[
    "expand_more",
    "chevron_right",
    "check",
  ]
    .map((name) => `  --icon-${name.replace("_", "-")}: ${mask(name)};`)
    .join("\n")}\n}\n`,
);
console.warn(`${Object.keys(paths).length} 個のアイコンを書き出した`);
