<script setup lang="ts">
import { computed, ref } from "vue";

import type { ReviewEvent } from "@/logic/github/client";

import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";

import AppIcon from "./AppIcon.vue";

/**
 * レビューの内容。これから送る下書きと、PR に付いているコメントを一覧し、
 * 行へ移る、下書きを破棄する、レビューとして送信する、を受け持つ
 */
const workspace = useWorkspace();
const { settings } = useSettings();

const dialog = ref<HTMLDialogElement>();
const body = ref("");
const event = ref<ReviewEvent>("COMMENT");

const EVENTS: { value: ReviewEvent; label: string }[] = [
  { value: "COMMENT", label: "コメントのみ" },
  { value: "APPROVE", label: "承認" },
  { value: "REQUEST_CHANGES", label: "修正を依頼" },
];

/** PR に付いているコメント。古くなって行を失ったものは、移る先がない */
const existing = computed(() =>
  workspace.comments.map((c) => ({
    ...c,
    reachable:
      c.line !== null && workspace.files.some((f) => f.path === c.path),
  })),
);

/** 送れない理由。送れるときは空 */
const blocked = computed(() => {
  if (workspace.sending) {
    return "送信中";
  }
  if (!settings.token) {
    return "トークン未設定";
  }
  return workspace.pendingCount === 0 ? "下書きなし" : "";
});

const where = (path: string, line: number | null): string =>
  line === null ? path : `${path}:${line}`;

async function jump(path: string, line: number | null): Promise<void> {
  if (line === null) {
    return;
  }
  dialog.value?.close();
  // 一覧の行番号は 1 始まり、訳文の行の添字は 0 始まり
  await workspace.goTo(path, line - 1);
}

async function send(): Promise<void> {
  if (blocked.value !== "") {
    return;
  }
  dialog.value?.close();
  await workspace.submitReview(event.value, body.value);
}

defineExpose({
  open: () => {
    body.value = "";
    event.value = "COMMENT";
    dialog.value?.showModal();
  },
});
</script>

<template>
  <dialog
    ref="dialog"
    class="pp-dialog"
    aria-labelledby="review-title"
  >
    <form
      class="form"
      method="dialog"
      @submit.prevent="send"
    >
      <div class="pp-dialog__head">
        <h2
          id="review-title"
          class="pp-dialog__title"
        >
          レビュー内容
        </h2>
      </div>
      <div class="pp-dialog__body body">
        <section
          class="group"
          aria-labelledby="review-drafts"
        >
          <h3
            id="review-drafts"
            class="heading"
          >
            下書き
            <span class="count">{{ workspace.reviewComments.length }} 件</span>
          </h3>
          <!-- 送る内容をすべて見せる。前に別のファイルで書いた下書きも一緒に送られるため -->
          <ul
            v-if="workspace.reviewComments.length > 0"
            class="items"
          >
            <li
              v-for="c in workspace.reviewComments"
              :key="`${c.path}:${c.line}`"
              class="item"
            >
              <button
                type="button"
                class="jump pp-focusable"
                @click="jump(c.path, c.line)"
              >
                <span
                  class="where"
                  lang="en"
                >
                  {{ where(c.path, c.line) }}
                </span>
                <span class="what">{{ c.body }}</span>
                <span class="visually-hidden">この行へ移動</span>
              </button>
              <button
                type="button"
                class="pp-button"
                @click="workspace.discardDraft(c.path, c.line - 1)"
              >
                <AppIcon name="delete" />
                破棄
              </button>
            </li>
          </ul>
        </section>

        <details
          v-if="existing.length > 0"
          class="pp-disclosure"
        >
          <summary>
            PR のコメント
            <span class="pp-disclosure__count">{{ existing.length }} 件</span>
          </summary>
          <div class="pp-disclosure__body">
            <ul class="items">
              <li
                v-for="c in existing"
                :key="c.id"
                class="item"
              >
                <button
                  v-if="c.reachable"
                  type="button"
                  class="jump pp-focusable"
                  @click="jump(c.path, c.line)"
                >
                  <span
                    class="where"
                    lang="en"
                  >
                    {{ where(c.path, c.line) }} — {{ c.author }}
                  </span>
                  <span class="what">{{ c.body }}</span>
                  <span class="visually-hidden">この行へ移動</span>
                </button>
                <div
                  v-else
                  class="jump"
                >
                  <span
                    class="where"
                    lang="en"
                  >
                    {{ where(c.path, c.line) }} — {{ c.author }}
                  </span>
                  <span class="what">{{ c.body }}</span>
                  <span class="where">古い差分</span>
                </div>
              </li>
            </ul>
          </div>
        </details>

        <section
          class="group"
          aria-labelledby="review-send"
        >
          <h3
            id="review-send"
            class="heading"
          >
            PR #{{ workspace.pull?.number }} へ送信
          </h3>
          <fieldset class="pp-checks pp-checks--row">
            <legend>種類</legend>
            <label
              v-for="e in EVENTS"
              :key="e.value"
              class="pp-check"
            >
              <input
                v-model="event"
                type="radio"
                name="event"
                :value="e.value"
              />
              {{ e.label }}
            </label>
          </fieldset>
          <label class="pp-field">
            <span class="pp-field__label">全体へのコメント</span>
            <textarea
              v-model="body"
              class="pp-textarea"
            ></textarea>
          </label>
          <p
            v-if="blocked"
            id="review-blocked"
            class="pp-field__hint"
            role="status"
          >
            {{ blocked }}
          </p>
        </section>
      </div>
      <div class="pp-dialog__foot">
        <button
          type="button"
          class="pp-button"
          @click="dialog?.close()"
        >
          閉じる
        </button>
        <button
          type="submit"
          class="pp-button pp-button--primary"
          :disabled="blocked !== ''"
          :aria-describedby="blocked ? 'review-blocked' : undefined"
        >
          <AppIcon name="send" />
          送信
        </button>
      </div>
    </form>
  </dialog>
</template>

<style scoped>
.form {
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.body {
  display: grid;
  gap: var(--space-6);
}

.group {
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}

.heading {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
  margin: 0;
  font-size: 16px;
  font-weight: 700;
  line-height: 24px;
}

.count {
  color: var(--mute);
  font-size: 14px;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}

.items {
  display: grid;
  max-height: 40dvh;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
  background: var(--tint);
  border-radius: var(--radius);
}

.item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: var(--space-2);
  align-items: start;
  padding: var(--space-2) var(--space-3);
}

.item + .item {
  box-shadow: inset 0 var(--border-thin) 0 var(--line);
}

/* 行へ移るボタン。見た目は本文のまま、押せる範囲を項目の幅いっぱいに取る */
.jump {
  display: grid;
  gap: var(--space-half);
  align-content: center;
  min-width: 0;
  min-height: var(--control-md);
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
}

button.jump {
  cursor: pointer;
}

button.jump:hover .where {
  text-decoration: underline;
}

.where {
  color: var(--mute);
  font-size: 12px;
  line-height: 16px;
  overflow-wrap: anywhere;
}

/* suggestion の柵も含め、送る本文をそのまま見せる */
.what {
  font-size: 14px;
  line-height: 20px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
