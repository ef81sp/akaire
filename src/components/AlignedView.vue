<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";

import type { AlignedRow } from "@/logic/diff/alignLines";

import { autosize, useLineEdit } from "@/composables/useLineEdit";
import { splitIndent } from "@/logic/diff/skeleton";
import { useDictionary } from "@/stores/dictionary";
import { useWorkspace } from "@/stores/workspace";

import AppIcon from "./AppIcon.vue";
import DiffText from "./DiffText.vue";
import LineText from "./LineText.vue";

const workspace = useWorkspace();
const dictionary = useDictionary();

const file = computed(() => workspace.file);
/** 編集中の訳文の行（添字） */
const editing = ref<number | null>(null);
const editStart = ref<string | null>(null);
const {
  shown,
  isEdited,
  applyInput,
  revert: revertEdit,
  lookupAtPoint,
} = useLineEdit();
/** 注目している行（rows の添字）。1 行表示と共有する */
const active = computed({
  get: () => workspace.cursor,
  set: (index) => {
    workspace.cursor = index;
  },
});
const editor = ref<HTMLTextAreaElement[]>([]);

const scroller = ref<HTMLElement>();

const nextFrame = (): Promise<number> =>
  new Promise((resolve) => {
    requestAnimationFrame(resolve);
  });
const CENTER_TRIES = 6;

/**
 * 注目している行を、画面の縦の中央に出す。
 * 画面外の行は高さを見積もりで置いている（content-visibility）ので、動かしたあとに
 * 実際の高さが決まって位置がずれる。ずれなくなるまで数回やり直す。
 */
async function centerActive(): Promise<void> {
  await nextTick();
  const box = scroller.value;
  const row = box?.querySelector<HTMLElement>(
    `.row[data-index="${active.value ?? 0}"]`,
  );
  if (!box || !row) {
    return;
  }
  for (let i = 0; i < CENTER_TRIES; i++) {
    const before = box.scrollTop;
    row.scrollIntoView({ block: "center" });
    // oxlint-disable-next-line no-await-in-loop -- 1 コマずつ、高さが決まるのを待つ
    await nextFrame();
    if (i > 0 && Math.abs(box.scrollTop - before) < 1) {
      break;
    }
  }
}

onMounted(centerActive);

watch(file, (next, prev) => {
  if (next?.path !== prev?.path) {
    editing.value = null;
  }
  // ファイルを開いたときと、読み込み直したときに、覚えている行へ戻る
  centerActive();
});

const targetLabel = computed(() => `PR #${workspace.pull?.number ?? ""}`);

const KIND_LABEL: Partial<Record<AlignedRow["kind"], string>> = {
  mismatch: "タグの並びが原文と異なる",
  sourceOnly: "訳文に対応する行がない",
  targetOnly: "原文に対応する行がない",
};

// 訳文を書き換えたら、用語の確認をやり直す
watch(
  () => (dictionary.activeLine === null ? null : shown(dictionary.activeLine)),
  (line) => {
    dictionary.activeTarget = line;
  },
);

function activate(index: number): void {
  active.value = index;
}

// 注目している行が替わったら（行を押したとき、下の「前へ」「次へ」で動かしたとき）、
// その行の用語を辞書に出し、画面の外にあれば見える位置まで送る
watch(
  [active, file],
  async ([index]) => {
    showTerms(index ?? 0);
    await nextTick();
    scroller.value
      ?.querySelector(`.row[data-index="${index ?? 0}"]`)
      ?.scrollIntoView({ block: "nearest" });
  },
  { immediate: true },
);

function showTerms(index: number): void {
  const row = file.value?.rows[index];
  dictionary.activeSource =
    row?.source === null || row === undefined
      ? ""
      : (file.value?.source[row.source] ?? "");
  dictionary.activeTarget =
    row?.target === null || row === undefined ? null : shown(row.target);
  dictionary.activeLine = row?.target ?? null;
}

async function startEdit(index: number): Promise<void> {
  activate(index);
  const line = file.value?.rows[index].target ?? null;
  if (line === null || !workspace.canEdit(line)) {
    editing.value = null;
    return;
  }
  if (editing.value === line) {
    return;
  }
  // Esc で戻す先。編集に入る前からあった書き換えは残す
  editStart.value = shown(line);
  editing.value = line;
  await nextTick();
  const [el] = editor.value;
  if (el) {
    autosize(el);
    el.focus({ preventScroll: true });
  }
}

function onInput(event: Event, line: number): void {
  applyInput(event.target as HTMLTextAreaElement, line);
}

function onKeydown(event: KeyboardEvent, index: number, line: number): void {
  // 日本語入力の確定の Enter は無視する
  if (event.isComposing || event.keyCode === 229) {
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    const rows = file.value?.rows ?? [];
    const next = rows.findIndex(
      (row, i) =>
        i > index &&
        row.target !== null &&
        row.kind !== "same" &&
        workspace.canEdit(row.target),
    );
    if (next === -1) {
      editing.value = null;
    } else {
      startEdit(next);
    }
  } else if (event.key === "Escape") {
    event.preventDefault();
    if (editStart.value !== null) {
      workspace.setEdit(line, editStart.value);
    }
    editing.value = null;
  }
}

function revert(line: number): void {
  revertEdit(line);
  editing.value = null;
}

function onSourceClick(event: MouseEvent, index: number): void {
  activate(index);
  lookupAtPoint(event);
}
</script>

<template>
  <section
    ref="scroller"
    class="aligned"
    aria-label="対訳"
  >
    <div
      v-if="!file"
      class="empty"
    >
      <template v-if="workspace.busy">
        <span class="pp-loading">{{ workspace.busy }}中</span>
      </template>
      <template v-else>
        <AppIcon name="inbox" />
        <h2>ファイル未選択</h2>
        <p>PR とファイルを選択すると、原文と訳文を並べて表示する。</p>
      </template>
    </div>
    <template v-else>
      <header class="heads">
        <div class="head">
          <b>原文</b>
          <span lang="en">{{ file.sourceLabel }}</span>
          <span
            v-if="file.sourceNote"
            class="state-line is-warn"
          >
            <AppIcon name="warning" />
            <span>{{ file.sourceNote }}</span>
          </span>
        </div>
        <div class="head">
          <b>訳文</b>
          {{ targetLabel }}
        </div>
      </header>
      <!-- いまの行は accent の面になる。上に載る文字と印は、light の色で読む -->
      <div
        v-for="(row, index) in file.rows"
        :key="index"
        class="row"
        :data-index="index"
        :data-theme="active === index ? 'light' : undefined"
        :aria-current="active === index ? 'true' : undefined"
        :class="[row.kind, { active: active === index }]"
      >
        <span class="num">
          {{ row.source === null ? "" : row.source + 1 }}
          <span
            v-if="KIND_LABEL[row.kind]"
            class="mark"
            :title="KIND_LABEL[row.kind]"
          >
            要確認
          </span>
        </span>
        <div
          v-if="row.source !== null"
          class="cell source"
          lang="en"
          @click="onSourceClick($event, index)"
        >
          <LineText :line="file.source[row.source]" />
        </div>
        <div
          v-else
          class="cell void"
        ></div>

        <span class="num">
          {{ row.target === null ? "" : row.target + 1 }}
          <span
            v-if="isEdited(row.target)"
            class="mark"
          >
            下書き
          </span>
        </span>
        <div
          v-if="row.target !== null"
          class="cell target"
          :class="{ locked: !workspace.canEdit(row.target) }"
          :tabindex="
            workspace.canEdit(row.target) && editing !== row.target
              ? 0
              : undefined
          "
          :role="workspace.canEdit(row.target) ? 'group' : undefined"
          :aria-label="
            workspace.canEdit(row.target)
              ? `${row.target + 1} 行目の訳文（Enter で書き換える）`
              : undefined
          "
          @click="startEdit(index)"
          @keydown.enter.self.prevent="startEdit(index)"
          @keydown.space.self.prevent="startEdit(index)"
        >
          <textarea
            v-if="editing === row.target"
            ref="editor"
            class="editor"
            rows="1"
            :aria-label="`${row.target + 1} 行目の訳文`"
            :value="splitIndent(shown(row.target)).body"
            enterkeyhint="next"
            @input="onInput($event, row.target)"
            @keydown="onKeydown($event, index, row.target)"
          ></textarea>
          <DiffText
            v-else-if="isEdited(row.target)"
            :before="file.target[row.target]"
            :after="shown(row.target)"
          />
          <LineText
            v-else
            :line="shown(row.target)"
          />
        </div>
        <div
          v-else
          class="cell void"
        ></div>

        <div
          v-if="
            row.target !== null &&
            (active === index ||
              workspace.commentsByLine.has(row.target + 1) ||
              workspace.draft?.notes[row.target] !== undefined)
          "
          class="below"
          data-density="compact"
        >
          <p
            v-if="active === index && KIND_LABEL[row.kind]"
            class="state-line is-warn"
          >
            <AppIcon name="warning" />
            <span>{{ KIND_LABEL[row.kind] }}</span>
          </p>
          <article
            v-for="comment in workspace.commentsByLine.get(row.target + 1)"
            :key="comment.id"
            class="comment"
          >
            <b>{{ comment.author }}</b>
            <span class="comment-body">{{ comment.body }}</span>
          </article>
          <p
            v-if="!workspace.canEdit(row.target)"
            class="state-line"
          >
            PR の差分にない行にはコメントできない
          </p>
          <input
            v-else-if="
              active === index ||
              workspace.draft?.notes[row.target] !== undefined
            "
            type="text"
            class="pp-input"
            placeholder="コメントを入力"
            :aria-label="`${row.target + 1} 行目へのコメント`"
            :value="workspace.draft?.notes[row.target] ?? ''"
            @input="
              workspace.setNote(
                row.target,
                ($event.target as HTMLInputElement).value,
              )
            "
          />
          <button
            v-if="active === index && isEdited(row.target)"
            type="button"
            class="pp-button revert"
            @click="revert(row.target)"
          >
            <AppIcon name="undo" />
            変更を破棄
          </button>
        </div>
        <div
          v-else-if="active === index && KIND_LABEL[row.kind]"
          class="below"
        >
          <p class="state-line is-warn">
            <AppIcon name="warning" />
            <span>{{ KIND_LABEL[row.kind] }}</span>
          </p>
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.aligned {
  --num: 56px;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--bg);
  -webkit-overflow-scrolling: touch;
}

.empty {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--space-3);
  min-height: 100%;
  padding: var(--space-6) var(--space-4);
  text-align: center;
}

.empty > .pp-icon {
  color: var(--mute);
  font-size: var(--control-lg);
}

.empty h2 {
  margin: 0;
  font-size: 20px;
  line-height: 28px;
}

.heads {
  position: sticky;
  top: 0;
  z-index: 1;
  display: grid;
  grid-template-columns: 1fr 1fr;
  background: var(--tint);
  box-shadow: inset 0 calc(-1 * var(--border-thin)) 0 var(--line);
  font-size: 14px;
  line-height: 20px;
}

.head {
  padding: var(--space-2) var(--space-3) var(--space-2) var(--num);
  overflow-wrap: anywhere;
}

.head b {
  margin-inline-end: var(--space-2);
}

.row {
  display: grid;
  grid-template-columns: var(--num) minmax(0, 1fr) var(--num) minmax(0, 1fr);
  box-shadow: inset 0 calc(-1 * var(--border-thin)) 0 var(--line);
  content-visibility: auto;
  contain-intrinsic-size: auto 32px;
}

/* いまの行は、塗りと左の線の両方で示す */
.row.active {
  background: var(--accent);
  box-shadow:
    inset var(--space-1) 0 0 var(--on-accent),
    inset 0 calc(-1 * var(--border-thin)) 0 var(--line);
  color: var(--on-accent);
  /* 補足の文字も、塗りの上で読める色にする */
  --mute: var(--on-accent);
}

.num {
  display: grid;
  align-content: start;
  justify-items: end;
  padding: var(--space-1) var(--space-2) 0 0;
  color: var(--mute);
  font-size: 12px;
  line-height: 28px;
  font-variant-numeric: tabular-nums;
  user-select: none;
}

/* 行の外に置く語。タグの並びの違いなどの要確認と、書き換えた行の下書き */
.mark {
  color: var(--fg);
  font-weight: 700;
  line-height: 16px;
}

.cell {
  min-height: var(--control-sm);
  padding: var(--space-1) var(--space-3);
  font-size: 16px;
}

.source {
  /* 行送りは訳文と同じにして、左右の行の位置を揃える */
  line-height: 28px;
  cursor: help;
}

.target {
  box-shadow: inset var(--border-thin) 0 0 var(--line);
  line-height: 28px;
  cursor: text;
}

.target.locked {
  cursor: default;
}

/* 原文と同じ行（タグだけの行や未訳の行）は控えめにする */
.same .cell {
  color: var(--mute);
}

.void {
  background: var(--tint);
}

.editor {
  display: block;
  width: 100%;
  min-height: 0;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  resize: none;
  overflow: hidden;
}

.editor:focus-visible {
  outline: none;
}

.target:has(.editor) {
  background: var(--raised);
  outline: var(--focus-width) solid var(--focus);
  outline-offset: calc(-1 * var(--focus-width));
}

.below {
  grid-column: 4;
  display: grid;
  gap: var(--space-2);
  padding: 0 var(--space-3) var(--space-2);
  box-shadow: inset var(--border-thin) 0 0 var(--line);
  font-size: 14px;
  line-height: 20px;
}

.sourceOnly .below {
  grid-column: 2;
  box-shadow: none;
}

.comment {
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius);
  background: var(--tint);
}

.comment-body {
  display: block;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.revert {
  justify-self: start;
}

/* 狭い画面では、原文と訳文を 1 つの行の中で上下に積む */
@media (max-width: 767px) {
  .heads {
    display: none;
  }

  .row {
    grid-template-columns: var(--num) minmax(0, 1fr);
  }

  .target,
  .below {
    box-shadow: none;
  }

  .below,
  .sourceOnly .below {
    grid-column: 2;
  }
}
</style>
