import { createPinia } from "pinia";
import { registerSW } from "virtual:pwa-register";
import { createApp } from "vue";
import "@fontsource/biz-udpgothic/400.css";
import "@fontsource/biz-udpgothic/700.css";
import "@fontsource/atkinson-hyperlegible/400.css";
import "@fontsource/atkinson-hyperlegible/700.css";
import "@fontsource/ibm-plex-mono/400.css";

import "./styles/tokens.css";
import "./styles/icons.css";
import "./styles/bundle.css";
import "./styles/app.css";
import App from "./App.vue";

/*
 * 別のサイトの枠（iframe）の中では動かさない。枠に入れて重ねた画面で、送信などの操作を押させる手口を防ぐ。
 * 枠に入れること自体を止める指定（frame-ancestors）は HTTP ヘッダでしか効かず、GitHub Pages では付けられない
 */
if (window.top === window.self) {
  createApp(App).use(createPinia()).mount("#app");
  registerSW({ immediate: true });
}
