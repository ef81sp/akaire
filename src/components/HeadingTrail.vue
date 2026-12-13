<script setup lang="ts">
/**
 * いまの行までの見出しの階層。
 * 上位の見出しはレベルの札だけを並べ、内容はホバーかタップで吹き出しに出す。
 * 直近の見出しだけは内容も並べる。
 */
import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  useTemplateRef,
  watch,
} from "vue";

import type { Heading } from "@/logic/headings";

const props = defineProps<{
  headings: Heading[];
  label: string;
  lang?: string;
}>();

const root = useTemplateRef<HTMLElement>("root");
const bubble = useTemplateRef<HTMLElement>("bubble");

/** 吹き出しを出している見出しの番号 */
const open = ref<number | null>(null);
/** タップで開いた。ポインターが離れても閉じない */
const pinned = ref(false);

function close(): void {
  open.value = null;
  pinned.value = false;
}

function place(button: HTMLElement): void {
  const el = bubble.value;
  if (!el) {
    return;
  }
  if (!el.matches(":popover-open")) {
    el.showPopover();
  }
  const anchor = button.getBoundingClientRect();
  const margin = 8;
  const left = Math.min(
    anchor.left,
    window.innerWidth - el.offsetWidth - margin,
  );
  el.style.left = `${Math.max(margin, left)}px`;
  el.style.top = `${anchor.bottom + 4}px`;
}

function show(index: number, event: Event): void {
  const button = event.currentTarget;
  open.value = index;
  nextTick(() => {
    if (button instanceof HTMLElement) {
      place(button);
    }
  }).catch(() => undefined);
}

function onEnter(index: number, event: PointerEvent): void {
  if (event.pointerType === "mouse" && !pinned.value) {
    show(index, event);
  }
}

function onLeave(event: PointerEvent): void {
  if (event.pointerType === "mouse" && !pinned.value) {
    close();
  }
}

function onClick(index: number, event: MouseEvent): void {
  if (pinned.value && open.value === index) {
    close();
    return;
  }
  pinned.value = true;
  show(index, event);
}

function onOutside(event: PointerEvent): void {
  if (
    open.value !== null &&
    event.target instanceof Node &&
    !root.value?.contains(event.target)
  ) {
    close();
  }
}

function onKey(event: KeyboardEvent): void {
  if (event.key === "Escape" && open.value !== null) {
    close();
  }
}

watch(open, (index) => {
  if (index === null && bubble.value?.matches(":popover-open")) {
    bubble.value.hidePopover();
  }
});

// 行が変わったら閉じる
watch(() => props.headings, close);

onMounted(() => {
  document.addEventListener("pointerdown", onOutside);
  document.addEventListener("keydown", onKey);
});

onBeforeUnmount(() => {
  document.removeEventListener("pointerdown", onOutside);
  document.removeEventListener("keydown", onKey);
});
</script>

<template>
  <div
    ref="root"
    class="trail"
    :data-lang="lang"
  >
    <ol
      :aria-label="label"
      :lang="lang"
    >
      <li
        v-for="(heading, i) in headings"
        :key="i"
        :class="{ last: i === headings.length - 1 }"
      >
        <template v-if="i === headings.length - 1">
          <span class="level">h{{ heading.level }}</span>
          {{ heading.text }}
        </template>
        <button
          v-else
          type="button"
          class="level badge"
          :aria-expanded="open === i"
          @pointerenter="onEnter(i, $event)"
          @pointerleave="onLeave"
          @click="onClick(i, $event)"
        >
          h{{ heading.level }}
          <span class="visually-hidden">{{ heading.text }}</span>
        </button>
      </li>
    </ol>
    <div
      ref="bubble"
      class="pp-popover bubble"
      popover="manual"
      :lang="lang"
    >
      <template v-if="open !== null && headings[open]">
        <span class="level">h{{ headings[open].level }}</span>
        {{ headings[open].text }}
      </template>
    </div>
  </div>
</template>

<style scoped>
.trail {
  min-width: 0;
}

/* 1 行に収め、入りきらない分は直近の見出しを省略する */
ol {
  display: flex;
  align-items: center;
  min-width: 0;
  min-height: 20px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 14px;
  line-height: 20px;
  color: var(--mute);
}

li {
  flex: none;
}

li.last {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--fg);
  font-weight: 700;
}

li + li::before {
  content: "›";
  margin: 0 var(--space-1);
  color: var(--mute);
  font-weight: 400;
}

.level {
  margin-inline-end: var(--space-1);
  color: var(--mute);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 400;
}

/* レベルの札。見た目は小さいまま、押せる範囲を 32px まで広げる */
.badge {
  position: relative;
  margin: 0;
  padding: 0 var(--space-1);
  border: 0;
  border-radius: var(--radius);
  background: var(--tint);
  line-height: 20px;
  cursor: pointer;
}

.badge::after {
  content: "";
  position: absolute;
  inset: -6px -5px;
}

.badge[aria-expanded="true"] {
  background: var(--line);
  color: var(--fg);
}

.badge:focus-visible {
  outline: var(--focus-width) solid var(--focus);
  outline-offset: var(--focus-offset);
}

.bubble {
  position: fixed;
  inset: auto;
  font-family: inherit;
}
</style>
