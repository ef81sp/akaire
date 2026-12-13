<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

import AlignedView from "@/components/AlignedView.vue";
import AppHeader from "@/components/AppHeader.vue";
import DictPanel from "@/components/DictPanel.vue";
import FileTabs from "@/components/FileTabs.vue";
import NoticeBanner from "@/components/NoticeBanner.vue";
import PagedView from "@/components/PagedView.vue";
import ReviewDialog from "@/components/ReviewDialog.vue";
import SettingsDialog from "@/components/SettingsDialog.vue";
import { useTheme } from "@/composables/useTheme";
import { useDictionary } from "@/stores/dictionary";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";

const workspace = useWorkspace();
const dictionary = useDictionary();
const { settings: prefs } = useSettings();

useTheme();

const review = ref<InstanceType<typeof ReviewDialog>>();
const settings = ref<InstanceType<typeof SettingsDialog>>();

const SELECTION_DELAY = 300;
const MAX_QUERY = 120;
let timer = 0;

/** 対訳の中で語句を選択したら、その語句を引く */
function onSelectionChange(): void {
  clearTimeout(timer);
  timer = window.setTimeout(() => {
    const selection = window.getSelection();
    const text = selection?.toString().trim() ?? "";
    const anchor = selection?.anchorNode?.parentElement;
    // 入力欄の中の選択（訳文の書き換え、コメント、検索）では引かない
    const typing = document.activeElement?.matches("input, textarea") ?? false;
    if (
      !typing &&
      text !== "" &&
      text.length <= MAX_QUERY &&
      anchor?.closest(".aligned, .paged") &&
      !anchor.closest("textarea")
    ) {
      dictionary.search(text.replace(/\s+/g, " "));
    }
  }, SELECTION_DELAY);
}

const FIELD = "input, textarea, select";

/**
 * 入力欄の外を押したら、入力欄からフォーカスを外す。
 * iOS と iPadOS の Safari は、フォーカスを受けない場所を押してもフォーカスを動かさないので、
 * そのままではキーボードが閉じず、訳文の編集も終わらない。
 */
function onOutsideClick(event: MouseEvent): void {
  const active = document.activeElement;
  const target = event.target instanceof Element ? event.target : null;
  if (
    active instanceof HTMLElement &&
    active.matches(FIELD) &&
    target !== null &&
    // 押した要素が描き直しで消えている（訳文を押して編集に入った直後）なら、外ではない
    target.isConnected &&
    target.closest(`${FIELD}, label`) === null &&
    // 入力欄を囲む枠の余白は、欄の一部として扱う
    !active.parentElement?.contains(target)
  ) {
    active.blur();
  }
}

// 語句を引いたら、閉じていた辞書の欄を開く
watch(
  () => dictionary.query,
  (query) => {
    if (query.trim() !== "") {
      prefs.dict = true;
    }
  },
);

// 行かファイルを移ったら、前の行で引いた検索語を消す。
// 移るのと同時に引いた語（一覧で別の行の単語を押したとき）は残す
let settledQuery = "";
watch(
  () => dictionary.query,
  (query) => {
    settledQuery = query;
  },
  { flush: "post" },
);
watch(
  () => [workspace.file?.path, workspace.cursor],
  () => {
    if (dictionary.query !== "" && dictionary.query === settledQuery) {
      dictionary.search("");
    }
  },
);

onMounted(() => {
  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("click", onOutsideClick);
  workspace.start();
  dictionary.loadDict();
  dictionary.loadGlossary();
  dictionary.loadEijiro();
});

onBeforeUnmount(() => {
  document.removeEventListener("selectionchange", onSelectionChange);
  document.removeEventListener("click", onOutsideClick);
  clearTimeout(timer);
});
</script>

<template>
  <div class="app">
    <AppHeader
      @settings="settings?.open()"
      @review="review?.open()"
    />
    <NoticeBanner />
    <FileTabs />
    <div class="work">
      <main class="main">
        <PagedView v-if="prefs.view === 'page'" />
        <AlignedView v-else />
      </main>
      <DictPanel v-if="prefs.dict" />
    </div>
    <ReviewDialog ref="review" />
    <SettingsDialog ref="settings" />
  </div>
</template>

<style scoped>
.app {
  display: grid;
  /* 列の幅を画面に固定する。タブの帯が長くても全体を押し広げない */
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: auto auto auto minmax(0, 1fr);
  height: 100dvh;
}

.work {
  display: flex;
  min-height: 0;
  --pp-side-width: clamp(280px, 28vw, 360px);
}

.main {
  display: grid;
  flex: 1 1 0;
  min-width: 0;
  min-height: 0;
}
</style>
