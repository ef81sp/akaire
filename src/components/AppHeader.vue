<script setup lang="ts">
import { computed } from "vue";

import { useApi } from "@/stores/api";
import { useSettings, type Settings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";

import AppIcon from "./AppIcon.vue";

const emit = defineEmits<{ settings: []; submit: [] }>();

const workspace = useWorkspace();
const api = useApi();
const { settings } = useSettings();

const VIEWS: { value: Settings["view"]; label: string }[] = [
  { value: "page", label: "1 行ずつ" },
  { value: "list", label: "一覧" },
];

/** PR の選択欄の、未選択のときの表示。取得の失敗と 0 件を区別する */
const placeholder = computed(() => {
  if (workspace.pulls.length > 0) {
    return "PR を選択";
  }
  if (workspace.busy) {
    return "PR を取得中";
  }
  return workspace.error ? "PR を取得できない" : "オープン中の PR なし";
});

/** 送れない理由。送れるときは空 */
const blocked = computed(() => {
  if (workspace.sending) {
    return "レビューを送信している";
  }
  if (!settings.token) {
    return "トークンが未設定のため送信できない";
  }
  return workspace.pendingCount === 0
    ? "コメントも変更もないため送信できない"
    : "";
});

function onPull(event: Event): void {
  const number = Number((event.target as HTMLSelectElement).value);
  const pull = workspace.pulls.find((p) => p.number === number);
  if (pull) {
    workspace.setPull(pull);
  }
}
</script>

<template>
  <header
    class="pp-header head"
    data-density="compact"
  >
    <h1 class="pp-header__title title">Akaire</h1>
    <span class="pp-select pull">
      <select
        aria-label="レビュー対象の PR"
        :value="workspace.pull?.number ?? ''"
        :disabled="workspace.pulls.length === 0"
        @change="onPull"
      >
        <option
          v-if="!workspace.pull"
          value=""
          disabled
        >
          {{ placeholder }}
        </option>
        <!-- 一覧にない PR（閉じられたものなど）を開いているとき -->
        <option
          v-if="
            workspace.pull &&
            !workspace.pulls.some((p) => p.number === workspace.pull?.number)
          "
          :value="workspace.pull.number"
        >
          #{{ workspace.pull.number }} {{ workspace.pull.title }}
        </option>
        <option
          v-for="pull in workspace.pulls"
          :key="pull.number"
          :value="pull.number"
        >
          #{{ pull.number }} {{ pull.title }}（{{ pull.author }}）
        </option>
      </select>
    </span>

    <span class="pp-header__spacer"></span>

    <p
      class="state"
      role="status"
    >
      <span
        v-if="workspace.busy"
        class="pp-loading"
      >
        <span
          class="pp-loading__spin"
          aria-hidden="true"
        ></span>
        {{ workspace.busy }}中
      </span>
      <span
        v-else-if="api.rate"
        class="rate"
      >
        API 残り {{ api.rate.remaining }}
      </span>
    </p>

    <div class="pp-header__group">
      <div
        class="pp-segmented"
        role="group"
        aria-label="対訳の表示形式"
      >
        <button
          v-for="v in VIEWS"
          :key="v.value"
          type="button"
          :aria-pressed="settings.view === v.value"
          @click="settings.view = v.value"
        >
          {{ v.label }}
        </button>
      </div>
      <button
        type="button"
        class="pp-button"
        :aria-pressed="settings.dict"
        @click="settings.dict = !settings.dict"
      >
        <AppIcon name="menu_book" />
        辞書
      </button>
      <button
        type="button"
        class="pp-button"
        @click="emit('settings')"
      >
        <AppIcon name="settings" />
        設定
      </button>
      <button
        type="button"
        class="pp-button pp-button--primary"
        :disabled="blocked !== ''"
        :aria-describedby="blocked ? 'submit-blocked' : undefined"
        :title="blocked"
        @click="emit('submit')"
      >
        <AppIcon name="send" />
        レビューを送信
        <span
          v-if="workspace.pendingCount > 0"
          class="count"
        >
          {{ workspace.pendingCount }} 件
        </span>
      </button>
      <span
        v-if="blocked"
        id="submit-blocked"
        class="visually-hidden"
      >
        {{ blocked }}
      </span>
    </div>
  </header>
</template>

<style scoped>
.head {
  flex-wrap: wrap;
  padding-top: max(var(--space-1), env(safe-area-inset-top));
  padding-inline: max(var(--space-2), env(safe-area-inset-left))
    max(var(--space-2), env(safe-area-inset-right));
}

/*
 * iOS と iPadOS の 26 以降は、ホーム画面に入れたアプリの上端（ステータスバーの下の約 40pt）に、
 * システムがぼかしを重ねる。重なった部分は押せず、env(safe-area-inset-top) も 0 のままなので、
 * 上の帯の中身をその分だけ下げる。-webkit-touch-callout は iOS の WebKit だけが持つので、見分けに使う
 */
@media (display-mode: standalone) {
  @supports (-webkit-touch-callout: none) {
    .head {
      padding-top: calc(
        max(var(--space-1), env(safe-area-inset-top)) + var(--control-lg)
      );
    }
  }
}

.pull {
  flex: 0 1 360px;
}

/* 選択欄の文字は 16px を保つ（iOS の拡大を避ける）。長い題は省略する */
.pull select {
  text-overflow: ellipsis;
}

.state {
  color: var(--mute);
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.count {
  font-variant-numeric: tabular-nums;
}

/* 辞書の欄を開いている間は、押された状態を塗りと下の線で示す */
.pp-button[aria-pressed="true"] {
  background: var(--accent);
  box-shadow: inset 0 0 0 var(--border) var(--on-accent);
  color: var(--on-accent);
}

/* 狭い画面では題と残り回数を出さず、選択と操作に場所を回す */
@media (max-width: 767px) {
  /* 操作のボタンが 1 行に収まらないときは折り返す。折り返さないと、送信のボタンが画面の外に出る */
  .pp-header__group {
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .title,
  .rate {
    display: none;
  }

  .pull {
    flex-basis: 100%;
  }
}
</style>
