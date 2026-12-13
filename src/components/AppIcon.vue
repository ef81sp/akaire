<script setup lang="ts">
import { ICONS, type IconName } from "@/icons";

/** Material Symbols のアイコン。意味は必ず隣の語で伝える（飾りとして読み上げから外す） */
defineProps<{ name: IconName }>();
</script>

<template>
  <svg
    class="pp-icon"
    viewBox="0 -960 960 960"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="ICONS[name]" />
  </svg>
</template>
