<script setup lang="ts">
import UButton from "@nuxt/ui/components/Button.vue";
import UFormField from "@nuxt/ui/components/FormField.vue";
import UInput from "@nuxt/ui/components/Input.vue";
import UModal from "@nuxt/ui/components/Modal.vue";
import { ref } from "vue";
import { routeUrl } from "void/routes";
import { boardTitleForm, DEFAULT_BOARD_TITLE, MAX_BOARD_TITLE } from "../../../shared/board";

const { boardId, title, disabled } = defineProps<{
  boardId: string;
  title: string;
  disabled: boolean;
}>();

const open = ref(false);
const draft = ref("");
const saving = ref(false);
const titleError = ref<string>();
const saveFailed = ref(false);

function updateOpen(value: boolean) {
  if (value) {
    draft.value = title;
    titleError.value = undefined;
    saveFailed.value = false;
  }

  open.value = value;
}

async function saveTitle() {
  if (saving.value) return;
  saveFailed.value = false;
  const result = boardTitleForm.safeParse({ title: draft.value });

  if (!result.success) {
    titleError.value = `Use ${MAX_BOARD_TITLE} characters or fewer.`;

    return;
  }

  saving.value = true;

  try {
    const response = await fetch(routeUrl("/boards/[board]", { params: { board: boardId } }), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(result.data),
    });

    if (response.ok) {
      open.value = false;
    } else {
      saveFailed.value = true;
    }
  } catch {
    saveFailed.value = true;
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <UModal
    :open="open"
    title="Rename board"
    :close="!saving"
    :dismissible="!saving"
    @update:open="updateOpen"
  >
    <UButton
      :label="title"
      :disabled="disabled"
      color="neutral"
      variant="link"
      trailing-icon="i-lucide-pencil"
      aria-description="Rename board"
      class="max-w-full gap-2 p-0 text-left text-xl font-semibold tracking-tight text-highlighted sm:text-2xl"
      :ui="{ label: 'truncate', trailingIcon: 'size-4 shrink-0 text-muted' }"
    />

    <template #body="{ close }">
      <form class="grid gap-5" @submit.prevent="saveTitle">
        <UFormField label="Board name" :error="titleError">
          <UInput
            v-model="draft"
            :maxlength="MAX_BOARD_TITLE"
            :placeholder="DEFAULT_BOARD_TITLE"
            :disabled="saving"
            autofocus
            class="w-full"
            @update:model-value="titleError = undefined"
          />
        </UFormField>
        <p v-if="saveFailed" class="text-sm text-error" role="alert">
          Couldn’t save the board name. Please try again.
        </p>
        <div class="flex justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="outline"
            :disabled="saving"
            @click="close"
          />
          <UButton label="Save" type="submit" :loading="saving" />
        </div>
      </form>
    </template>
  </UModal>
</template>
