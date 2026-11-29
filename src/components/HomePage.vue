<script setup lang="ts">
import UAlert from "@nuxt/ui/components/Alert.vue";
import UButton from "@nuxt/ui/components/Button.vue";
import UCard from "@nuxt/ui/components/Card.vue";
import UFormField from "@nuxt/ui/components/FormField.vue";
import UInput from "@nuxt/ui/components/Input.vue";
import { Link, useForm } from "@void/vue";
import { useEventListener } from "@vueuse/core";
import { ref } from "vue";
import { auth } from "void/client";
import { routeUrl } from "void/routes";
import { DEFAULT_BOARD_TITLE, MAX_BOARD_TITLE } from "../../shared/board";
import AppShell from "./AppShell.vue";

defineProps<{
  account: { boards: { id: string; title: string }[]; canCleanLegacyBoards: boolean } | null;
  signInFailed: boolean;
}>();
const form = useForm("/", { title: "" }, { throwOnError: false });
const createFailed = ref(false);
const authPending = ref(false);
const authError = ref("");

useEventListener("pageshow", (event) => {
  if (event.persisted) authPending.value = false;
});

async function updateSession(mode: "sign-in" | "sign-out") {
  if (authPending.value) return;
  authPending.value = true;
  authError.value = "";
  try {
    if (mode === "sign-in") {
      const { data, error } = await auth.signIn.social({
        provider: "github",
        callbackURL: "/",
        errorCallbackURL: "/?signin=failed",
        disableRedirect: true,
      });
      if (error || !data?.url) throw new Error("GitHub authorization URL unavailable");
      window.location.assign(data.url);
    } else {
      const { error } = await auth.signOut();
      if (error) throw new Error(error.message);
      window.location.assign("/");
    }
  } catch {
    authError.value =
      mode === "sign-in"
        ? "Couldn’t sign in with GitHub. Please try again."
        : "Couldn’t sign out. Please try again.";
    authPending.value = false;
  }
}

async function createBoard() {
  createFailed.value = false;
  try {
    await form.post();
  } catch {
    createFailed.value = true;
  }
}
</script>

<template>
  <AppShell>
    <template #header-actions>
      <div v-if="account" class="flex items-center gap-2">
        <Link
          v-if="account.canCleanLegacyBoards"
          href="/admin/legacy-boards"
          class="text-sm font-medium underline"
        >
          Legacy cleanup
        </Link>
        <UButton
          color="neutral"
          variant="ghost"
          icon="i-lucide-log-out"
          label="Sign out"
          :loading="authPending"
          :disabled="authPending"
          @click="updateSession('sign-out')"
        />
      </div>
    </template>
    <main class="flex flex-1 flex-col items-center justify-center gap-4 bg-muted p-4 sm:p-6">
      <UCard
        :as="{ title: 'h1' }"
        title="A shared canvas for ideas."
        description="Capture ideas with sticky notes and text, then share a link to work together in real time."
        class="w-full max-w-md"
      >
        <UAlert
          v-if="authError || signInFailed"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          :description="authError || 'Couldn’t sign in with GitHub. Please try again.'"
          class="mb-4"
          role="alert"
        />
        <form v-if="account" class="grid gap-4" @submit.prevent="createBoard">
          <UFormField label="Board name" hint="Optional" :error="form.errors.title">
            <UInput
              v-model="form.data.title"
              :maxlength="MAX_BOARD_TITLE"
              :placeholder="DEFAULT_BOARD_TITLE"
              :disabled="form.pending"
              class="w-full"
            />
          </UFormField>
          <p v-if="createFailed || form.error" class="text-sm text-error" role="alert">
            Couldn’t create the board. Please try again.
          </p>
          <UButton
            block
            type="submit"
            icon="i-lucide-plus"
            label="Create a board"
            :loading="form.pending"
          />
        </form>
        <div v-else class="grid gap-3">
          <p class="text-sm text-muted">Sign in to create a board and find it again later.</p>
          <UButton
            block
            icon="i-lucide-github"
            label="Continue with GitHub"
            :loading="authPending"
            :disabled="authPending"
            @click="updateSession('sign-in')"
          />
        </div>
      </UCard>
      <UCard v-if="account" :as="{ title: 'h2' }" title="Your boards" class="w-full max-w-md">
        <ul v-if="account.boards.length" class="divide-y divide-default">
          <li v-for="board in account.boards" :key="board.id">
            <Link
              :href="routeUrl('/boards/[board]', { params: { board: board.id } })"
              class="flex items-center justify-between gap-2 rounded px-2 py-2 text-sm hover:bg-muted"
            >
              <span class="min-w-0 break-words">{{ board.title }}</span>
              <span class="i-lucide-chevron-right size-4 shrink-0 text-muted" aria-hidden="true" />
            </Link>
          </li>
        </ul>
        <p v-else class="text-sm text-muted">Boards you create will appear here.</p>
      </UCard>
    </main>
  </AppShell>
</template>
