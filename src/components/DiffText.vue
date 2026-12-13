<script setup lang="ts">
import { computed, ref } from "vue";

import { inlineDiff, type DiffPiece } from "@/logic/diff/inlineDiff";
import { splitIndent } from "@/logic/diff/skeleton";

import AppIcon from "./AppIcon.vue";

/**
 * 書き換えた訳文の見せ方。
 * ふだんは直した文だけを出し、変えた語に印を付ける。
 * 広げると、元の行（−）と直した行（＋）を 2 段に並べる。GitHub の suggestion と同じ形。
 */
const props = defineProps<{ before: string; after: string }>();

const expanded = ref(false);

const pieces = computed(() =>
  inlineDiff(splitIndent(props.before).body, splitIndent(props.after).body),
);

interface Shown extends DiffPiece {
  /** 直した文で、この直前に消しただけの語がある（足した語がなく、印を付ける場所がない） */
  gone: boolean;
}

/** 直した文に出す部分（消した語を除く） */
const fixedLine = computed<Shown[]>(() => {
  const shown: Shown[] = [];
  let gone = false;
  for (const piece of pieces.value) {
    if (piece.op === "del") {
      gone = true;
    } else {
      shown.push({ ...piece, gone: gone && piece.op === "same" });
      gone = false;
    }
  }
  return shown;
});
const endsGone = computed(() => pieces.value.at(-1)?.op === "del");

/** 元の文に出す部分（足した語を除く） */
const originalLine = computed(() => pieces.value.filter((p) => p.op !== "add"));
</script>

<template>
  <span class="diff-text">
    <span
      v-if="!expanded"
      class="line"
    >
      <template
        v-for="(piece, i) in fixedLine"
        :key="i"
      >
        <span
          v-if="piece.gone"
          class="gone"
          title="ここで語を削除"
        >
          ‸
        </span>
        <ins
          v-if="piece.op === 'add'"
          :class="{ tag: piece.tag }"
        >
          {{ piece.text }}
        </ins>
        <span
          v-else
          :class="{ tag: piece.tag }"
        >
          {{ piece.text }}
        </span>
      </template>
      <span
        v-if="endsGone"
        class="gone"
        title="ここで語を削除"
      >
        ‸
      </span>
    </span>

    <span
      v-else
      class="rows"
    >
      <span class="row minus">
        <span
          class="sign"
          aria-label="元の訳文"
        >
          −
        </span>
        <span class="line">
          <template
            v-for="(piece, i) in originalLine"
            :key="i"
          >
            <del
              v-if="piece.op === 'del'"
              :class="{ tag: piece.tag }"
            >
              {{ piece.text }}
            </del>
            <span
              v-else
              :class="{ tag: piece.tag }"
            >
              {{ piece.text }}
            </span>
          </template>
        </span>
      </span>
      <span class="row plus">
        <span
          class="sign"
          aria-label="修正後の訳文"
        >
          ＋
        </span>
        <span class="line">
          <template
            v-for="(piece, i) in fixedLine"
            :key="i"
          >
            <ins
              v-if="piece.op === 'add'"
              :class="{ tag: piece.tag }"
            >
              {{ piece.text }}
            </ins>
            <span
              v-else
              :class="{ tag: piece.tag }"
            >
              {{ piece.text }}
            </span>
          </template>
        </span>
      </span>
    </span>

    <button
      type="button"
      class="pp-button toggle"
      data-density="compact"
      :aria-expanded="expanded"
      @click.stop="expanded = !expanded"
    >
      <AppIcon :name="expanded ? 'unfold_less' : 'unfold_more'" />
      {{ expanded ? "修正後だけ表示" : "元の訳文と比較" }}
    </button>
  </span>
</template>

<style scoped>
.diff-text {
  display: block;
}

.line {
  display: block;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.tag {
  color: var(--mute);
  font-family: var(--font-mono);
  font-size: var(--tag-size, 12px);
}

/*
 * 書き換えの印。文字色は変えず、線と塗りで示す。
 * 足した語: 実線の下線と塗り / 消した語: 取り消し線と塗り
 */
ins,
del {
  background: var(--tint);
  color: inherit;
  text-decoration-thickness: 2px;
}

ins {
  text-decoration-line: underline;
  text-decoration-color: var(--success);
  text-underline-offset: 4px;
}

del {
  text-decoration-line: line-through;
  text-decoration-color: var(--error);
}

/* 消しただけの場所の印 */
.gone {
  color: var(--error);
  font-weight: 700;
}

.rows {
  display: grid;
}

.row {
  display: grid;
  grid-template-columns: var(--space-6) minmax(0, 1fr);
}

.row + .row {
  margin-top: var(--space-1);
  padding-top: var(--space-1);
  box-shadow: inset 0 var(--border-thin) 0 var(--line);
}

.sign {
  font-family: var(--font-mono);
  font-weight: 700;
}

.toggle {
  margin-top: var(--space-2);
}
</style>
