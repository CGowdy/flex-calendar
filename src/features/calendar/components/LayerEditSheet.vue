<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import Modal from './ui/Modal.vue'
import Button from './ui/Button.vue'
import type { CalendarLayer, ChainBehavior } from '@/features/calendar/types/calendar'
import { isExceptionLayer } from '@/features/calendar/utils/isExceptionLayer'

const props = defineProps<{
  open: boolean
  layer: CalendarLayer | null
  canDelete: boolean
  busy?: boolean
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (
    event: 'save',
    payload: { layerKey: string; chainBehavior: ChainBehavior; color: string }
  ): void
  (event: 'delete', layerKey: string): void
}>()

const draftColor = ref('#64748b')
const draftChain = ref<ChainBehavior>('linked')

watch(
  () => [props.open, props.layer] as const,
  ([open, layer]) => {
    if (!open || !layer) return
    draftColor.value = layer.color || '#64748b'
    draftChain.value = isExceptionLayer(layer) ? 'independent' : layer.chainBehavior
  },
  { immediate: true }
)

const isException = computed(() => (props.layer ? isExceptionLayer(props.layer) : false))
const title = computed(() =>
  props.layer ? `Edit ${props.layer.name}` : 'Edit layer'
)

function handleSave() {
  if (!props.layer || props.busy) return
  emit('save', {
    layerKey: props.layer.key,
    chainBehavior: isException.value ? 'independent' : draftChain.value,
    color: draftColor.value,
  })
}

function handleDelete() {
  if (!props.layer || !props.canDelete || props.busy) return
  emit('delete', props.layer.key)
}
</script>

<template>
  <Modal
    :open="open && !!layer"
    :title="title"
    description="Update linkage and color, or remove this layer."
    size="sm"
    :busy="busy"
    @close="emit('close')"
  >
    <form class="flex flex-col gap-4" @submit.prevent="handleSave">
      <label class="flex flex-col gap-2 text-sm font-semibold text-slate-600 dark:text-slate-200">
        <span>Linkage</span>
        <select
          v-model="draftChain"
          class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
          :disabled="isException || busy"
          :aria-label="layer ? `Chain setting for ${layer.name}` : 'Chain setting'"
          :title="
            isException
              ? 'Exception layers stay independent (dates block scheduling)'
              : 'Linked shifts followers; Independent moves only this item'
          "
        >
          <option value="linked">Linked</option>
          <option value="independent">Independent</option>
        </select>
        <span v-if="isException" class="text-xs font-normal text-slate-500 dark:text-slate-400">
          Exception layers stay independent so blocked dates do not chain-reflow.
        </span>
      </label>

      <label class="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-600 dark:text-slate-200">
        <span>Color</span>
        <input
          v-model="draftColor"
          type="color"
          :disabled="busy"
          class="h-9 w-12 cursor-pointer rounded-lg border border-slate-200 bg-transparent p-0 dark:border-slate-600"
          :aria-label="layer ? `Color for ${layer.name}` : 'Layer color'"
        />
      </label>

      <div class="flex flex-wrap items-center justify-between gap-3 pt-2">
        <Button
          v-if="canDelete"
          type="button"
          variant="danger"
          size="sm"
          :disabled="busy"
          @click="handleDelete"
        >
          Delete layer
        </Button>
        <span v-else class="text-xs text-slate-500 dark:text-slate-400">
          Keep at least one layer.
        </span>
        <div class="ml-auto flex gap-2">
          <Button type="button" variant="ghost" size="sm" :disabled="busy" @click="emit('close')">
            Cancel
          </Button>
          <Button type="submit" variant="primary" size="sm" :disabled="busy">
            Save
          </Button>
        </div>
      </div>
    </form>
  </Modal>
</template>
