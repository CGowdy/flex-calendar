<script setup lang="ts">
import { ref } from 'vue'

import Button from './ui/Button.vue'

defineProps<{
  resetting?: boolean
  canReset?: boolean
}>()

const emit = defineEmits<{
  (event: 'reset'): void
  (event: 'dismiss'): void
}>()

const dismissed = ref(false)

function dismiss() {
  dismissed.value = true
  emit('dismiss')
}
</script>

<template>
  <aside
    v-if="!dismissed"
    class="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/80 px-4 py-3 text-sm text-slate-700 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-slate-200"
    aria-label="Demo guide"
  >
    <div class="min-w-0 flex-1 space-y-1">
      <p class="font-medium text-slate-900 dark:text-white">Demo guide</p>
      <p class="text-slate-600 dark:text-slate-300">
        Drag a Day item in month view to reflow the chain (weekends/exceptions are skipped).
        Drop an exception on a Day to bump it and its followers to the next open day. Layer chain
        and color live in the Layers panel (up to 3 layers). Adding events is disabled here.
        Changes stay in this browser;
        <span v-if="canReset">Reset demo</span>
        <span v-else>refresh</span>
        to restore the sample.
      </p>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <Button
        v-if="canReset"
        variant="secondary"
        size="sm"
        :disabled="resetting"
        @click="emit('reset')"
      >
        <span v-if="resetting">Resetting…</span>
        <span v-else>Reset demo</span>
      </Button>
      <Button
        variant="ghost"
        size="sm"
        data-testid="demo-guide-dismiss"
        @click="dismiss"
      >
        Dismiss
      </Button>
    </div>
  </aside>
</template>
