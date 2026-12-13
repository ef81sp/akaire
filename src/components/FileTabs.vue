<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";

import { useWorkspace } from "@/stores/workspace";

const workspace = useWorkspace();
const list = ref<HTMLElement>();

/** タブにはファイル名を出す。同じ名前が複数あるときは、親のフォルダ名を添えて区別する */
const tabs = computed(() => {
  const name = (path: string): string => path.split("/").pop() ?? path;
  const counts = new Map<string, number>();
  for (const f of workspace.files) {
    counts.set(name(f.path), (counts.get(name(f.path)) ?? 0) + 1);
  }
  return workspace.files.map((f) => ({
    path: f.path,
    label:
      (counts.get(name(f.path)) ?? 0) > 1
        ? f.path.split("/").slice(-2).join("/")
        : name(f.path),
    drafts: workspace.draftCountByPath.get(f.path) ?? 0,
  }));
});

// 開いているファイルのタブが隠れていたら、見える位置まで送る
watch(
  () => [workspace.file?.path, workspace.files.length],
  async () => {
    await nextTick();
    list.value
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  },
);

/** Tab キーで入れるタブ。開いているファイルのタブ。なければ先頭のタブ */
const focusable = computed(
  () => workspace.file?.path ?? tabs.value[0]?.path ?? null,
);

/** 左右の矢印キーで、隣のタブを開く */
async function onKeydown(event: KeyboardEvent): Promise<void> {
  const steps: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
  const step = steps[event.key] ?? 0;
  const at = tabs.value.findIndex((t) => t.path === workspace.file?.path);
  const next = tabs.value[at + step];
  if (step === 0) {
    return;
  }
  // 1 行表示の「左右の矢印で行を送る」が同時に動かないようにする（端のタブでも）
  event.preventDefault();
  event.stopPropagation();
  if (!next) {
    return;
  }
  // 開き終わるのを待たずに、移る先のタブへフォーカスを移す
  list.value?.querySelectorAll<HTMLElement>('[role="tab"]')[at + step]?.focus();
  await workspace.openFile(next.path);
}
</script>

<template>
  <div
    v-if="tabs.length > 0"
    ref="list"
    class="pp-tabs tabs"
    role="tablist"
    aria-label="PR が変更したファイル"
    data-density="compact"
    @keydown="onKeydown"
  >
    <button
      v-for="tab in tabs"
      :key="tab.path"
      type="button"
      class="pp-tab"
      role="tab"
      :aria-selected="tab.path === workspace.file?.path"
      :tabindex="tab.path === focusable ? 0 : -1"
      :title="tab.path"
      @click="workspace.openFile(tab.path)"
    >
      <span lang="en">{{ tab.label }}</span>
      <span
        v-if="tab.drafts > 0"
        class="pp-tab__count"
      >
        下書き {{ tab.drafts }} 件
      </span>
    </button>
  </div>
  <div v-else></div>
</template>

<style scoped>
.tabs {
  padding-inline: var(--space-2);
}

/* タブの外側に付くフォーカスの輪が、スクロールの枠で切れないようにする */
.pp-tab:focus-visible {
  outline-offset: calc(-1 * var(--focus-width));
}
</style>
