<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";

import type { AlignedRow } from "@/logic/diff/alignLines";

import HeadingTrail from "@/components/HeadingTrail.vue";
import { autosize, useLineEdit } from "@/composables/useLineEdit";
import { usePager } from "@/composables/usePager";
import { fixTarget } from "@/logic/dict/termCheck";
import { splitIndent } from "@/logic/diff/skeleton";
import { headingTrail, type Heading } from "@/logic/headings";
import { useDictionary } from "@/stores/dictionary";
import { useSettings } from "@/stores/settings";
import { useWorkspace } from "@/stores/workspace";

import AppIcon from "./AppIcon.vue";
import DiffText from "./DiffText.vue";
import LineText from "./LineText.vue";

const workspace = useWorkspace();
const dictionary = useDictionary();
const { shown, isEdited, applyInput, revert, lookupAtPoint } = useLineEdit();

const file = computed(() => workspace.file);
const editing = ref(false);
const editStart = ref<string | null>(null);
const editor = ref<HTMLTextAreaElement>();

const KIND_LABEL: Partial<Record<AlignedRow["kind"], string>> = {
  mismatch: "タグの並びが原文と異なる",
  sourceOnly: "訳文に対応する行がない",
  targetOnly: "原文に対応する行がない",
};

const { pages, page, go, jump: jumpTo } = usePager();

const rowAt = (offset: number): AlignedRow | null => {
  const index = pages.value[page.value + offset];
  return index === undefined ? null : (file.value?.rows[index] ?? null);
};
const row = computed(() => rowAt(0));
const before = computed(() => rowAt(-1));
const after = computed(() => rowAt(1));

const sourceLine = (r: AlignedRow | null): string | null =>
  r === null || r.source === null ? null : (file.value?.source[r.source] ?? "");
const targetLine = (r: AlignedRow | null): string | null =>
  r === null || r.target === null ? null : shown(r.target);

/** 相手のいない行でも見出しを出せるよう、近い行の位置で代用する */
const trail = (
  lines: readonly string[] | undefined,
  side: "source" | "target",
): Heading[] => {
  if (!lines) {
    return [];
  }
  const rows = file.value?.rows ?? [];
  for (let i = pages.value[page.value] ?? 0; i >= 0; i--) {
    const at = rows[i]?.[side];
    if (at !== null && at !== undefined) {
      return headingTrail(lines, at);
    }
  }
  return [];
};
const sourceTrail = computed(() => trail(file.value?.source, "source"));
const targetTrail = computed(() => trail(file.value?.target, "target"));

/** 本文の枠の中で、用語集の用語に当たる範囲 */
const terms = computed(() => {
  const source = sourceLine(row.value);
  const line = targetLine(row.value);
  return dictionary.analyze(
    splitIndent(source ?? "").body,
    line === null ? null : splitIndent(line).body,
  );
});

const target = computed(() => row.value?.target ?? null);

/** 用語集の訳語に機械的に直せる箇所。訳文の枠の下に「用語を直す」ボタンを出す */
const fixes = computed(() => {
  const line = target.value;
  if (line === null || !workspace.canEdit(line)) {
    return [];
  }
  const { indent, body } = splitIndent(shown(line));
  return terms.value.checks.flatMap((check) => {
    const fixed = fixTarget(body, check);
    return fixed === null
      ? []
      : [{ from: check.found, to: check.entry.ja, text: indent + fixed }];
  });
});

/** 訳文を書き換えた下書きにする。レビューを送るときに suggestion になる */
function applyFix(text: string): void {
  if (target.value !== null) {
    workspace.setEdit(target.value, text);
  }
}
const canEdit = computed(
  () => target.value !== null && workspace.canEdit(target.value),
);
const existing = computed(() =>
  target.value === null
    ? []
    : (workspace.commentsByLine.get(target.value + 1) ?? []),
);

// ページが変わったら、その行の用語を辞書に出し、編集を閉じる
// 訳文を書き換えたら、用語の確認をやり直す
watch(
  () => targetLine(row.value),
  (line) => {
    dictionary.activeTarget = line;
  },
);

watch(
  [row, file],
  () => {
    editing.value = false;
    dictionary.activeSource = sourceLine(row.value) ?? "";
    dictionary.activeTarget = targetLine(row.value);
    dictionary.activeLine = row.value?.target ?? null;
  },
  { immediate: true },
);

const spread = ref<HTMLElement>();
/** 直前のページ送りの向き。カードを送る向きを決める */
const turned = ref<"next" | "prev" | null>(null);
watch(page, (now, previous) => {
  turned.value = now > previous ? "next" : "prev";
});
// ファイルを開き直したときは動かさない
watch(
  () => file.value?.path,
  () => {
    turned.value = null;
  },
);

function jump(event: Event): void {
  jumpTo(Number((event.target as HTMLInputElement).value) - 1);
}

async function startEdit(): Promise<void> {
  if (!canEdit.value || editing.value) {
    return;
  }
  // Esc で戻す先。編集に入る前からあった書き換えは残す
  editStart.value = target.value === null ? null : shown(target.value);
  editing.value = true;
  await nextTick();
  if (editor.value) {
    autosize(editor.value);
    editor.value.focus({ preventScroll: true });
  }
}

const noteField = ref<HTMLTextAreaElement>();
// コメント欄を、書いてある行数に合わせた高さにする（ページを送ったときと、下書きを読み込んだとき）
watch(
  () => [
    noteField.value,
    target.value === null ? "" : workspace.draft?.notes[target.value],
  ],
  () => {
    if (noteField.value) {
      autosize(noteField.value);
    }
  },
  { flush: "post" },
);

function onNoteInput(event: Event, line: number): void {
  const el = event.target as HTMLTextAreaElement;
  autosize(el);
  workspace.setNote(line, el.value);
}

function onEditorKeydown(event: KeyboardEvent): void {
  // 日本語入力の確定の Enter は無視する
  if (event.isComposing || event.keyCode === 229) {
    return;
  }
  if (event.key === "Enter") {
    event.preventDefault();
    go(1);
  } else if (event.key === "Escape" && target.value !== null) {
    event.preventDefault();
    if (editStart.value !== null) {
      workspace.setEdit(target.value, editStart.value);
    }
    editing.value = false;
  }
}

const typing = (el: EventTarget | null): boolean =>
  el instanceof HTMLElement &&
  el.closest("input, textarea, select, dialog") !== null;

function onKeydown(event: KeyboardEvent): void {
  if (typing(event.target) || document.querySelector("dialog[open]")) {
    return;
  }
  if (event.key === "ArrowRight" || event.key === "PageDown") {
    event.preventDefault();
    go(1);
  } else if (event.key === "ArrowLeft" || event.key === "PageUp") {
    event.preventDefault();
    go(-1);
  }
}

const SWIPE_DISTANCE = 60;
const WHEEL_DISTANCE = 50;
/** これだけ入力が途切れたら、ひと払いが終わったとみなす */
const WHEEL_QUIET = 100;
/** 送った直後は、勢いの揺れを新しい払いと取り違えないよう、この時間は判定しない */
const WHEEL_SETTLE = 150;
/** 慣性は弱まり続ける。これ以上強まったら、新しく払ったとみなす */
const WHEEL_PUSH = 8;
const WHEEL_PUSH_MIN = 25;

/**
 * カードか、その下側（次の行とコメント）がはみ出していて、その向きにまだスクロールできるか。
 * できる間はページを送らない
 */
function canScroll(direction: number): boolean {
  const card = spread.value;
  const areas = [card, card?.querySelector(".below")];
  return areas.some(
    (el) =>
      el instanceof HTMLElement &&
      (direction > 0
        ? el.scrollTop + el.clientHeight < el.scrollHeight - 1
        : el.scrollTop > 0),
  );
}

let wheelSum = 0;
/** 1 ページ送ったあとは、そのひと払い（慣性を含む）が終わるまで次を送らない */
let wheelHeld = false;
let wheelTurnedAt = 0;
let wheelLastAt = 0;
let wheelLastSize = 0;

/**
 * 2 本指のスワイプやホイールでページを送る。下か右へスクロールすると次の行。
 * ひと払いで送るのは 1 ページだけにする。
 */
function onWheel(event: WheelEvent): void {
  const horizontal = Math.abs(event.deltaX) > Math.abs(event.deltaY);
  const delta = horizontal ? event.deltaX : event.deltaY;
  if (typing(event.target) || (!horizontal && canScroll(delta))) {
    return;
  }
  // 横のスワイプでブラウザの「戻る」「進む」が動かないようにする
  event.preventDefault();

  const now = event.timeStamp;
  const size = Math.abs(delta);
  const paused = now - wheelLastAt > WHEEL_QUIET;
  const pushedAgain =
    now - wheelTurnedAt > WHEEL_SETTLE &&
    size >= WHEEL_PUSH_MIN &&
    size > wheelLastSize + WHEEL_PUSH;
  wheelLastAt = now;
  wheelLastSize = size;

  if (paused || (wheelHeld && pushedAgain)) {
    wheelHeld = false;
    wheelSum = 0;
  }
  if (wheelHeld) {
    return;
  }
  wheelSum += delta;
  if (Math.abs(wheelSum) >= WHEEL_DISTANCE) {
    go(wheelSum > 0 ? 1 : -1);
    wheelHeld = true;
    wheelTurnedAt = now;
  }
}

let startX = 0;
let startY = 0;
/** 触れた時点で、上と下にスクロールできたか */
let scrollable = { up: false, down: false };

function onTouchStart(event: TouchEvent): void {
  const [touch] = event.changedTouches;
  startX = touch.clientX;
  startY = touch.clientY;
  scrollable = { up: canScroll(-1), down: canScroll(1) };
}

/**
 * 払っている間、画面全体が引っ張られて動くのを止める。
 * 欄の中をスクロールできる向きのときは、そのスクロールを生かす。
 */
function onTouchMove(event: TouchEvent): void {
  if (
    !event.cancelable ||
    typing(event.target) ||
    window.getSelection()?.isCollapsed === false
  ) {
    return;
  }
  const [touch] = event.changedTouches;
  const dx = touch.clientX - startX;
  const dy = touch.clientY - startY;
  const vertical = Math.abs(dy) > Math.abs(dx);
  if (!vertical || !(dy < 0 ? scrollable.down : scrollable.up)) {
    event.preventDefault();
  }
}

/**
 * 横か縦に払ったらページを送る。左か上へ払うと次の行。
 * 入力中と、語句を選択している間は送らない。縦は、欄をそれ以上スクロールできないときだけ送る。
 */
function onTouchEnd(event: TouchEvent): void {
  const [touch] = event.changedTouches;
  const dx = touch.clientX - startX;
  const dy = touch.clientY - startY;
  if (typing(event.target) || window.getSelection()?.isCollapsed === false) {
    return;
  }
  if (Math.abs(dx) >= SWIPE_DISTANCE && Math.abs(dx) > Math.abs(dy) * 2) {
    go(dx < 0 ? 1 : -1);
  } else if (
    Math.abs(dy) >= SWIPE_DISTANCE &&
    Math.abs(dy) > Math.abs(dx) * 2 &&
    !(dy < 0 ? scrollable.down : scrollable.up)
  ) {
    go(dy < 0 ? 1 : -1);
  }
}

// 表題と見出しの高さ。カードの上側にその分の場所を空けるのに使う
const head = ref<HTMLElement>();
const headHeight = ref(0);
const headObserver = new ResizeObserver(([entry]) => {
  headHeight.value = entry.target.getBoundingClientRect().height;
});
watch(head, (el, old) => {
  if (old) {
    headObserver.unobserve(old);
  }
  if (el) {
    headObserver.observe(el);
  }
});
onBeforeUnmount(() => headObserver.disconnect());

/*
 * 表示エリアの中央と、画面の中央との差。表示エリアは上の帯の分だけ下に寄っているので、
 * 本文の枠と矢印をこの分だけ上げると、画面の縦の中央に来る
 */
const { settings: prefs } = useSettings();
const area = ref<HTMLElement>();
const lift = ref(0);
const arrowLift = ref(0);
function measureLift(): void {
  const el = area.value;
  const card = el?.querySelector('.card:not([class*="-leave-"])');
  const stage = card?.parentElement;
  if (!el || !card || !stage) {
    return;
  }
  const rect = el.getBoundingClientRect();
  const center = rect.top + rect.height / 2;
  const wanted = Math.max(0, center - window.innerHeight / 2);
  /*
   * 上げてよい量は、いまの配置からではなく寸法から求める（上げた結果で測り直しても変わらないように）。
   * 上げないときの上の段の高さから、表題と見出し、前の行の分を引いた残りが、上げられる量になる。
   */
  const style = getComputedStyle(card);
  const rows = style.gridTemplateRows.split(" ").map(parseFloat);
  let room = 0;
  if (rows.length === 3) {
    const pad = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const gap = parseFloat(style.rowGap) || 0;
    const share = (stage.clientHeight - pad - rows[1] - 2 * gap) / 2;
    const above = Math.max(
      0,
      ...[...card.querySelectorAll(".above")].map(
        (cell) => cell.getBoundingClientRect().height,
      ),
    );
    // 前後の行を表示しない設定では、前の行の分を空けなくてよい
    room = share - headHeight.value - (prefs.context ? above : 0);
  }
  lift.value = Math.floor(Math.max(0, Math.min(wanted, room)));
  // 矢印は、置き直したあとの枠の中央に合わせる（枠が中央より下にあるときは負になる）
  nextTick(() => {
    const box = card.querySelector(".current");
    if (box) {
      const boxRect = box.getBoundingClientRect();
      arrowLift.value = center - (boxRect.top + boxRect.height / 2);
    }
  }).catch(() => undefined);
}
const areaObserver = new ResizeObserver(measureLift);
watch(area, (el, old) => {
  if (old) {
    areaObserver.unobserve(old);
  }
  if (el) {
    areaObserver.observe(el);
  }
});
// 行が変わると枠の高さも変わるので、描き直したあとに測り直す
watch([page, file, headHeight, () => prefs.context], measureLift, {
  flush: "post",
});
onMounted(() => window.addEventListener("resize", measureLift));
onBeforeUnmount(() => {
  areaObserver.disconnect();
  window.removeEventListener("resize", measureLift);
});

onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));
</script>

<template>
  <section
    class="paged"
    aria-label="対訳（1 行ずつ）"
    @touchstart.passive="onTouchStart"
    @touchmove="onTouchMove"
    @touchend.passive="onTouchEnd"
    @wheel="onWheel"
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
        <p>PR とファイルを選択すると、原文と訳文を 1 行ずつ表示する。</p>
      </template>
    </div>
    <div
      v-else-if="!row"
      class="empty"
    >
      <AppIcon name="check_circle" />
      <h2>差分なし</h2>
      <p>このファイルに原文と異なる行はない。</p>
    </div>
    <template v-else>
      <div class="pager">
        <input
          type="range"
          min="1"
          :max="pages.length"
          :value="page + 1"
          aria-label="行の移動"
          :aria-valuetext="`${page + 1} / ${pages.length}`"
          @input="jump"
        />
        <output aria-live="polite">{{ page + 1 }} / {{ pages.length }}</output>
      </div>

      <div
        ref="area"
        class="spread"
        :class="{ bare: !prefs.context }"
        :style="{
          '--head': `${headHeight}px`,
          '--lift': `${lift}px`,
          '--arrow-lift': `${arrowLift}px`,
        }"
      >
        <button
          type="button"
          class="turn"
          aria-label="前の行"
          :disabled="page === 0"
          @click="go(-1)"
        >
          <AppIcon name="chevron_left" />
        </button>

        <div class="sheet">
          <!-- 表題と見出しはページを送っても動かさない -->
          <div
            ref="head"
            class="pair fixed"
          >
            <div lang="en">
              <p class="label">
                <b lang="ja">原文</b>
                {{ file.sourceLabel }}
                <span
                  v-if="row.source !== null"
                  class="lineno"
                  lang="ja"
                >
                  {{ row.source + 1 }} 行目
                </span>
              </p>
              <p
                v-if="file.sourceNote"
                class="state-line is-warn note"
                lang="ja"
                :title="file.sourceNote"
              >
                <AppIcon name="warning" />
                <span>{{ file.sourceNote }}</span>
              </p>
            </div>
            <div>
              <p class="label">
                <b>訳文</b>
                PR #{{ workspace.pull?.number }}
                <span
                  v-if="target !== null"
                  class="lineno"
                >
                  {{ target + 1 }} 行目
                </span>
              </p>
            </div>
            <HeadingTrail
              :headings="sourceTrail"
              label="原文の見出し"
              lang="en"
            />
            <HeadingTrail
              :headings="targetTrail"
              label="訳文の見出し"
            />
          </div>

          <div class="stage">
            <Transition :name="turned ?? 'still'">
              <div
                :key="page"
                ref="spread"
                class="pair card"
              >
                <div
                  class="context above"
                  lang="en"
                >
                  <LineText
                    v-if="sourceLine(before) !== null"
                    :line="splitIndent(sourceLine(before) ?? '').body"
                  />
                </div>
                <div class="context above">
                  <LineText
                    v-if="targetLine(before) !== null"
                    :line="splitIndent(targetLine(before) ?? '').body"
                  />
                </div>

                <div
                  v-if="sourceLine(row) !== null"
                  class="current source"
                  lang="en"
                  @click="lookupAtPoint"
                >
                  <LineText
                    :line="splitIndent(sourceLine(row) ?? '').body"
                    :against="targetLine(row) ?? undefined"
                    :marks="terms.sourceMarks"
                  />
                </div>
                <div
                  v-else
                  class="current void"
                >
                  対応する行なし
                </div>
                <div
                  v-if="target !== null"
                  class="current target"
                  :class="{
                    edited: isEdited(target),
                    locked: !canEdit,
                    editing,
                  }"
                  :tabindex="canEdit && !editing ? 0 : undefined"
                  :role="canEdit ? 'group' : undefined"
                  :aria-label="
                    canEdit
                      ? `${target + 1} 行目の訳文（Enter で書き換える）`
                      : undefined
                  "
                  @click="startEdit"
                  @keydown.enter.self.prevent="startEdit"
                  @keydown.space.self.prevent="startEdit"
                >
                  <textarea
                    v-if="editing"
                    ref="editor"
                    class="editor"
                    rows="1"
                    :aria-label="`${target + 1} 行目の訳文`"
                    :value="splitIndent(shown(target)).body"
                    enterkeyhint="next"
                    @input="
                      applyInput($event.target as HTMLTextAreaElement, target)
                    "
                    @keydown="onEditorKeydown"
                    @blur="editing = false"
                  ></textarea>
                  <DiffText
                    v-else-if="isEdited(target)"
                    :before="file.target[target]"
                    :after="shown(target)"
                  />
                  <LineText
                    v-else
                    :line="splitIndent(shown(target)).body"
                    :against="sourceLine(row) ?? undefined"
                    :marks="terms.targetMarks"
                  />
                </div>
                <div
                  v-else
                  class="current void"
                >
                  対応する行なし
                </div>

                <div class="pair below">
                  <div
                    class="context"
                    lang="en"
                  >
                    <LineText
                      v-if="sourceLine(after) !== null"
                      :line="splitIndent(sourceLine(after) ?? '').body"
                    />
                  </div>
                  <div class="context">
                    <LineText
                      v-if="targetLine(after) !== null"
                      :line="splitIndent(targetLine(after) ?? '').body"
                    />
                  </div>

                  <div class="foot"></div>
                  <div
                    class="foot"
                    data-density="compact"
                  >
                    <p
                      v-if="KIND_LABEL[row.kind]"
                      class="state-line is-warn"
                    >
                      <AppIcon name="warning" />
                      <span>{{ KIND_LABEL[row.kind] }}</span>
                    </p>
                    <template v-if="target !== null">
                      <article
                        v-for="comment in existing"
                        :key="comment.id"
                        class="comment"
                      >
                        <b>{{ comment.author }}</b>
                        <span class="comment-body">{{ comment.body }}</span>
                      </article>
                      <p
                        v-if="!canEdit"
                        class="state-line"
                      >
                        PR の差分にない行にはコメントできない
                      </p>
                      <template v-else>
                        <p
                          v-for="(fix, i) in fixes"
                          :key="i"
                          class="fix"
                        >
                          <span>
                            「{{ fix.from.join("」「") }}」→「{{ fix.to }}」
                          </span>
                          <button
                            type="button"
                            class="pp-button"
                            @click="applyFix(fix.text)"
                          >
                            <AppIcon name="spellcheck" />
                            用語を修正
                          </button>
                        </p>
                        <textarea
                          ref="noteField"
                          class="pp-textarea note-field"
                          rows="1"
                          placeholder="コメントを入力"
                          :aria-label="`${target + 1} 行目へのコメント`"
                          :value="workspace.draft?.notes[target] ?? ''"
                          @input="onNoteInput($event, target)"
                        ></textarea>
                        <button
                          v-if="isEdited(target)"
                          type="button"
                          class="pp-button revert"
                          @click="
                            revert(target);
                            editing = false;
                          "
                        >
                          <AppIcon name="undo" />
                          変更を破棄
                        </button>
                      </template>
                    </template>
                  </div>
                </div>
              </div>
            </Transition>
          </div>
        </div>

        <button
          type="button"
          class="turn"
          aria-label="次の行"
          :disabled="page === pages.length - 1"
          @click="go(1)"
        >
          <AppIcon name="chevron_right" />
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped>
.paged {
  /* 横のスワイプでブラウザの履歴が動かないようにする */
  overscroll-behavior-x: none;
  display: grid;
  /* つまみは上に置く。下端に置くと、iPad のアプリ切り替えの操作とぶつかる */
  grid-template-rows: auto minmax(0, 1fr);
  min-height: 0;
  background: var(--bg);
}

/* 中身がないときは、理由と次にすることを中央に置く */
.empty {
  grid-row: 1 / -1;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--space-3);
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

/*
 * カードを表示エリアの高さいっぱいに置き、表題と見出しはその上端に重ねる。
 * 本文の枠は、表示エリア全体の縦の中央に来る。
 */
.spread {
  position: relative;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
}

/*
 * 行を送る矢印。表示エリアの左右の端に、高さいっぱいで置く。
 * 矢印の中央は、中央に置いた本文の枠と揃う。
 * アイコンだけのボタンはデザインシステムの例外（本文に場所を回すため）。名前は aria-label で付ける。
 */
.turn {
  grid-row: 1;
  display: grid;
  place-items: center;
  width: var(--control-md);
  margin: 0;
  /* 矢印を本文の枠の中央（場所があれば画面の縦の中央）に合わせる */
  padding: max(0px, calc(-2 * var(--arrow-lift, 0px))) 0
    max(0px, calc(2 * var(--arrow-lift, 0px)));
  border: 0;
  border-radius: var(--radius);
  background: transparent;
  color: var(--fg);
  cursor: pointer;
}

.turn:first-child {
  grid-column: 1;
}

.turn:last-child {
  grid-column: 3;
}

.turn > .pp-icon {
  font-size: var(--control-sm);
}

.turn:hover {
  background: var(--tint);
}

.turn:focus-visible {
  outline: var(--focus-width) solid var(--focus);
  outline-offset: calc(-1 * var(--focus-width));
}

.turn:disabled {
  background: transparent;
  opacity: 0.4;
  cursor: not-allowed;
}

/* 原文と訳文の境の線。左右の矢印は同じ幅なので、全体の中央が境になる */
.spread::before {
  content: "";
  position: absolute;
  inset: var(--space-2) auto var(--space-2) 50%;
  border-inline-start: var(--border-thin) solid var(--line);
}

/* 中身（表題・見出しとカード）を、上の格子に直接並べる */
.sheet {
  display: contents;
}

/*
 * 原文と訳文を左右に並べる 2 列。同じ段の 2 つを続けて置くので、
 * 言語で長さが違っても、段ごとに高いほうへ揃う。
 */
.pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-2) var(--space-6);
  align-content: start;
}

/* カードの上に重ねる。下をくぐる行が透けないよう、地を塗る */
.fixed {
  position: relative;
  z-index: 1;
  /*
   * いつも独立した描画の層にしておく。こうしないと、下をカードが動く間だけ層が分かれ、
   * 文字の位置が半ピクセルほどずれて見える（Safari）
   */
  will-change: transform;
  grid-column: 2;
  grid-row: 1;
  align-self: start;
  row-gap: var(--space-1);
  /* 左右はカードと同じ空きにして、列の位置を合わせる */
  padding: var(--space-2) var(--space-3) var(--space-1);
  background:
    linear-gradient(var(--line), var(--line)) center / var(--border-thin)
      calc(100% - var(--space-2)) no-repeat,
    var(--bg);
}

/* カードが出入りする場所。出入りする途中のカードは、ここで切り落とす */
.stage {
  position: relative;
  grid-column: 2;
  grid-row: 1;
  min-height: 0;
  overflow: hidden;
}

/*
 * ページを送ると、いまのカードが進む向きへ出ていき、次のカードが反対側から入ってくる。
 * カードは 1 枚ずつ場所いっぱいに敷き、互いの高さに影響させない（長い行のカードが
 * 入ってきても、出ていくカードの位置が動かない）。長いときは、カードの中でスクロールする。
 *
 * 本文の枠は縦の中央に置く。上下の余りを同じ高さにし、前の行は枠のすぐ上、
 * 次の行とコメントは枠のすぐ下に付ける。
 */
.card {
  position: absolute;
  inset: 0;
  /*
   * 上下の段は中身の長さに関係なく同じ高さにする。前後の行やコメントが長くても、
   * 本文の枠を中央から押し出さない
   */
  /*
   * 場所が余っていれば、カードを上へ広げて本文の枠を画面の縦の中央へ上げる。
   * 上げる量（--lift）は、前の行が表題と見出しに隠れない範囲で決めている。
   * 広げた分は上にはみ出すが、表示エリアが切り落とす。
   */
  top: calc(-2 * var(--lift, 0px));
  /* 上の段には、表題と見出しの分を必ず残す。足りないときはカードの中でスクロールする */
  /*
   * 中央の段は、本文の枠が中身の高さを保つようにする（auto だと残りの高さで頭打ちになり、
   * 長い行の文字が枠からはみ出す）。収まらないときは、カード全体がスクロールする。
   * 下の段は、コメント欄が潰れない高さを残す。
   */
  grid-template-rows:
    minmax(var(--head, 0px), 1fr)
    max-content
    minmax(auto, 1fr);
  align-content: stretch;
  /* 左右にも空きを取り、端の枠に付くフォーカスの輪が切り落とされないようにする */
  padding: var(--space-1) var(--space-3);
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* 前後の行を表示しない設定 */
/* 上の段は、消すと枠が上の段へ繰り上がるので、高さだけなくして場所を残す */
.bare .above {
  height: 0;
  overflow: hidden;
  visibility: hidden;
}

.bare .below > .context {
  display: none;
}

/* 上側には、重ねた表題と見出しの分の場所を空ける */
.context.above {
  align-self: end;
  margin-top: calc(var(--head, 0px) + 2 * var(--lift, 0px));
  /*
   * 表題と見出しの下に収まる行数だけ出す。収まらない分が上へはみ出すと、
   * 見出しの下から字の下端だけが覗く
   */
  min-height: 0;
  max-height: round(
    down,
    calc(100% - var(--head, 0px) - 2 * var(--lift, 0px)),
    20px
  );
}

/* 下側に収まらない分は、この中でスクロールする */
.below {
  grid-column: 1 / -1;
  /* コメント欄が潰れない高さを残す */
  min-height: calc(2 * var(--control-lg));
  /* はみ出しを切る範囲をカードの端まで広げ、コメント欄のフォーカスの輪が切れないようにする */
  margin: 0 calc(-1 * var(--space-3)) calc(-1 * var(--space-1));
  padding: 0 var(--space-3) var(--space-1);
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* 動きは、行が替わったという状態の変化だけに付ける */
.next-enter-active,
.next-leave-active,
.prev-enter-active,
.prev-leave-active {
  transition: transform 0.1s ease-in;
}

.next-enter-from,
.prev-leave-to {
  transform: translateX(100%);
}

.next-leave-to,
.prev-enter-from {
  transform: translateX(-100%);
}

@media (prefers-reduced-motion: reduce) {
  .next-enter-active,
  .next-leave-active,
  .prev-enter-active,
  .prev-leave-active {
    transition: none;
  }
}

.label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  line-height: 16px;
  color: var(--mute);
}

.label b {
  margin-inline-end: var(--space-2);
  color: var(--fg);
}

.lineno {
  margin-inline-start: var(--space-2);
  font-variant-numeric: tabular-nums;
}

/* 前後の行は文脈として控えめに出す */
.context {
  /* 長い行は 3 行までにして、本文の枠を中央から押し出さない */
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  min-height: 20px;
  color: var(--mute);
  font-size: 14px;
  line-height: 20px;
}

/* いまの行。画面の主役なので、いちばん大きな段（20px）で出す */
.current {
  --tag-size: 16px;
  min-height: 80px;
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius);
  font-size: 20px;
}

/* 原文は読むだけの面 */
.source {
  background: var(--tint);
  /* 行送りは訳文と同じにして、左右の行の位置を揃える */
  line-height: 36px;
  cursor: help;
}

/* 訳文は書き換えられるので、入力欄と同じ輪郭にする */
.target {
  background: var(--raised);
  box-shadow: inset 0 0 0 var(--border) var(--mute);
  line-height: 36px;
  cursor: text;
}

.target.locked {
  background: var(--tint);
  box-shadow: none;
  cursor: default;
}

.target.editing {
  outline: var(--focus-width) solid var(--focus);
  outline-offset: var(--focus-offset);
}

.void {
  display: grid;
  place-items: center;
  background: var(--tint);
  color: var(--mute);
  font-size: 14px;
  line-height: 20px;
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

.foot {
  display: grid;
  align-content: start;
  gap: var(--space-2);
  font-size: 14px;
  line-height: 20px;
}

.note {
  font-size: 12px;
  line-height: 16px;
}

.note > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fix {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-1) var(--space-2);
}

/* コメント欄は 1 行から始め、書いた行数に合わせて伸ばす */
.note-field {
  display: block;
  min-height: var(--control-md);
  line-height: 24px;
  resize: none;
  overflow: hidden;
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

.pager {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  /* 隣の辞書の欄の題の帯と同じ高さにして、下の線を揃える */
  min-height: var(--control-md);
  /* つまみの端を、矢印の内側（本文の端）に合わせる */
  padding: 0 calc(var(--control-md) + var(--space-3));
  box-shadow: inset 0 calc(-1 * var(--border-thin)) 0 var(--line);
}

.pager input {
  flex: 1;
  min-width: 0;
  margin: 0;
  accent-color: var(--fg);
}

.pager output {
  min-width: 5.5em;
  font-size: 14px;
  line-height: 20px;
  font-variant-numeric: tabular-nums;
  text-align: end;
}

/*
 * 狭い画面では、原文と訳文を上下に積む。前後の行は出さず、いまの行に場所を回す。
 * 表題と見出しは訳文の側だけを出す。
 */
@media (max-width: 767px) {
  .spread::before {
    display: none;
  }

  .turn {
    width: var(--control-sm);
  }

  .pager {
    padding-inline: calc(var(--control-sm) + var(--space-3));
  }

  .pair {
    grid-template-columns: minmax(0, 1fr);
  }

  .fixed {
    background: var(--bg);
  }

  .fixed > :nth-child(1),
  .fixed > .trail[data-lang="en"] {
    display: none;
  }

  .card {
    display: grid;
    grid-template-rows: none;
    /* 枠は中身の高さにする。長い行でも文字が枠からはみ出さない */
    grid-auto-rows: max-content;
    align-content: start;
    top: 0;
    padding-top: calc(var(--head, 0px) + var(--space-1));
  }

  .above,
  .below > .context,
  .below > .foot:empty {
    display: none;
  }

  .below {
    overflow: visible;
  }
}
</style>
