import { type Db, nowIso } from './db.js'

export type AuditAction =
  | 'login' | 'login_failed' | 'logout' | 'password_change'
  | 'ba_create' | 'upload' | 'generate' | 'regenerate' | 'edit' | 'review_toggle'
  | 'finalise' | 'reopen' | 'delete' | 'download' | 'settings_change' | 'user_create' | 'user_update'

export interface Actor {
  id: number | null
  username: string | null
}

/** Append-only audit trail: who did what, when. */
export function audit(db: Db, actor: Actor, action: AuditAction, baId: number | null, detail?: unknown) {
  db.prepare('INSERT INTO audit_log (ts, user_id, username, action, ba_id, detail_json) VALUES (?,?,?,?,?,?)').run(
    nowIso(), actor.id, actor.username, action, baId, detail === undefined ? null : JSON.stringify(detail),
  )
}
