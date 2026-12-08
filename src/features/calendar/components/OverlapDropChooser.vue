<script setup lang="ts">
import Modal from './ui/Modal.vue'
import Button from './ui/Button.vue'
import type { OverlapResolution } from '@/features/calendar/types/calendar'

defineProps<{
  open: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'choose', resolution: OverlapResolution): void
}>()
</script>

<template>
  <Modal
    :open="open"
    title="This day already has an earlier item"
    description="Choose how the linked chain should handle the overlap."
    size="sm"
    :busy="busy"
    @close="emit('close')"
  >
    <div class="flex flex-col gap-3" role="group" aria-label="Overlap resolution">
      <button
        type="button"
        class="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-brand hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:bg-slate-800"
        :disabled="busy"
        @click="emit('choose', 'new-chain-head')"
      >
        <span class="block text-sm font-semibold text-slate-900 dark:text-white">
          New chain head
        </span>
        <span class="mt-1 block text-xs text-slate-500 dark:text-slate-400">
          Allow the overlap. The moved item becomes the chain head and followers reflow from here.
        </span>
      </button>

      <button
        type="button"
        class="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-brand hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/60 dark:hover:bg-slate-800"
        :disabled="busy"
        @click="emit('choose', 'push-preceding')"
      >
        <span class="block text-sm font-semibold text-slate-900 dark:text-white">
          Push preceding back
        </span>
        <span class="mt-1 block text-xs text-slate-500 dark:text-slate-400">
          Move earlier items backward so this drop lands on a clean day.
        </span>
      </button>

      <div class="flex justify-end pt-1">
        <Button type="button" variant="ghost" size="sm" :disabled="busy" @click="emit('close')">
          Cancel
        </Button>
      </div>
    </div>
  </Modal>
</template>
