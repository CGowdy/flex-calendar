<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import MiniCalendar from './MiniCalendar.vue'
import LayerQuickAddForm from './LayerQuickAddForm.vue'
import Popover from 'primevue/popover'
import { useCalendarStore } from '@stores/useCalendarStore'
import Card from './ui/Card.vue'
import EmptyState from './ui/EmptyState.vue'

import type {
  Calendar,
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

async function handleDeleteLayer(layerKey: string) {
  if (!confirm(`Delete this layer? All events in this layer will be removed.`)) {
    return
  }

  deletingLayerKey.value = layerKey
  try {
    await store.deleteLayerForActiveCalendar(layerKey)
  } catch (error) {
    console.error('Failed to delete layer:', error)
    alert(error instanceof Error ? error.message : 'Failed to delete layer')
  } finally {
    deletingLayerKey.value = null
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

function handleChainBehaviorChange(
  layerKey: string,
  kind: 'standard' | 'exception' | undefined,
  value: string
) {
  const chainBehavior = value === 'linked' ? 'linked' : 'independent'
  if (isExceptionLayer({ key: layerKey, kind }) && chainBehavior === 'linked') {
    return
  }
  store.updateLayerChainBehavior(layerKey, chainBehavior)
  void store.persistLayerChainBehavior(layerKey, chainBehavior).catch((error) => {
    console.error('Failed to persist layer chain setting:', error)
  })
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
          <div class="flex flex-wrap items-center gap-3">
            <input
              type="checkbox"
              :checked="store.visibleLayerKeys.includes(layer.key)"
              class="h-4 w-4 rounded border-slate-300 text-brand focus:ring-brand dark:border-slate-600"
              :aria-label="`Show ${layer.name}`"
              @change="store.setLayerVisibility(layer.key, ($event.target as HTMLInputElement).checked)"
            />
            <span class="min-w-0 flex-1 font-medium text-slate-700 dark:text-slate-200">
              {{ layer.name }}
            </span>
            <label class="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
              <span class="sr-only">Chain setting for {{ layer.name }}</span>
              <select
                class="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                :value="isExceptionLayer(layer) ? 'independent' : layer.chainBehavior"
                :disabled="isExceptionLayer(layer) || store.isLoading"
                :title="
                  isExceptionLayer(layer)
                    ? 'Exception layers stay independent (dates block scheduling)'
                    : 'Linked shifts followers; Independent moves only this item'
                "
                :aria-label="`Chain setting for ${layer.name}`"
                @change="
                  handleChainBehaviorChange(
                    layer.key,
                    layer.kind,
                    ($event.target as HTMLSelectElement).value
                  )
                "
              >
                <option value="linked">Linked</option>
                <option value="independent">Independent</option>
              </select>
            </label>
            <input
              class="h-5 w-10 cursor-pointer rounded border border-slate-200 bg-transparent p-0 dark:border-slate-600"
              type="color"
              :value="layer.color || '#64748b'"
              :aria-label="`Color for ${layer.name}`"
              title="Color"
              @input="(e) => { const v = (e.target as HTMLInputElement).value; store.updateLayerColor(layer.key, v); store.schedulePersistLayerColor(layer.key, v, 1200) }"
              @change="(e) => { const v = (e.target as HTMLInputElement).value; store.persistLayerColor(layer.key, v) }"
            />
            <button
              v-if="calendar.layers.length > 1"
              type="button"
              class="inline-flex h-6 w-6 items-center justify-center rounded text-slate-400 transition hover:bg-slate-100 hover:text-red-600 dark:hover:bg-slate-700 dark:hover:text-red-400"
              :disabled="deletingLayerKey === layer.key || store.isLoading"
              :title="`Delete ${layer.name} layer`"
              @click="handleDeleteLayer(layer.key)"
            >
              <span aria-hidden="true">×</span>
              <span class="sr-only">Delete {{ layer.name }} layer</span>
            </button>
          </div>
        </li>
      </ul>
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

