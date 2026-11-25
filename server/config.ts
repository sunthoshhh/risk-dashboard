import path from 'node:path'
import { z } from 'zod'

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1')

const schema = z.object({
  APP_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(8080),
  SESSION_SECRET: z.string().default('dev-only-secret-change-me'),
  SESSION_TTL_HOURS: z.coerce.number().default(12),
  COOKIE_SECURE: bool,
  DATA_DIR: z.string().default('./data'),
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./data/files'),
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_FORCE_PATH_STYLE: bool,
  S3_PREFIX: z.string().default('ba-module/'),
  LLM_MODE: z.enum(['mock', 'live']).default('mock'),
  LLM_ENDPOINT_URL: z.string().optional(),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  LLM_TIMEOUT_MS: z.coerce.number().default(120000),
  MAX_CONTEXT_CHARS: z.coerce.number().default(60000),
  MAX_UPLOAD_MB: z.coerce.number().default(25),
  TABLEAU_EMBED_URL: z.string().optional(),
  EXTRACT_API_KEY: z.string().optional(),
  ASSESSMENT_YEAR: z.coerce.number().optional(), // the year BAs are being prepared for; default: this calendar year
  DEMO_DATA: z.string().optional(), // 'true'/'false'; default: on in development, off elsewhere
  ADMIN_USERNAME: z.string().default('admin'),
  ADMIN_INITIAL_PASSWORD: z.string().optional(),
})

export type Config = z.infer<typeof schema> & { dbPath: string; storageDir: string; demoData: boolean }

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = schema.parse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== '')))
  if (parsed.APP_ENV === 'production') {
    if (parsed.SESSION_SECRET === 'dev-only-secret-change-me') {
      throw new Error('SESSION_SECRET must be set in production')
    }
    if (parsed.LLM_MODE === 'live' && (!parsed.LLM_ENDPOINT_URL || !parsed.LLM_MODEL)) {
      throw new Error('LLM_ENDPOINT_URL and LLM_MODEL are required when LLM_MODE=live')
    }
  }
  if (parsed.STORAGE_PROVIDER === 's3' && !parsed.S3_BUCKET) throw new Error('S3_BUCKET is required for s3 storage')
  // Test and production data are kept apart by environment name.
  const dbPath = parsed.APP_ENV === 'test' ? ':memory:' : path.resolve(parsed.DATA_DIR, `ba-${parsed.APP_ENV}.sqlite`)
  const storageDir = path.resolve(parsed.STORAGE_LOCAL_DIR, parsed.APP_ENV)
  const demoData = parsed.DEMO_DATA ? parsed.DEMO_DATA === 'true' : parsed.APP_ENV === 'development'
  return { ...parsed, dbPath, storageDir, demoData }
}
