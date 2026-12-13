<script setup lang="ts">
import { ref } from "vue";

import type { TermCheck } from "@/logic/dict/termCheck";

import { isOpen } from "@/logic/dict/glossary";
import { useDictionary } from "@/stores/dictionary";
import { useSettings } from "@/stores/settings";

import AppIcon from "./AppIcon.vue";
import GlossaryBody from "./GlossaryBody.vue";
import LineEntries from "./LineEntries.vue";

const dictionary = useDictionary();
const { settings } = useSettings();

function onInput(event: Event): void {
  dictionary.search((event.target as HTMLInputElement).value);
}

/** 用語集の英語の欄。別の書き方は「/」で並べ、原文に対応する語がない行はその旨を出す */
const heading = (en: string): string =>
  en === "-" ? "（日本語の表記）" : en.replaceAll("\n", " / ");

const needsLook = (check: TermCheck): boolean =>
  dictionary.activeTarget !== null &&
  (check.status === "missing" || check.status === "ng");

interface Verdict {
  icon: "check_circle" | "warning" | "error";
  tone: "is-success" | "is-warn" | "is-error";
  /** たたんだ見出しに添える短い語 */
  word: string;
  text: string;
}

/** 訳文が用語集どおりかの確認結果。訳文のない行と、訳語が未確定の用語には出さない */
function verdict(check: TermCheck): Verdict | null {
  if (dictionary.activeTarget === null || check.status === "open") {
    return null;
  }
  if (check.status === "ng") {
    return {
      icon: "error",
      tone: "is-error",
      word: "要確認",
      text: `訳文に「${check.found.join("」「")}」がある`,
    };
  }
  return check.status === "missing"
    ? {
        icon: "warning",
        tone: "is-warn",
        word: "要確認",
        text: "訳語が訳文にない",
      }
    : {
        icon: "check_circle",
        tone: "is-success",
        word: "一致",
        text: "訳文にある",
      };
}

/** たたんだ状態で見せる訳語。未確定の用語は、その旨と現訳 */
function brief(check: TermCheck): string {
  const { entry } = check;
  if (isOpen(entry)) {
    return entry.ng.length > 0
      ? `未確定（現訳: ${entry.ng.join("、")}）`
      : "未確定";
  }
  return entry.ja.replaceAll("\n", " / ");
}

const field = ref<HTMLInputElement>();

/** 入力を消して、続けて打てるよう入力欄に戻る */
function clear(): void {
  dictionary.search("");
  field.value?.focus();
}

/** 英辞郎の訳語欄。用例（■・）と補足（◆）を行に分けて読みやすくする */
const senseBody = (body: string): string =>
  body.replaceAll("■・", "\n・").replaceAll("◆", "\n◆");
</script>

<template>
  <aside
    class="pp-side dict"
    aria-labelledby="dict-title"
  >
    <div class="pp-side__head">
      <h2
        id="dict-title"
        class="pp-side__title"
      >
        辞書
      </h2>
      <button
        type="button"
        class="pp-button"
        data-density="compact"
        @click="settings.dict = false"
      >
        閉じる
      </button>
    </div>

    <div
      class="pp-side__body body"
      data-density="compact"
    >
      <div class="search">
        <div class="pp-search">
          <AppIcon name="search" />
          <input
            ref="field"
            class="pp-input"
            type="search"
            lang="en"
            placeholder="単語・熟語・訳語を検索"
            aria-label="辞書の検索"
            autocapitalize="off"
            autocomplete="off"
            spellcheck="false"
            :value="dictionary.query"
            @input="onInput"
          />
        </div>
        <button
          v-if="dictionary.query !== ''"
          type="button"
          class="pp-button"
          @click="clear"
        >
          消去
        </button>
      </div>

      <section v-if="dictionary.query.trim() !== ''">
        <h3 class="group">「{{ dictionary.query }}」</h3>
        <p
          v-if="dictionary.results.length === 0"
          class="hint"
        >
          該当する項目がない。
        </p>
        <template
          v-for="(result, i) in dictionary.results"
          :key="i"
        >
          <article
            v-if="result.kind === 'glossary'"
            class="hit"
          >
            <p class="from">用語集</p>
            <h4 lang="en">{{ heading(result.entry.en) }}</h4>
            <GlossaryBody :entry="result.entry" />
          </article>
          <article
            v-else-if="result.kind === 'eijiro'"
            class="hit"
          >
            <p class="from">英辞郎</p>
            <h4 lang="en">{{ result.entry.head }}</h4>
            <ul class="senses">
              <li
                v-for="(sense, j) in result.entry.senses"
                :key="j"
              >
                <span
                  v-if="sense.pos"
                  class="pos"
                >
                  {{ sense.pos }}
                </span>
                {{ senseBody(sense.body) }}
              </li>
            </ul>
          </article>
          <article
            v-else
            class="hit"
          >
            <p class="from">英和</p>
            <h4 lang="en">{{ result.entry.head }}</h4>
            <ol class="senses">
              <li
                v-for="(meaning, j) in result.entry.meanings"
                :key="j"
              >
                {{ meaning }}
              </li>
            </ol>
          </article>
        </template>
      </section>

      <section v-if="dictionary.lineTerms.length > 0">
        <h3 class="group">この行の用語</h3>
        <!-- 一致したものはたたみ、要確認のものは広げておく -->
        <details
          v-for="(check, i) in dictionary.lineTerms"
          :key="`${dictionary.activeSource}:${i}`"
          class="pp-disclosure gloss"
          :open="needsLook(check)"
        >
          <summary>
            <span class="names">
              <span lang="en">{{ heading(check.entry.en) }}</span>
              <span class="brief">{{ brief(check) }}</span>
            </span>
            <span
              v-if="verdict(check)"
              class="pp-disclosure__count verdict"
              :class="verdict(check)?.tone"
            >
              <AppIcon :name="verdict(check)?.icon ?? 'check_circle'" />
              {{ verdict(check)?.word }}
            </span>
          </summary>
          <div class="pp-disclosure__body">
            <p
              v-if="verdict(check)"
              class="state-line"
              :class="verdict(check)?.tone"
            >
              <AppIcon :name="verdict(check)?.icon ?? 'check_circle'" />
              <span>{{ verdict(check)?.text }}</span>
            </p>
            <GlossaryBody :entry="check.entry" />
          </div>
        </details>
      </section>

      <LineEntries />

      <p
        v-if="
          dictionary.query.trim() === '' &&
          dictionary.lineTerms.length === 0 &&
          dictionary.lineEntries.length === 0
        "
        class="hint"
      >
        原文の単語を押すか語句を選択すると、辞書を検索する。
      </p>

      <p class="status">
        英和 {{ dictionary.status.dict }} ・ 英辞郎
        {{ dictionary.eijiroStatus }} ・ 用語集 {{ dictionary.status.glossary }}
      </p>
    </div>
  </aside>
</template>

<style scoped>
/* 題の帯は、隣のつまみの帯と同じ高さにして、下の線を揃える */
.pp-side__head {
  min-height: var(--control-md);
}

.body {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  padding: var(--space-3);
  overscroll-behavior: contain;
  font-size: 14px;
  line-height: 20px;
}

.search {
  display: flex;
  gap: var(--space-2);
}

.search > .pp-search {
  flex: 1 1 0;
}

.group {
  margin: 0 0 var(--space-1);
  font-size: 14px;
  line-height: 20px;
  font-weight: 700;
}

.hit {
  padding: var(--space-2) 0;
  box-shadow: inset 0 var(--border-thin) 0 var(--line);
}

.hit h4 {
  margin: 0 0 var(--space-1);
  font-size: 16px;
  line-height: 24px;
}

/* どの辞書の項目か */
.from {
  color: var(--mute);
  font-size: 12px;
  line-height: 16px;
}

.senses {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

.senses li {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.pos {
  margin-inline-end: var(--space-1);
  color: var(--mute);
  font-size: 12px;
}

.hint {
  color: var(--mute);
}

.status {
  margin-top: auto;
  color: var(--mute);
  font-size: 12px;
  line-height: 16px;
}

/* 見出しは、英語と訳語を上下に並べる。長い語は折り返す */
.gloss > summary {
  padding-block: var(--space-1);
  font-weight: 400;
}

.names {
  display: grid;
  flex: 1 1 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.brief {
  font-weight: 700;
}

.verdict {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--fg);
  white-space: nowrap;
}

.pp-disclosure__body {
  display: grid;
  gap: var(--space-1);
}
</style>
