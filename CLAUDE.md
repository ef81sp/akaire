# CLAUDE.md

GitHub 上の翻訳の PR を 1行:1行 の対訳でレビューする PWA。翻訳は LLM が行う前提で、訳文をコミットする機能は持たない。構成と仕組みは README.md を読むこと。

## コマンド

```bash
pnpm check-fix     # 型チェック + 整形 + lint（個別コマンドではなくこれを使う）
pnpm test          # ユニットテスト（vitest）
pnpm dev           # 開発サーバー
```

- パッケージ管理は pnpm。`npx` は使わない。

## 開発の決まり

- `src/logic/` は DOM にも Vue にも依存しない純粋な関数にし、TDD で進める。
- 取得した HTML や PR のコメントを `v-html` や `innerHTML` で描画しない。外部のスクリプトやフォントを足さない。
- GitHub へ書き込む処理（レビューの送信）は、実際のリポジトリに対して勝手に試さない。`client.test.ts` の偽の fetch で確かめる。
- `<script setup lang="ts">` を使い、モーダルは `<dialog>` で作る。

## 見た目の決まり

- 見た目は Paper Products（スタジオのツール共通のデザインシステム）に従う。`src/styles/tokens.css` と `src/styles/bundle.css` はその写しなので、手で直さない。直すときはデザインシステムの側を直してから写す。
- 色、間隔、文字の大きさはトークンだけを使い、その場で値を作らない。部品は `pp-` のクラスを当てる。
- アイコンは `AppIcon`（`pnpm icons` が `src/icons.ts` に書き出す Material Symbols の形）を使い、必ず語を添える。
- 書体はパッケージ（@fontsource）から同梱する。外部のサーバーからは読み込まない。
- 文字の上の印（用語の下線、書き換えの印）の割り当ては `src/styles/app.css` にまとめてある。
