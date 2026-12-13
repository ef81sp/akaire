<script setup lang="ts">
import { isOpen, type GlossaryEntry } from "@/logic/dict/glossary";

defineProps<{ entry: GlossaryEntry }>();

const list = (words: string[]): string => words.join("、");
</script>

<template>
  <!-- 訳語が決まっている用語。NG 例の欄は、使わない訳語 -->
  <template v-if="!isOpen(entry)">
    <p class="ja">{{ entry.ja }}</p>
    <p
      v-if="entry.ng.length > 0"
      class="ng"
    >
      使わない: {{ list(entry.ng) }}
    </p>
  </template>
  <!-- 訳語が決まっていない用語。NG 例の欄は、いまの訳（現訳） -->
  <template v-else>
    <p class="open">
      {{ entry.ja === "" ? "訳語は未確定" : `訳語は${entry.ja}` }}
    </p>
    <p
      v-if="entry.ng.length > 0"
      class="current"
    >
      現訳: {{ list(entry.ng) }}
    </p>
  </template>
  <p
    v-if="entry.note"
    class="note"
  >
    {{ entry.note }}
  </p>
</template>

<style scoped>
.ja {
  font-size: 16px;
  line-height: 24px;
  font-weight: 700;
  /* 訳語が複数ある行（及び / かつ など）は、行を分けて見せる */
  white-space: pre-line;
}

.open,
.current {
  font-weight: 700;
}

.note {
  margin-top: var(--space-1);
  color: var(--mute);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
