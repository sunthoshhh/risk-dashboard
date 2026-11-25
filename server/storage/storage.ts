import fs from 'node:fs/promises'
import path from 'node:path'
import type { Config } from '../config.js'

/** Persistent object storage for uploads, exports and templates. Keys are forward-slash relative paths. */
export interface StorageProvider {
  put(key: string, data: Buffer, contentType?: string): Promise<void>
  get(key: string): Promise<Buffer>
  exists(key: string): Promise<boolean>
}

function assertSafeKey(key: string) {
  if (key.includes('..') || key.startsWith('/') || key.includes('\\')) throw new Error(`Unsafe storage key: ${key}`)
}

/** Local disk. In containers, mount STORAGE_LOCAL_DIR on a persistent volume. */
export class LocalStorage implements StorageProvider {
  constructor(private root: string) {}
  private full(key: string) {
    assertSafeKey(key)
    return path.join(this.root, ...key.split('/'))
  }
  async put(key: string, data: Buffer) {
    const p = this.full(key)
    await fs.mkdir(path.dirname(p), { recursive: true })
    await fs.writeFile(p, data)
  }
  get(key: string) {
    return fs.readFile(this.full(key))
  }
  async exists(key: string) {
    return fs.access(this.full(key)).then(() => true, () => false)
  }
}

/** In-memory store for tests. */
export class MemoryStorage implements StorageProvider {
  files = new Map<string, Buffer>()
  async put(key: string, data: Buffer) {
    assertSafeKey(key)
    this.files.set(key, data)
  }
  async get(key: string) {
    const f = this.files.get(key)
    if (!f) throw new Error(`Not found: ${key}`)
    return f
  }
  async exists(key: string) {
    return this.files.has(key)
  }
}

/**
 * S3-compatible storage (AWS S3, MinIO, etc.). Credentials come from the default AWS credential chain
 * (e.g. the task/instance IAM role); nothing is configured in code.
 * NOTE: written against the SDK documentation and not exercised against a real bucket in this repository's tests.
 */
export async function createS3Storage(cfg: Config): Promise<StorageProvider> {
  const { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand } = await import('@aws-sdk/client-s3')
  const client = new S3Client({
    region: cfg.S3_REGION,
    endpoint: cfg.S3_ENDPOINT || undefined,
    forcePathStyle: cfg.S3_FORCE_PATH_STYLE,
  })
  const Bucket = cfg.S3_BUCKET!
  const k = (key: string) => {
    assertSafeKey(key)
    return `${cfg.S3_PREFIX}${cfg.APP_ENV}/${key}`
  }
  return {
    async put(key, data, contentType) {
      await client.send(new PutObjectCommand({ Bucket, Key: k(key), Body: data, ContentType: contentType }))
    },
    async get(key) {
      const out = await client.send(new GetObjectCommand({ Bucket, Key: k(key) }))
      return Buffer.from(await out.Body!.transformToByteArray())
    },
    async exists(key) {
      try {
        await client.send(new HeadObjectCommand({ Bucket, Key: k(key) }))
        return true
      } catch {
        return false
      }
    },
  }
}

export async function createStorage(cfg: Config): Promise<StorageProvider> {
  if (cfg.APP_ENV === 'test') return new MemoryStorage()
  return cfg.STORAGE_PROVIDER === 's3' ? createS3Storage(cfg) : new LocalStorage(cfg.storageDir)
}
