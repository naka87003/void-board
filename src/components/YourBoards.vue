<script setup lang="ts">
import UButton from "@nuxt/ui/components/Button.vue";
import UCard from "@nuxt/ui/components/Card.vue";
import UModal from "@nuxt/ui/components/Modal.vue";
import { Link, useForm } from "@void/vue";
import { ref } from "vue";
import { routeUrl } from "void/routes";
import type { BoardListEntry } from "../../shared/board";

defineProps<{ boards: BoardListEntry[] }>();
const form = useForm("/?deleteBoard", { id: "" }, { throwOnError: false });
const selected = ref<BoardListEntry>();
const deleteFailed = ref(false);

function confirmDeletion(board: BoardListEntry) {
  selected.value = board;
  form.clearErrors();
  form.clearError();
  deleteFailed.value = false;
}

function updateDialog(open: boolean) {
  if (!open) selected.value = undefined;
}

async function deleteBoard() {
  if (!selected.value || form.pending) return;
  form.data.id = selected.value.id;
  deleteFailed.value = false;

  try {
    await form.post();
    if (form.wasSuccessful) selected.value = undefined;
  } catch {
    deleteFailed.value = true;
  }
}
</script>

<template>
  <UCard :as="{ title: 'h2' }" title="Your boards" class="w-full max-w-md">
    <ul v-if="boards.length" class="divide-y divide-default">
      <li v-for="board in boards" :key="board.id" class="flex items-center gap-2 py-1">
        <Link
          v-if="!board.deletionPending"
          :href="routeUrl('/boards/[board]', { params: { board: board.id } })"
          class="flex min-w-0 flex-1 items-center justify-between gap-2 rounded px-2 py-2 text-sm hover:bg-muted"
        >
          <span class="min-w-0 wrap-break-word">{{ board.title }}</span>
          <span class="i-lucide-chevron-right size-4 shrink-0 text-muted" aria-hidden="true" />
        </Link>
        <div v-else class="min-w-0 flex-1 px-2 py-2 text-sm">
          <p class="wrap-break-word">{{ board.title }}</p>
          <p class="text-xs text-muted">Deletion pending. The share link is disabled.</p>
        </div>
        <UButton
          :label="board.deletionPending ? 'Retry' : undefined"
          :icon="board.deletionPending ? undefined : 'i-lucide-trash-2'"
          color="neutral"
          :variant="board.deletionPending ? 'outline' : 'ghost'"
          size="sm"
          :aria-label="`${board.deletionPending ? 'Retry deleting' : 'Delete'} ${board.title}`"
          @click="confirmDeletion(board)"
        />
      </li>
    </ul>
    <p v-else class="text-sm text-muted">Boards you create will appear here.</p>
  </UCard>

  <UModal
    :open="Boolean(selected)"
    title="Delete board?"
    description="This permanently deletes the board and disables its share link."
    :close="!form.pending"
    :dismissible="!form.pending"
    @update:open="updateDialog"
  >
    <template #body="{ close }">
      <form class="grid gap-4" @submit.prevent="deleteBoard">
        <p class="wrap-break-word text-sm font-semibold">{{ selected?.title }}</p>
        <p v-if="deleteFailed || form.error" class="text-sm text-error" role="alert">
          Couldn’t delete the board. Please try again.
        </p>
        <div class="flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            :disabled="form.pending"
            autofocus
            @click="close"
          />
          <UButton label="Delete board" color="error" type="submit" :loading="form.pending" />
        </div>
      </form>
    </template>
  </UModal>
</template>
