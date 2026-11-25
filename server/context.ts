import type { FastifyBaseLogger } from 'fastify'
import type { Config } from './config.js'
import type { Db } from './db.js'
import type { LlmClient } from './llm/client.js'
import type { PriorBaProvider } from './priors/priors.js'
import type { StorageProvider } from './storage/storage.js'

/** Everything the services need, passed explicitly so tests can substitute any piece. */
export interface Ctx {
  cfg: Config
  db: Db
  storage: StorageProvider
  llm: LlmClient
  priors: PriorBaProvider[]
  log: FastifyBaseLogger
}
