import { type Db, nowIso, tx } from './db.js'
import { formatReference } from './settings.js'

/**
 * Transactional reference numbering.
 * reserve():  atomically takes the next number for `year` (BEGIN IMMEDIATE serialises writers) and records it as 'reserved'.
 * confirm():  marks it 'used' once the BA has been finalised and exported.
 * release():  marks it 'voided' if the export failed. A voided number is never reused, so duplicates are impossible
 *             (the cost is a gap in the sequence, which is the safe trade-off).
 * ref_number is also UNIQUE on the bas table, so a duplicate would be rejected by the database as a last line of defence.
 */
export function reserveReference(db: Db, baId: number, year: number, format: string): string {
  return tx(db, () => {
    const row = db.prepare('SELECT last_seq FROM ref_counters WHERE year = ?').get(year) as { last_seq: number } | undefined
    const seq = (row?.last_seq ?? 0) + 1
    db.prepare(
      `INSERT INTO ref_counters (year, last_seq) VALUES (?, ?)
       ON CONFLICT(year) DO UPDATE SET last_seq = excluded.last_seq`,
    ).run(year, seq)
    const ref = formatReference(format, year, seq)
    db.prepare('INSERT INTO ref_reservations (ref_number, ba_id, state, created_at) VALUES (?,?,?,?)').run(ref, baId, 'reserved', nowIso())
    return ref
  })
}

export const confirmReference = (db: Db, ref: string) =>
  void db.prepare("UPDATE ref_reservations SET state = 'used' WHERE ref_number = ?").run(ref)

export const releaseReference = (db: Db, ref: string) =>
  void db.prepare("UPDATE ref_reservations SET state = 'voided' WHERE ref_number = ?").run(ref)
