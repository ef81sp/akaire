<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";

import AlignedView from "@/components/AlignedView.vue";
import AppHeader from "@/components/AppHeader.vue";
import DictPanel from "@/components/DictPanel.vue";
import FileTabs from "@/components/FileTabs.vue";
import NoticeBanner from "@/components/NoticeBanner.vue";
import PagedView from "@/components/PagedView.vue";
import SettingsDialog from "@/components/SettingsDialog.vue";
import SubmitDialog from "@/components/SubmitDialog.vue";
import { useTheme } from "@/composables/useTheme";
import { useDictionary } from "@/stores/dictionary";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";

const workspace = useWorkspace();
const dictionary = useDictionary();
const { settings: prefs } = useSettings();

useTheme();

const submit = ref<InstanceType<typeof SubmitDialog>>();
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

// 語句を引いたら、閉じていた辞書の欄を開く
watch(
  () => dictionary.query,
  (query) => {
    if (query.trim() !== "") {
      prefs.dict = true;
    }
  },
);

onMounted(() => {
  document.addEventListener("selectionchange", onSelectionChange);
  workspace.start();
  dictionary.loadDict();
  dictionary.loadGlossary();
  dictionary.loadEijiro();
});

onBeforeUnmount(() => {
  document.removeEventListener("selectionchange", onSelectionChange);
  clearTimeout(timer);
});
</script>

<template>
  <div class="app">
    <AppHeader
      @settings="settings?.open()"
      @submit="submit?.open()"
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
    <SubmitDialog ref="submit" />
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
