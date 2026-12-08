/**
 * Effective exception-layer check — mirrors server `calendarService.isExceptionLayer`.
 * API DTOs normalize `kind`, but legacy / defensive client paths may only have `key`.
 */
export function isExceptionLayer(
  layer: { key: string; kind?: string } | undefined | null
): boolean {
  return layer?.kind === 'exception' || layer?.key === 'exceptions'
}
