import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import {
  addScheduledItemSchema,
  calendarIdParamsSchema,
  createCalendarSchema,
  createLayerSchema,
  shiftScheduledItemsSchema,
  splitScheduledItemSchema,
  unsplitScheduledItemSchema,
  updateCalendarSchema,
  updateExceptionsSchema,
} from '../schemas/calendarSchemas.js'
import {
  ExceptionLayerRequiredError,
  LayerCreateViaUpdateForbiddenError,
  addScheduledItem,
  createCalendar,
  createLayer,
  deleteLayer,
  getCalendarById,
  listCalendars,
  shiftScheduledItems,
  splitScheduledItem,
  unsplitScheduledItem,
  updateCalendar,
  updateExceptions,
} from '../services/calendarService.js'
import { DEMO_MAX_LAYERS } from '../demo/writeGuardPolicy.js'

export type CalendarsRoutesOptions = {
  /** DEMO_MODE caps layers per calendar at DEMO_MAX_LAYERS. */
  demoMode?: boolean
}

export async function calendarsRoutes(
  app: FastifyInstance,
  options: CalendarsRoutesOptions = {}
) {
  app.get('/', async () => {
    return listCalendars()
  })

  app.get('/:calendarId', async (request) => {
    const { calendarId } = calendarIdParamsSchema.parse(request.params)
    const calendar = await getCalendarById(calendarId)
    if (!calendar) {
      throw app.httpErrors.notFound('Calendar not found')
    }
    return calendar
  })

  app.post('/', async (request, reply) => {
    const payload = createCalendarSchema.parse(request.body)
    const calendar = await createCalendar(payload)
    reply.code(201)
    return calendar
  })

  app.patch('/:calendarId', async (request, reply) => {
    const { calendarId } = calendarIdParamsSchema.parse(request.params)
    const body = updateCalendarSchema.parse(request.body)
    let calendar
    try {
      // WHY: DEMO_MODE layer create must go through POST .../layers (enforces the cap).
      calendar = await updateCalendar(calendarId, body, {
        allowCreateLayers: !options.demoMode,
      })
    } catch (error) {
      if (error instanceof LayerCreateViaUpdateForbiddenError) {
        return reply.code(403).send({
          message: `${error.message}. Use POST /api/calendars/:id/layers to add a layer.`,
          code: 'demo_layer_create_via_patch_forbidden',
          demoMode: true,
        })
      }
      throw error
    }
    if (!calendar) {
      throw app.httpErrors.notFound('Calendar not found')
    }
    return calendar
  })

  app.post('/:calendarId/layers', async (request, reply) => {
    const { calendarId } = calendarIdParamsSchema.parse(request.params)
    const body = createLayerSchema.parse(request.body)
    const result = await createLayer(calendarId, body, {
      maxLayers: options.demoMode ? DEMO_MAX_LAYERS : undefined,
    })
    switch (result.status) {
      case 'created':
        reply.code(201)
        return result.calendar
      case 'notFound':
        throw app.httpErrors.notFound('Calendar not found')
      case 'duplicateKey':
        throw app.httpErrors.conflict(`Layer ${body.key} already exists`)
      case 'layerLimit':
        return reply.code(403).send({
          message: `Demo calendars are limited to ${result.maxLayers} layers. Delete a layer to add another.`,
          code: 'demo_layer_limit_reached',
          demoMode: true,
          maxLayers: result.maxLayers,
        })
    }
  })

  app.delete('/:calendarId/layers/:layerKey', async (request) => {
    const { calendarId, layerKey } = z
      .object({
        calendarId: z.string().min(1),
        layerKey: z.string().min(1),
      })
      .parse(request.params)
    const calendar = await deleteLayer(calendarId, layerKey)
    if (!calendar) {
      throw app.httpErrors.notFound('Calendar or layer not found')
    }
    return calendar
  })

  app.post('/:calendarId/shift', async (request) => {
    const params = calendarIdParamsSchema.parse(request.params)
    const body = shiftScheduledItemsSchema.parse(request.body)

    const calendar = await shiftScheduledItems(params.calendarId, body)
    if (!calendar) {
      throw app.httpErrors.notFound('Calendar or day not found')
    }

    return calendar
  })

  app.patch('/:calendarId/exceptions', async (request, reply) => {
    const { calendarId } = calendarIdParamsSchema.parse(request.params)
    const body = updateExceptionsSchema.parse(request.body)
    let calendar
    try {
      // WHY: in DEMO_MODE only the layer-create route may add layers (it enforces the cap).
      calendar = await updateExceptions(calendarId, body, {
        requireExistingLayer: options.demoMode,
      })
    } catch (error) {
      if (error instanceof ExceptionLayerRequiredError) {
        return reply.code(403).send({
          message: `${error.message}. Exception edits in demo mode must target an existing exception layer.`,
          code: 'demo_exception_layer_required',
          demoMode: true,
        })
      }
      throw error
    }
    if (!calendar) {
      throw app.httpErrors.notFound('Calendar not found')
    }
    return calendar
  })

  app.post('/:calendarId/split', async (request) => {
    const { calendarId } = calendarIdParamsSchema.parse(request.params)
    const body = splitScheduledItemSchema.parse(request.body)
    const calendar = await splitScheduledItem(calendarId, body)
    if (!calendar) {
      throw app.httpErrors.notFound('Calendar or scheduled item not found')
    }
    return calendar
  })

  app.post('/:calendarId/unsplit', async (request) => {
    const { calendarId } = calendarIdParamsSchema.parse(request.params)
    const body = unsplitScheduledItemSchema.parse(request.body)
    const calendar = await unsplitScheduledItem(calendarId, body)
    if (!calendar) {
      throw app.httpErrors.notFound('Calendar or split group not found')
    }
    return calendar
  })

  app.post('/:calendarId/events', async (request) => {
    const { calendarId } = calendarIdParamsSchema.parse(request.params)
    const body = addScheduledItemSchema.parse(request.body)
    const calendar = await addScheduledItem(calendarId, body)
    if (!calendar) {
      throw app.httpErrors.notFound('Calendar not found')
    }
    return calendar
  })

  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ message: 'Route not found' })
  })

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof z.ZodError) {
      reply.status(400).send({
        message: 'Validation error',
        issues: error.issues,
      })
      return
    }

    const statusCode =
      typeof (error as { statusCode?: number }).statusCode === 'number'
        ? (error as { statusCode?: number }).statusCode!
        : 500

    const message =
      typeof (error as Error).message === 'string'
        ? (error as Error).message
        : 'Unexpected error'

    app.log.error({ err: error }, 'Unhandled error')
    reply.status(statusCode).send({ message })
  })
}

