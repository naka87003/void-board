<script setup lang="ts">
import BoardNotFound from "@/components/board/BoardNotFound.vue";
import BoardPage from "@/components/board/BoardPage.vue";
import type { Props } from "./[board].server";

defineProps<Props>();
</script>

<template>
  <BoardPage v-if="board" :key="board.id" :board="board" />
  <BoardNotFound v-else />
</template>
