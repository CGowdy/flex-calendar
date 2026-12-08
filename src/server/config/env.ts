import { config as loadEnv } from 'dotenv'
import { z } from 'zod'

loadEnv()

/** Parse common truthy env flag strings without treating "false" as true. */
const booleanFlag = (defaultValue = false) =>
  z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((value) => {
      if (value === undefined) return defaultValue
      if (typeof value === 'boolean') return value
      const normalized = value.trim().toLowerCase()
      return normalized === '1' || normalized === 'true' || normalized === 'yes'
    })

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3333),
  HOST: z.string().default('0.0.0.0'),
  MONGODB_URI: z
    .string()
    .min(1, 'MONGODB_URI is required')
    .default('mongodb://localhost:27018/flex-calendar'),
  CORS_ORIGIN: z.string().optional(),
  /**
   * Portfolio / public demo mode:
   * - seed portfolio sample on API boot
   * - enable POST /api/demo/reset
   * - public write guard (block wipe/create spam; allow DnD + exceptions; rate-limit reset)
   */
  DEMO_MODE: booleanFlag(false),
  /** Seed portfolio sample on boot without enabling write guards / public reset. */
  DEMO_SEED_ON_BOOT: booleanFlag(false),
})

export type AppEnv = z.infer<typeof envSchema>

export const env: AppEnv = envSchema.parse(process.env)

