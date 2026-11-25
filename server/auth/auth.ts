import crypto from 'node:crypto'
import { promisify } from 'node:util'
import { type Db, nowIso } from '../db.js'
import type { Role } from '../domain.js'

const scrypt = promisify(crypto.scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>

// ---- Password hashing (scrypt, per-user random salt). Format: scrypt$<saltB64>$<hashB64> ----------------------

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16)
  const hash = await scrypt(password, salt, 64)
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, hashB64] = stored.split('$')
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false
  const expected = Buffer.from(hashB64, 'base64')
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length)
  return crypto.timingSafeEqual(actual, expected)
}

export function validatePasswordStrength(pw: string): string | null {
  if (pw.length < 12) return 'Password must be at least 12 characters.'
  if (!/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) return 'Password must include upper case, lower case and a number.'
  return null
}

// ---- Users ----------------------------------------------------------------------------------------------

export interface User {
  id: number
  username: string
  displayName: string
  role: Role
  mustChangePassword: boolean
  active: boolean
}

interface UserRow {
  id: number
  username: string
  display_name: string
  password_hash: string
  role: Role
  must_change_password: number
  active: number
}

const toUser = (r: UserRow): User => ({
  id: r.id, username: r.username, displayName: r.display_name, role: r.role,
  mustChangePassword: !!r.must_change_password, active: !!r.active,
})

/**
 * Authentication provider seam. The local implementation checks the users table.
 * SSO PLACEHOLDER: to move to the organisation's single sign-on, add a provider that validates the
 * IdP assertion (OIDC/SAML) and returns the matching local user (create on first sign-in, map IdP groups to roles),
 * then select it here. Sessions, roles and every route below stay unchanged.
 */
export interface AuthProvider {
  authenticate(username: string, password: string): Promise<User | null>
}

export class LocalAuthProvider implements AuthProvider {
  constructor(private db: Db) {}
  async authenticate(username: string, password: string): Promise<User | null> {
    const row = this.db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(username) as UserRow | undefined
    // Compare against a dummy hash when the user is unknown so response time does not reveal valid usernames.
    const ok = await verifyPassword(password, row?.password_hash ?? 'scrypt$AAAAAAAAAAAAAAAAAAAAAA==$AAAA')
    if (!row || !ok || !row.active) return null
    return toUser(row)
  }
}

export async function createUser(
  db: Db,
  input: { username: string; displayName: string; password: string; role: Role; mustChangePassword: boolean },
): Promise<User> {
  const hash = await hashPassword(input.password)
  const info = db
    .prepare('INSERT INTO users (username, display_name, password_hash, role, must_change_password, active, created_at) VALUES (?,?,?,?,?,1,?)')
    .run(input.username, input.displayName, hash, input.role, input.mustChangePassword ? 1 : 0, nowIso())
  return getUser(db, Number(info.lastInsertRowid))!
}

export const getUser = (db: Db, id: number): User | null => {
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as UserRow | undefined
  return row ? toUser(row) : null
}

export async function setPassword(db: Db, userId: number, password: string, mustChange: boolean) {
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?').run(
    await hashPassword(password), mustChange ? 1 : 0, userId,
  )
}

export async function verifyUserPassword(db: Db, userId: number, password: string): Promise<boolean> {
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string } | undefined
  return !!row && verifyPassword(password, row.password_hash)
}

// ---- Sessions: random token in an httpOnly cookie; only its SHA-256 is stored -------------------------------------

const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex')

export function createSession(db: Db, userId: number, ttlHours: number): { token: string; expiresAt: Date } {
  const token = crypto.randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + ttlHours * 3600_000)
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?,?,?)').run(sha(token), userId, expiresAt.toISOString())
  return { token, expiresAt }
}

export function userFromSession(db: Db, token: string | undefined): User | null {
  if (!token) return null
  const row = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?')
    .get(sha(token)) as { user_id: number; expires_at: string } | undefined
  if (!row) return null
  if (new Date(row.expires_at) < new Date()) {
    destroySession(db, token)
    return null
  }
  const user = getUser(db, row.user_id)
  return user?.active ? user : null
}

export const destroySession = (db: Db, token: string) => void db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(token))
export const destroyUserSessions = (db: Db, userId: number) => void db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId)
