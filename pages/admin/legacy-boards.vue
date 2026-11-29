<script setup lang="ts">
import UAlert from "@nuxt/ui/components/Alert.vue";
import UButton from "@nuxt/ui/components/Button.vue";
import UCard from "@nuxt/ui/components/Card.vue";
import { Link, useForm } from "@void/vue";
import { ref } from "vue";
import AppShell from "@/components/AppShell.vue";
import type { Props } from "./legacy-boards.server";

const props = defineProps<Props>();
const form = useForm("/admin/legacy-boards", { fingerprint: "" }, { throwOnError: false });
const failed = ref(false);

async function deleteBatch() {
  if (!props.plan?.batchSize || form.pending) return;
  failed.value = false;
  form.data.fingerprint = props.plan.fingerprint;
  try {
    await form.post();
  } catch {
    failed.value = true;
  }
}
</script>

<template>
  <AppShell>
    <main class="grid flex-1 place-items-center bg-muted p-4 sm:p-6">
      <UCard :as="{ title: 'h1' }" title="Legacy board cleanup" class="w-full max-w-lg">
        <div class="grid gap-4">
          <UAlert
            v-if="failed || form.error"
            color="error"
            description="Cleanup could not finish. Reload before trying again."
            role="alert"
          />
          <UAlert
            v-else-if="result === 'partial'"
            color="warning"
            description="Some cleanup requests failed. Review the remaining boards and try again."
            role="alert"
          />
          <UAlert
            v-else-if="result === 'changed'"
            color="warning"
            description="The target list changed. Review the new count before deleting."
            role="alert"
          />
          <UAlert
            v-else-if="result === 'done'"
            color="success"
            description="The selected batch was cleared."
            role="status"
          />
          <UAlert
            v-if="!plan"
            color="error"
            description="Could not load the cleanup list. Check the Cloudflare configuration and reload."
            role="alert"
          />
          <form v-else-if="plan.total > 0" class="grid gap-3" @submit.prevent="deleteBatch">
            <p>
              {{ plan.total }} legacy {{ plan.total === 1 ? "board" : "boards" }} with saved data.
            </p>
            <p class="text-sm text-muted">
              This permanently clears the saved content of the selected legacy boards.
            </p>
            <UButton
              color="error"
              type="submit"
              icon="i-lucide-trash-2"
              :label="`Delete legacy data (${plan.batchSize})`"
              :disabled="form.pending"
              :loading="form.pending"
            />
          </form>
          <p v-else>No legacy board stores with saved data remain.</p>
          <Link href="/" class="text-sm font-medium underline">Back to home</Link>
        </div>
      </UCard>
    </main>
  </AppShell>
</template>
