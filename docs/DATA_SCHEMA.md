# BA data for the risk dashboard

The BA module keeps everything in one SQLite database (`<DATA_DIR>/ba-<APP_ENV>.sqlite`). The dashboard (Tableau or otherwise) should read **only** the flat view/CSV below, never the internal tables.

## Option A – CSV extract (recommended for Tableau)

| URL | Auth | Content |
|---|---|---|
| `GET /api/extract/ba-ratings.csv` | signed-in session, or header `x-api-key: <EXTRACT_API_KEY>` | **Final** BAs only |
| `GET /api/extract/ba-ratings.csv?status=all` | same | all BAs including drafts |

The file `extracts/ba_ratings_latest.csv` in object storage is also rewritten every time a BA is finalised or reopened (final BAs only), so a scheduled ETL can pick it up from the bucket instead of calling the API.

Set `EXTRACT_API_KEY` in the environment to let Tableau Prep / a scheduled job call the URL without a user login. Keep that key in a secret store.

## Option B – SQL view

`v_ba_ratings` (read-only view in the SQLite file). One row per **BA × subcategory**.

| Column | Type | Meaning |
|---|---|---|
| `ba_id` | int | internal BA id (stable) |
| `ref_number` | text | e.g. `BA-0001/2026`; empty until first finalised |
| `entity_id` | text | matches the dashboard's project id (e.g. `accounts-payable`) |
| `entity_name` | text | business unit / entity |
| `year` | int | assessment year |
| `status` | text | `draft`, `in_review` or `final` |
| `subcategory` | text | one of the 10 keys below |
| `impact` | int | value on the configured impact scale |
| `likelihood` | int | value on the configured likelihood scale |
| `score` | int | `impact × likelihood` |
| `priority` | text | label from the configured priority matrix (or the auditor's override) |
| `priority_overridden` | 0/1 | 1 if the auditor overrode the matrix |
| `reviewed` | 0/1 | section ticked as reviewed |
| `finalised_at` | ISO timestamp | empty unless final |
| `last_updated` | ISO timestamp | |
| `owner` | text | BA owner's display name |

The CSV has the same columns, in the order of its header row, plus `prior_year_score` (the same entity and subcategory in the final BA of the previous year, if any) and `change_vs_prior` (`up`, `down`, `same` or `n/a`).

### Subcategory keys

`human-resource`, `process-management`, `data-management`, `information-security`, `technology`, `legal-regulatory`, `business-continuity`, `third-party`, `fraud`, `physical-workplace-safety`

### Notes for the dashboard build

* Filter on `status = 'final'` for official figures.
* `impact`/`likelihood` use whatever scale admins configured; the numeric values are what is stored. If the scale length is ever changed, join on `year` to avoid mixing scales.
* `entity_id` equals the project ids used by the existing dashboard (`accounts-payable`, `payroll`, …), so BA ratings can be joined to the project data directly.
* Dashboard integration is read-only; nothing in the dashboard writes to the BA tables.

## Internal tables (for reference, not for dashboard use)

`users`, `sessions`, `entities`, `settings`, `bas`, `ba_sections`, `ba_files`, `ba_versions` (full JSON snapshot per version), `ba_exports`, `audit_log`, `ref_counters`, `ref_reservations`, `templates`. See `server/db.ts`.
