<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MiniCalendar from './MiniCalendar.vue'
import LayerQuickAddForm from './LayerQuickAddForm.vue'
import LayerEditSheet from './LayerEditSheet.vue'
import Popover from 'primevue/popover'
import { useCalendarStore } from '@stores/useCalendarStore'
import Card from './ui/Card.vue'
import EmptyState from './ui/EmptyState.vue'

import type {
  Calendar,
  CalendarLayer,
  ChainBehavior,
  ScheduledItem,
} from '@/features/calendar/types/calendar'
import { isExceptionLayer } from '@/features/calendar/utils/isExceptionLayer'

const props = withDefaults(
  defineProps<{
    calendar: Calendar
    selectedDayId: string | null
    viewDate: Date
    allowLayerCreate?: boolean
    /** Shown instead of the + control when layer create is blocked (e.g. demo layer cap). */
    layerLimitMessage?: string | null
  }>(),
  {
    allowLayerCreate: true,
    layerLimitMessage: null,
  }
)
const emit = defineEmits<{
  (e: 'update:viewDate', d: Date): void
  (e: 'jump', d: Date): void
  (e: 'select-day', dayId: string): void
}>()

const store = useCalendarStore()
const quickAddPopover = ref<InstanceType<typeof Popover> | null>(null)
const quickAddButtonRef = ref<HTMLElement | null>(null)
const quickAddOpen = ref(false)
const isCreatingLayer = ref(false)
const layerError = ref<string | null>(null)
const formInstanceKey = ref(0)
const deletingLayerKey = ref<string | null>(null)
const editingLayerKey = ref<string | null>(null)
const isSavingLayer = ref(false)

const editingLayer = computed<CalendarLayer | null>(() => {
  if (!editingLayerKey.value) return null
  return props.calendar.layers.find((layer) => layer.key === editingLayerKey.value) ?? null
})

// Keep a local month for the mini calendar so arrow navigation doesn't move the big calendar.
const miniDate = ref(new Date(props.viewDate))
watch(
  () => props.viewDate,
  (d) => {
    miniDate.value = new Date(d)
  }
)

function handleQuickAddToggle(event: Event) {
  if (!props.allowLayerCreate || isCreatingLayer.value) {
    return
  }
  if (quickAddOpen.value) {
    quickAddPopover.value?.hide()
    return
  }
  quickAddOpen.value = true
  if (quickAddButtonRef.value) {
    quickAddPopover.value?.show(event, quickAddButtonRef.value)
  }
}

function handlePopoverHide() {
  quickAddOpen.value = false
  layerError.value = null
  formInstanceKey.value += 1
}

function openLayerEdit(layerKey: string) {
  editingLayerKey.value = layerKey
}

function closeLayerEdit() {
  if (isSavingLayer.value || deletingLayerKey.value) return
  editingLayerKey.value = null
}

async function handleDeleteLayer(layerKey: string) {
  if (!confirm(`Delete this layer? All events in this layer will be removed.`)) {
    return
  }

  deletingLayerKey.value = layerKey
  try {
    await store.deleteLayerForActiveCalendar(layerKey)
    editingLayerKey.value = null
  } catch (error) {
    console.error('Failed to delete layer:', error)
    alert(error instanceof Error ? error.message : 'Failed to delete layer')
  } finally {
    deletingLayerKey.value = null
  }
}

async function handleSaveLayer(payload: {
  layerKey: string
  chainBehavior: ChainBehavior
  color: string
}) {
  if (isSavingLayer.value) return
  isSavingLayer.value = true
  try {
    const layer = props.calendar.layers.find((entry) => entry.key === payload.layerKey)
    if (!layer) return

    if (layer.color !== payload.color) {
      store.updateLayerColor(payload.layerKey, payload.color)
      await store.persistLayerColor(payload.layerKey, payload.color)
    }

    const nextChain = isExceptionLayer(layer) ? 'independent' : payload.chainBehavior
    if (!isExceptionLayer(layer) && layer.chainBehavior !== nextChain) {
      store.updateLayerChainBehavior(payload.layerKey, nextChain)
      await store.persistLayerChainBehavior(payload.layerKey, nextChain)
    }

    editingLayerKey.value = null
  } catch (error) {
    console.error('Failed to save layer settings:', error)
    alert(error instanceof Error ? error.message : 'Failed to save layer settings')
  } finally {
    isSavingLayer.value = false
  }
}

function handlePopoverCancel() {
  if (isCreatingLayer.value) {
    return
  }
  quickAddPopover.value?.hide()
}

async function handleLayerSubmit(payload: {
  name: string
  color: string
  kind: 'standard' | 'exception'
}) {
  if (isCreatingLayer.value) return
  layerError.value = null
  isCreatingLayer.value = true
  try {
    await store.createLayerForActiveCalendar({
      name: payload.name,
      color: payload.color,
      kind: payload.kind,
      chainBehavior: payload.kind === 'exception' ? 'independent' : 'linked',
    })
    quickAddPopover.value?.hide()
    quickAddOpen.value = false
    formInstanceKey.value += 1
  } catch (error) {
    layerError.value =
      error instanceof Error ? error.message : 'Failed to create layer'
  } finally {
    isCreatingLayer.value = false
  }
}

const popoverPt = {
  root: {
    class:
      'w-[min(420px,80vw)] rounded-2xl border border-slate-200 bg-white/95 p-0 shadow-2xl dark:border-slate-700 dark:bg-slate-900',
  },
  content: {
    class: 'p-1',
  },
} as const

const upcomingItems = computed<ScheduledItem[]>(() => {
  const today = new Date()
  const sorted = [...props.calendar.scheduledItems].sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  )
  const future = sorted.filter(
    (item) => new Date(item.date).getTime() >= today.setHours(0, 0, 0, 0)
  )
  return future.slice(0, 6)
})

import { formatDate as formatDateUtil } from '@/features/calendar/composables/useDateUtils'

function formatDate(date: Date | null): string {
  return formatDateUtil(date, { month: 'short', day: 'numeric', year: 'numeric' })
}

</script>

<template>
  <Card padding="lg" class="flex flex-col gap-5">
    <header>
      <h2 class="text-lg font-semibold text-slate-900 dark:text-white">{{ calendar.name }}</h2>
      <p class="text-sm text-slate-500 dark:text-slate-400">
        {{ calendar.layers.length }} layer<span v-if="calendar.layers.length !== 1">s</span>
      </p>
    </header>

    <section class="border-t border-slate-200 pt-4 dark:border-slate-700">
      <MiniCalendar
        :model-value="miniDate"
        @update:model-value="(d) => (miniDate = d)"
        @select="(d) => { emit('update:viewDate', d); emit('jump', d) }"
      />
    </section>

    <section class="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
      <div class="flex items-center justify-between gap-2">
        <h3 class="text-base font-semibold text-slate-900 dark:text-white">Layers</h3>
        <div v-if="allowLayerCreate" class="relative">
          <button
            type="button"
            class="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800/70"
            :aria-pressed="quickAddOpen"
            :disabled="isCreatingLayer"
            ref="quickAddButtonRef"
            @click="handleQuickAddToggle"
          >
            <span aria-hidden="true">+</span>
            <span class="sr-only">
              {{ quickAddOpen ? 'Hide layer form' : 'Show layer form' }}
            </span>
          </button>

          <Popover
            ref="quickAddPopover"
            :dismissable="!isCreatingLayer"
            :show-close-icon="false"
            :focus-on-show="false"
            :pt="popoverPt"
            @hide="handlePopoverHide"
          >
            <div role="dialog" aria-label="Quick add layer">
              <LayerQuickAddForm
                :key="formInstanceKey"
                :submitting="isCreatingLayer"
                :error-message="layerError"
                @submit="handleLayerSubmit"
                @cancel="handlePopoverCancel"
              />
            </div>
          </Popover>
        </div>
        <p
          v-else
          class="text-xs text-slate-500 dark:text-slate-400"
          role="status"
        >
          {{ layerLimitMessage ?? 'Layer create is unavailable.' }}
        </p>
      </div>
      <ul class="space-y-2">
        <li
          v-for="layer in calendar.layers"
          :key="layer.key"
          class="rounded-2xl border border-slate-200 bg-white/80 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800/60"
        >
          <div class="flex items-center gap-3">
            <input
              type="checkbox"
              :checked="store.visibleLayerKeys.includes(layer.key)"
              class="h-4 w-4 shrink-0 rounded border-slate-300 text-brand focus:ring-brand dark:border-slate-600"
              :aria-label="`Show ${layer.name}`"
              @change="store.setLayerVisibility(layer.key, ($event.target as HTMLInputElement).checked)"
            />
            <span
              class="min-w-0 flex-1 truncate font-medium text-slate-700 dark:text-slate-200"
              :title="layer.name"
            >
              {{ layer.name }}
            </span>
            <span
              class="h-3 w-3 shrink-0 rounded-full border border-slate-200 dark:border-slate-600"
              :style="{ backgroundColor: layer.color || '#64748b' }"
              aria-hidden="true"
            />
            <button
              type="button"
              class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
              :disabled="store.isLoading"
              :title="`Edit ${layer.name}`"
              :aria-label="`Edit ${layer.name}`"
              @click="openLayerEdit(layer.key)"
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 20 20"
                fill="currentColor"
                class="h-4 w-4"
                aria-hidden="true"
              >
                <path
                  d="M13.586 3.586a2 2 0 0 1 2.828 2.828l-8.5 8.5A2 2 0 0 1 6.5 15.5H4v-2.5a2 2 0 0 1 .586-1.414l8.5-8.5Z"
                />
                <path
                  d="M12.5 4.5 15.5 7.5"
                  stroke="currentColor"
                  stroke-width="1.5"
                  fill="none"
                />
              </svg>
            </button>
          </div>
        </li>
      </ul>

      <LayerEditSheet
        :open="!!editingLayer"
        :layer="editingLayer"
        :can-delete="calendar.layers.length > 1"
        :busy="isSavingLayer || !!deletingLayerKey"
        @close="closeLayerEdit"
        @save="handleSaveLayer"
        @delete="handleDeleteLayer"
      />
    </section>

    <section class="space-y-3 border-t border-slate-200 pt-4 dark:border-slate-700">
      <h3 class="text-base font-semibold text-slate-900 dark:text-white">Upcoming items</h3>
      <ul class="space-y-2">
        <li
          v-for="item in upcomingItems"
          :key="item.id"
        >
          <button
            type="button"
            class="grid w-full grid-cols-[1fr_auto_auto] items-center gap-3 rounded-xl border border-transparent bg-slate-100 px-3 py-2 text-left text-sm text-slate-700 transition hover:border-slate-200 hover:bg-slate-50 dark:bg-slate-800/60 dark:text-slate-200"
            :class="{ 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400 dark:bg-blue-500/20 dark:text-blue-100': selectedDayId === item.id }"
            @click="emit('select-day', item.id)"
          >
            <span class="font-semibold">{{ item.title }}</span>
            <span class="text-xs text-slate-500 dark:text-slate-400">{{ formatDate(new Date(item.date)) }}</span>
            <span class="rounded-full bg-blue-50 px-2 py-0.5 text-[0.65rem] font-semibold uppercase tracking-wider text-blue-600 dark:bg-blue-500/20 dark:text-blue-100">
              {{ item.layerKey }}
            </span>
          </button>
        </li>
      </ul>
      <EmptyState
        v-if="upcomingItems.length === 0"
        title="No upcoming items"
        description="Nothing left in this window. Jump the mini calendar or switch layers if you expected more."
        class="text-center"
      />
    </section>
  </Card>
</template>

