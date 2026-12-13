import vue from "@vitejs/plugin-vue";
import { URL, fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// 読み込み元を自分のオリジンに、通信先を GitHub に限る。外部のスクリプトが紛れ込む余地を減らすためで、
// 紛れ込んだスクリプトの動きをすべて止められるわけではない（ページの移動や GitHub への書き込みは止まらない）。
// 開発サーバーは HMR の WebSocket を使うので、本番ビルドにだけ入れる。
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "connect-src 'self' https://api.github.com https://raw.githubusercontent.com",
  // アイコンの一部を data: の SVG で持っている
  "img-src 'self' data:",
  "style-src 'self'",
  "font-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

function contentSecurityPolicy(): Plugin {
  return {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [
      {
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CSP },
        injectTo: "head-prepend",
      },
    ],
  };
}

/*
 * 公開先のパス。独自のドメインの直下に置くなら既定の "/" のままでよい。
 * 下の階層に置くときだけ、BASE_PATH=/akaire/ のように渡してビルドする。
 */
const BASE = process.env.BASE_PATH ?? "/";

// https://vite.dev/config/
export default defineConfig({
  base: BASE,
  plugins: [
    vue(),
    contentSecurityPolicy(),
    // eslint-disable-next-line new-cap
    VitePWA({
      registerType: "autoUpdate",
      injectRegister: null,
      manifest: {
        name: "Akaire",
        short_name: "Akaire",
        description: "GitHub 上の翻訳の PR を 1行:1行 の対訳でレビューする",
        lang: "ja",
        theme_color: "#f6f7f9",
        background_color: "#f6f7f9",
        display: "standalone",
        scope: BASE,
        start_url: BASE,
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon.svg", sizes: "any", type: "image/svg+xml" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg}"],
        navigateFallback: "index.html",
        runtimeCaching: [
          {
            // 書体は文字の範囲ごとに分かれていて数が多い。使った分だけ端末に置く
            urlPattern: /\/assets\/.*\.woff2?$/,
            handler: "CacheFirst",
            options: {
              cacheName: "fonts",
              expiration: { maxEntries: 400 },
            },
          },
          {
            // 辞書は 5MB あるので、初回に取ったものを端末に置く
            urlPattern: /\/dict\/ejdict\.tsv$/,
            handler: "CacheFirst",
            options: {
              cacheName: "dictionary",
              expiration: { maxEntries: 4 },
            },
          },
          {
            // 用語集は更新されるので、控えを先に使いつつ、裏で新しいものを取る
            urlPattern: /\/dict\/glossary\.tsv$/,
            handler: "StaleWhileRevalidate",
            options: { cacheName: "glossary" },
          },
        ],
      },
    }),
  ],
  /*
   * 小さいファイルを data: の URL にして CSS へ埋め込まない。
   * 書体の小さな分割ファイルが埋め込まれると、CSP（font-src は 'self' だけ）に止められる
   */
  build: { assetsInlineLimit: 0 },
  // 5173 は他のアプリの開発サーバーと重なる。重なったら別の番号へ逃げずに止まる
  server: { port: 5273, strictPort: true },
  preview: { port: 5274, strictPort: true },
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
});
