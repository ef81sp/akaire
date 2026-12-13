<script setup lang="ts">
import { ref } from "vue";

import type { ReviewEvent } from "@/logic/github/client";

import { useWorkspace } from "@/stores/workspace";

import AppIcon from "./AppIcon.vue";

const workspace = useWorkspace();
const dialog = ref<HTMLDialogElement>();
const body = ref("");
const event = ref<ReviewEvent>("COMMENT");

const EVENTS: { value: ReviewEvent; label: string }[] = [
  { value: "COMMENT", label: "コメントのみ" },
  { value: "APPROVE", label: "承認" },
  { value: "REQUEST_CHANGES", label: "修正を依頼" },
];

async function send(): Promise<void> {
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
    aria-labelledby="submit-title"
  >
    <form
      class="form"
      method="dialog"
      @submit.prevent="send"
    >
      <div class="pp-dialog__head">
        <h2
          id="submit-title"
          class="pp-dialog__title"
        >
          レビューを送信
        </h2>
      </div>
      <div class="pp-dialog__body body">
        <p>
          PR #{{ workspace.pull?.number }} に行コメント
          {{ workspace.reviewComments.length }} 件を 1
          件のレビューとして送信する。送信すると PR の参加者に通知が届く。
        </p>
        <!-- 送る内容をすべて見せる。前に別のファイルで書いた下書きも一緒に送られるため -->
        <ul
          class="outgoing"
          aria-label="送信するコメント"
        >
          <li
            v-for="(c, i) in workspace.reviewComments"
            :key="i"
          >
            <span
              class="where"
              lang="en"
            >
              {{ c.path }}:{{ c.line }}
            </span>
            <span class="what">{{ c.body }}</span>
          </li>
        </ul>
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
          <span class="pp-field__label">全体へのコメント（任意）</span>
          <textarea
            v-model="body"
            class="pp-textarea"
          ></textarea>
        </label>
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
          :disabled="workspace.sending"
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
  gap: var(--space-4);
}

.outgoing {
  display: grid;
  gap: var(--space-2);
  max-height: 30dvh;
  margin: 0;
  padding: var(--space-2) var(--space-3);
  overflow-y: auto;
  list-style: none;
  background: var(--tint);
  border-radius: var(--radius);
}

.outgoing li {
  display: grid;
  gap: var(--space-half);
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
