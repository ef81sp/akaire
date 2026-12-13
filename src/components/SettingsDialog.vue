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
      ? `${count} 語を取り込んだ`
      : "用語を読み取れなかった。見出し行に「英語」と「対応する日本語」の列がなければならない";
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
        ? `${count.toLocaleString()} 項目を取り込んだ`
        : "項目を読み取れなかった。選択したファイルが英辞郎のテキストデータか確認する";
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
          設定の変更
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
              aria-describedby="settings-context-hint"
            />
            前後の行を表示（1 行ずつ）
          </label>
          <span
            id="settings-context-hint"
            class="pp-field__hint"
          >
            外すと、本文の枠が画面の縦の中央に寄る。
          </span>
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
          />
          <span class="pp-field__hint">owner/repo の形式で入力する。</span>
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
          />
          <span class="pp-field__hint">
            翻訳元リビジョンの記載がないファイルに使用する。
          </span>
        </label>
        <div class="pp-field">
          <label
            class="pp-field__label"
            for="settings-token"
          >
            GitHub のトークン（fine-grained PAT）
          </label>
          <input
            id="settings-token"
            v-model="form.token"
            class="pp-input"
            type="password"
            autocomplete="off"
            aria-describedby="settings-token-hint"
          />
          <ul
            id="settings-token-hint"
            class="pp-field__hint hints"
          >
            <li>未入力でも公開リポジトリは閲覧できる（1 時間に 60 回まで）</li>
            <li>レビューの送信にはトークンを使用</li>
            <li>
              対象はこのリポジトリ、権限は Pull requests の Read and write
              に限定
            </li>
            <li>保存先はこの端末のブラウザのみ</li>
          </ul>
        </div>
        <div class="pp-field">
          <label
            class="pp-field__label"
            for="settings-glossary"
          >
            用語集（TSV）の取り込み
          </label>
          <input
            id="settings-glossary"
            class="file"
            type="file"
            accept=".tsv,.txt,text/tab-separated-values"
            aria-describedby="settings-glossary-hint"
            @change="onGlossaryFile"
          />
          <ul
            id="settings-glossary-hint"
            class="pp-field__hint hints"
          >
            <li>同梱の用語集より優先して使用</li>
            <li>保存先はこの端末のみ</li>
            <li role="status">
              {{
                importResult || `現在の用語集: ${dictionary.status.glossary}`
              }}
            </li>
          </ul>
        </div>
        <button
          v-if="dictionary.glossaryImported"
          type="button"
          class="pp-button start"
          @click="onGlossaryClear"
        >
          同梱の用語集に戻す
        </button>
        <div class="pp-field">
          <label
            class="pp-field__label"
            for="settings-eijiro"
          >
            英辞郎（テキストデータ）の取り込み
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
          <ul
            id="settings-eijiro-hint"
            class="pp-field__hint hints"
          >
            <li>保存先はこの端末のみ</li>
            <li role="status">
              <template v-if="dictionary.importing !== null">
                取り込みが完了するまでこの画面を閉じない
              </template>
              <template v-else>
                {{ eijiroResult || `現在の英辞郎: ${dictionary.eijiroStatus}` }}
              </template>
            </li>
          </ul>
        </div>
        <p class="pp-field__hint">
          <a
            class="pp-link"
            href="https://github.com/ef81sp/akaire/blob/main/public/licenses.txt"
            target="_blank"
            rel="noopener noreferrer"
          >
            同梱物のライセンス（GitHub）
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

.hints {
  display: grid;
  gap: var(--space-half);
  padding-inline-start: var(--space-4);
}

.start {
  justify-self: start;
}
</style>
