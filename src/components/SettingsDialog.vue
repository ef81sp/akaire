<script setup lang="ts">
import { reactive, ref } from "vue";

import { useDictionary } from "@/stores/dictionary";
import { useSettings, type Settings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";

const { settings } = useSettings();
const workspace = useWorkspace();
const dictionary = useDictionary();
const dialog = ref<HTMLDialogElement>();
const form = reactive<Settings>({ ...settings });
const importResult = ref("");
const eijiroResult = ref("");

const THEMES: { value: Settings["theme"]; label: string }[] = [
  { value: "auto", label: "OS の設定に従う" },
  { value: "light", label: "ライト" },
  { value: "dark", label: "ダーク" },
];

async function save(): Promise<void> {
  if (form.repo !== settings.repo) {
    workspace.forget();
  }
  Object.assign(settings, { ...form, token: form.token.trim() });
  dialog.value?.close();
  await Promise.all([workspace.start(), dictionary.loadGlossary()]);
}

async function onGlossaryFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const picked = input.files?.[0];
  if (!picked) {
    return;
  }
  const count = await dictionary.importGlossary(await picked.text());
  importResult.value =
    count > 0
      ? `${count} 語`
      : "読み取れない（「英語」「対応する日本語」の列が必要）";
  input.value = "";
}

async function onGlossaryClear(): Promise<void> {
  await dictionary.clearGlossary();
  importResult.value = "";
}

async function onEijiroFile(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const picked = input.files?.[0];
  if (!picked) {
    return;
  }
  eijiroResult.value = "";
  try {
    const count = await dictionary.importEijiroFile(picked);
    eijiroResult.value =
      count > 0
        ? `${count.toLocaleString()} 項目`
        : "読み取れない（英辞郎のテキストデータではない）";
  } catch (e) {
    eijiroResult.value = `取り込みに失敗: ${e instanceof Error ? e.message : String(e)}`;
  }
  input.value = "";
}

defineExpose({
  open: () => {
    Object.assign(form, settings);
    importResult.value = "";
    eijiroResult.value = "";
    dialog.value?.showModal();
  },
});
</script>

<template>
  <dialog
    ref="dialog"
    class="pp-dialog"
    aria-labelledby="settings-title"
  >
    <form
      class="form"
      method="dialog"
      @submit.prevent="save"
    >
      <div class="pp-dialog__head">
        <h2
          id="settings-title"
          class="pp-dialog__title"
        >
          設定
        </h2>
      </div>
      <div class="pp-dialog__body body">
        <fieldset class="pp-checks pp-checks--row">
          <legend>テーマ</legend>
          <label
            v-for="t in THEMES"
            :key="t.value"
            class="pp-check"
          >
            <input
              v-model="form.theme"
              type="radio"
              name="theme"
              :value="t.value"
            />
            {{ t.label }}
          </label>
        </fieldset>
        <div class="pp-field">
          <label class="pp-check">
            <input
              v-model="form.context"
              type="checkbox"
            />
            前後の行を表示
          </label>
        </div>
        <label class="pp-field">
          <span class="pp-field__label">レビュー対象のリポジトリ</span>
          <input
            v-model.trim="form.repo"
            class="pp-input"
            type="text"
            lang="en"
            required
            pattern="[\w.\-]+/[\w.\-]+"
            autocapitalize="off"
            spellcheck="false"
            placeholder="owner/repo"
          />
        </label>
        <label class="pp-field">
          <span class="pp-field__label">原文のリポジトリ</span>
          <input
            v-model.trim="form.upstream"
            class="pp-input"
            type="text"
            lang="en"
            required
            pattern="[\w.\-]+/[\w.\-]+"
            autocapitalize="off"
            spellcheck="false"
            placeholder="owner/repo"
          />
        </label>
        <div class="pp-field">
          <label
            class="pp-field__label"
            for="settings-token"
          >
            GitHub のトークン
          </label>
          <input
            id="settings-token"
            v-model="form.token"
            class="pp-input"
            type="password"
            autocomplete="off"
            aria-describedby="settings-token-hint"
          />
          <span
            id="settings-token-hint"
            class="pp-field__hint"
            lang="en"
          >
            fine-grained PAT / Pull requests: Read and write
          </span>
        </div>
        <div class="pp-field">
          <label
            class="pp-field__label"
            for="settings-glossary"
          >
            用語集（TSV）
          </label>
          <input
            id="settings-glossary"
            class="file"
            type="file"
            accept=".tsv,.txt,text/tab-separated-values"
            aria-describedby="settings-glossary-hint"
            @change="onGlossaryFile"
          />
          <span
            id="settings-glossary-hint"
            class="pp-field__hint"
            role="status"
          >
            {{ importResult || dictionary.status.glossary }}
          </span>
        </div>
        <button
          v-if="dictionary.glossaryImported"
          type="button"
          class="pp-button start"
          @click="onGlossaryClear"
        >
          取り込みを解除
        </button>
        <div class="pp-field">
          <label
            class="pp-field__label"
            for="settings-eijiro"
          >
            英辞郎（テキスト）
          </label>
          <input
            id="settings-eijiro"
            class="file"
            type="file"
            accept=".txt,.TXT,text/plain"
            aria-describedby="settings-eijiro-hint"
            :disabled="dictionary.importing !== null"
            @change="onEijiroFile"
          />
          <span
            v-if="dictionary.importing !== null"
            class="pp-progress"
          >
            <span class="pp-progress__count">
              {{ Math.round(dictionary.importing * 100) }}%
            </span>
            <span
              class="pp-progress__bar"
              role="progressbar"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-valuenow="Math.round(dictionary.importing * 100)"
              aria-label="英辞郎の取り込み"
            >
              <span :style="{ width: `${dictionary.importing * 100}%` }"></span>
            </span>
          </span>
          <span
            id="settings-eijiro-hint"
            class="pp-field__hint"
            role="status"
          >
            {{
              dictionary.importing !== null
                ? "取り込み中は閉じない"
                : eijiroResult || dictionary.eijiroStatus
            }}
          </span>
        </div>
        <p class="pp-field__hint">
          <a
            class="pp-link"
            href="https://github.com/ef81sp/akaire/blob/main/public/licenses.txt"
            target="_blank"
            rel="noopener noreferrer"
          >
            ライセンス
          </a>
        </p>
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
        >
          保存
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

/* ファイルを選ぶ欄は、ブラウザの標準の部品をそのまま使う */
.file {
  min-height: var(--control-md);
  color: var(--fg);
  font-family: var(--font-ja);
  font-size: 16px;
}

.file:disabled {
  opacity: 0.4;
}

.start {
  justify-self: start;
}
</style>
