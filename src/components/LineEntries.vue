<script setup lang="ts">
import { computed, ref, watch } from "vue";

import { useDictionary, type LineEntry } from "@/stores/dictionary";

const dictionary = useDictionary();

/** たたんだ状態で見せる語義の数 */
const PREVIEW = 2;
const expanded = ref(new Set<string>());

// 行が変わったら、広げた状態を戻す
watch(
  () => dictionary.lineEntries,
  () => {
    expanded.value = new Set();
  },
);

const allOpen = computed(
  () =>
    dictionary.lineEntries.length > 0 &&
    dictionary.lineEntries.every((e) => expanded.value.has(e.head)),
);

/** 用例（■・）と補足（◆）の前までを、たたんだ状態の本文にする */
const brief = (body: string): string => body.split(/■・|◆/)[0];
/** 広げたときは、用例と補足を行に分けて読みやすくする */
const full = (body: string): string =>
  body.replaceAll("■・", "\n・").replaceAll("◆", "\n◆");

const hasMore = (entry: LineEntry): boolean =>
  entry.senses.length > PREVIEW ||
  entry.senses.some((s) => brief(s.body) !== s.body);

function toggle(head: string): void {
  const next = new Set(expanded.value);
  if (next.has(head)) {
    next.delete(head);
  } else {
    next.add(head);
  }
  expanded.value = next;
}

function toggleAll(): void {
  expanded.value = allOpen.value
    ? new Set()
    : new Set(dictionary.lineEntries.map((e) => e.head));
}
</script>

<template>
  <section v-if="dictionary.lineEntries.length > 0">
    <header>
      <h3>この行の語句</h3>
      <button
        type="button"
        class="pp-button"
        :aria-pressed="allOpen"
        @click="toggleAll"
      >
        {{ allOpen ? "すべて折りたたみ" : "すべて展開" }}
      </button>
    </header>
    <article
      v-for="entry in dictionary.lineEntries"
      :key="entry.head"
      class="entry"
    >
      <h4 lang="en">{{ entry.head }}</h4>
      <ul>
        <li
          v-for="(sense, i) in expanded.has(entry.head)
            ? entry.senses
            : entry.senses.slice(0, PREVIEW)"
          :key="i"
        >
          <span
            v-if="sense.pos"
            class="pos"
          >
            {{ sense.pos }}
          </span>
          {{ expanded.has(entry.head) ? full(sense.body) : brief(sense.body) }}
        </li>
      </ul>
      <button
        v-if="hasMore(entry)"
        type="button"
        class="pp-button more"
        :aria-expanded="expanded.has(entry.head)"
        @click="toggle(entry.head)"
      >
        {{
          expanded.has(entry.head)
            ? "折りたたみ"
            : entry.senses.length > PREVIEW
              ? `続きを表示（全 ${entry.senses.length} 件）`
              : "続きを表示"
        }}
      </button>
    </article>
  </section>
</template>

<style scoped>
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  margin-bottom: var(--space-1);
}

h3 {
  margin: 0;
  font-size: 14px;
  line-height: 20px;
  font-weight: 700;
}

.entry {
  display: grid;
  gap: var(--space-1);
  padding: var(--space-2) 0;
  box-shadow: inset 0 var(--border-thin) 0 var(--line);
}

h4 {
  margin: 0;
  font-size: 16px;
  line-height: 24px;
}

ul {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
}

li {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.pos {
  margin-inline-end: var(--space-1);
  color: var(--mute);
  font-size: 12px;
}

.more {
  justify-self: start;
}
</style>
