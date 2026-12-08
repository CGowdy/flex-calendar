/**
 * FLIP-style animation for scheduled-item badges after a chain reflow.
 * Captures first positions, then after the DOM updates plays a short ease
 * from old → new so followers don't teleport.
 */
export function useReflowAnimation(options?: {
  durationMs?: number
  selector?: string
}) {
  const durationMs = options?.durationMs ?? 420
  const selector = options?.selector ?? '[data-scheduled-item-id]'
  let playGeneration = 0

  function capturePositions(root?: ParentNode | null): Map<string, DOMRect> {
    const map = new Map<string, DOMRect>()
    const scope = root ?? document
    scope.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      const id = el.dataset.scheduledItemId
      if (!id) return
      map.set(id, el.getBoundingClientRect())
    })
    return map
  }

  function play(from: Map<string, DOMRect>, root?: ParentNode | null): void {
    if (from.size === 0 || typeof document === 'undefined') return
    const scope = root ?? document
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) return

    const generation = ++playGeneration
    scope.querySelectorAll<HTMLElement>(selector).forEach((el) => {
      // Clear any in-flight transform so a second play cannot leave a stuck offset.
      el.style.transition = ''
      el.style.transform = ''

      const id = el.dataset.scheduledItemId
      if (!id) return
      const first = from.get(id)
      if (!first) return
      const last = el.getBoundingClientRect()
      const dx = first.left - last.left
      const dy = first.top - last.top
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return

      el.style.transform = `translate(${dx}px, ${dy}px)`
      el.style.transition = 'transform 0s'
      // Force layout so the starting transform sticks before transitioning.
      void el.offsetWidth
      el.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
      el.style.transform = 'translate(0, 0)'

      const cleanup = () => {
        if (playGeneration !== generation) return
        el.style.transition = ''
        el.style.transform = ''
        el.removeEventListener('transitionend', cleanup)
      }
      el.addEventListener('transitionend', cleanup)
      window.setTimeout(cleanup, durationMs + 80)
    })
  }

  return { capturePositions, play }
}
