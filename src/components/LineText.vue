<script setup lang="ts">
import { computed } from "vue";

import type { TermMark } from "@/logic/dict/termCheck";

import { lineParts } from "@/logic/diff/sameParts";
import { splitIndent } from "@/logic/diff/skeleton";

/**
 * against を渡すと、その行にも同じものがある部分を薄く見せる。
 * marks を渡すと、用語集の用語に当たる範囲に下線を引く（位置は字下げを除いた本文で数える）。
 */
const props = defineProps<{
  line: string;
  against?: string;
  marks?: TermMark[];
}>();

interface Piece {
  text: string;
  tag: boolean;
  same: boolean;
  term: TermMark["status"] | null;
}

/** 本文の 1 区切りを、用語の範囲の境目で切り分ける。タグには印を付けない */
function cut(
  part: { text: string; tag: boolean; same: boolean },
  offset: number,
  marks: TermMark[],
): Piece[] {
  if (part.tag) {
    return [{ ...part, term: null }];
  }
  const end = offset + part.text.length;
  const inside = marks
    .flatMap((m) => [m.start, m.end])
    .filter((at) => at > offset && at < end);
  const edges = [...new Set([offset, ...inside, end])].sort((x, y) => x - y);
  return edges.slice(0, -1).map((from, i) => ({
    text: part.text.slice(from - offset, edges[i + 1] - offset),
    tag: false,
    same: part.same,
    term: marks.find((m) => m.start <= from && from < m.end)?.status ?? null,
  }));
}

// タグと本文を分け、タグを控えめに見せる。字下げは幅を詰めて表す
const parts = computed(() => {
  const { indent, body } = splitIndent(props.line);
  const width = indent.replaceAll("\t", "  ").length;
  const against =
    props.against === undefined ? undefined : splitIndent(props.against).body;
  const pieces: Piece[] = [];
  let offset = 0;
  for (const part of lineParts(body, against)) {
    pieces.push(...cut(part, offset, props.marks ?? []));
    offset += part.text.length;
  }
  return { width: Math.min(width, 24), pieces };
});
</script>

<template>
  <span
    class="line-text"
    :style="{ paddingInlineStart: `${parts.width * 0.3}ch` }"
  >
    <span
      v-for="(piece, i) in parts.pieces"
      :key="i"
      :class="[
        { tag: piece.tag, same: piece.same },
        piece.term ? `term term-${piece.term}` : null,
      ]"
    >
      {{ piece.text }}
    </span>
  </span>
</template>

<style scoped>
.line-text {
  display: block;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

/* 相手の行と同じ部分。訳す必要がないので控えめにする */
.same {
  color: var(--mute);
}

/* タグは等幅で小さく出す。大きさは置かれた場所が決める */
.tag {
  color: var(--mute);
  font-family: var(--font-mono);
  font-size: var(--tag-size, 12px);
}

/* 用語の印（下線の種類と色）は styles/app.css の「文字の上の印」で決めている */
</style>
