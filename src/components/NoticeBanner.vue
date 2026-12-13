<script setup lang="ts">
import { useWorkspace } from "@/stores/workspace";

import AppIcon from "./AppIcon.vue";

/** 自動では消えない知らせ。エラー、端末の控えを表示中、レビューを送った */
const workspace = useWorkspace();
</script>

<template>
  <div
    class="notices"
    data-density="compact"
  >
    <div
      v-if="workspace.error"
      class="pp-banner pp-banner--error"
      role="alert"
    >
      <AppIcon
        name="error"
        class="pp-icon--fill"
      />
      <div class="pp-banner__text">{{ workspace.error }}</div>
      <div class="pp-banner__actions">
        <button
          type="button"
          class="pp-button"
          @click="workspace.error = ''"
        >
          閉じる
        </button>
      </div>
    </div>
    <div
      v-if="workspace.stale"
      class="pp-banner pp-banner--warn"
      role="status"
    >
      <AppIcon name="warning" />
      <div class="pp-banner__text">
        GitHub に接続できないため、端末に保存した内容を表示している。
      </div>
    </div>
    <div
      v-if="workspace.notice"
      class="pp-banner pp-banner--success"
      role="status"
    >
      <AppIcon name="check_circle" />
      <div class="pp-banner__text">
        {{ workspace.notice.text }}。
        <a
          v-if="workspace.notice.url.startsWith('https://github.com/')"
          :href="workspace.notice.url"
          target="_blank"
          rel="noopener noreferrer"
        >
          GitHub で表示
        </a>
      </div>
      <div class="pp-banner__actions">
        <button
          type="button"
          class="pp-button"
          @click="workspace.notice = null"
        >
          閉じる
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.notices {
  display: grid;
  gap: var(--space-1);
  min-width: 0;
}

.notices:not(:empty) {
  padding: var(--space-1) var(--space-2);
}

.pp-banner__text {
  overflow-wrap: anywhere;
}
</style>
