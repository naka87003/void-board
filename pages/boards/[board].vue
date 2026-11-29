<script setup lang="ts">
import UCard from "@nuxt/ui/components/Card.vue";
import { Link } from "@void/vue";
import AppShell from "@/components/AppShell.vue";
import BoardPage from "@/components/board/BoardPage.vue";
import type { Props } from "./[board].server";

defineProps<Props>();
</script>

<template>
  <BoardPage v-if="boardId" :key="boardId" :board-id="boardId" />
  <AppShell v-else>
    <main class="grid flex-1 place-items-center bg-muted p-4 sm:p-6">
      <UCard title="Board not found" class="w-full max-w-md">
        <Link href="/" class="text-sm font-medium underline">Back to home</Link>
      </UCard>
    </main>
  </AppShell>
</template>
