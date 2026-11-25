# Audit Risk Intelligence Dashboard + BA Module

One application, one login:

1. **Login** – the entry point. Every page and API call requires a session.
2. **Dashboard** – home page. The risk dashboard mock-up (heatmap, project profile, risk detail, historical comparison), or an embedded Tableau dashboard if `TABLEAU_EMBED_URL` is set.
3. **BA Generation** – one page listing every function's BA, as a filterable table (default) or a status board. BAs are generated automatically from each function's stored DSA and audit findings. Statuses: **Created** (generated, untouched), **In review** (an auditor has edited or reviewed), **Finalised**, **Error** (a document is missing or a section failed). Click a function to open its editable BA; for an Error row with a missing document the click opens a page to upload the missing file, which is stored in object storage (S3-compatible) under `documents/<year>/<function>/<dsa|findings>/` and then the BA is generated.
4. **Document Upload** – mass upload of DSAs and audit findings (for example at the start of a new year). Files are matched to a function and a document type by their file name (`DSA_2027_Payroll.docx`, `Audit_findings_2027_Payroll.xlsx`); the page shows what each file is and where it was stored (toggle the full storage path), and a BA is generated as soon as a function has both documents. Unmatched, ambiguous or wrong-year files are reported and not stored.
5. **Settings** (admins only) – definitions, rating scales and priority matrix, reference number format, Word template, users, entities.

Stack: React + Vite + TypeScript + Tailwind + Recharts (front end); Node 22 + Fastify + SQLite (built-in `node:sqlite`) (back end). No cloud-provider SDK is required; S3-compatible storage is optional.

## Run locally

```bash
npm install
cp .env.example .env     # optional; defaults work (mock LLM, local files)
npm run dev              # web on http://localhost:5173, API on :8080
```

On the first start an admin user `admin` is created. If `ADMIN_INITIAL_PASSWORD` is not set, a random password is printed **once** in the API log (`FIRST RUN: ...`). You must change it at first sign-in.

**Demo mode (default in development):** no real LLM is used. `LLM_MODE=mock` returns hardcoded, realistic wording per entity and subcategory, and on first start 8 sample BAs are created (4 final BAs from 2025 and 4 from 2026 at different stages: mid-review with up/down arrows against last year, ready to finalise, inputs only, freshly generated), owned by two sample auditors. Set `DEMO_DATA=false` to start empty. The sample auditors have unknown passwords; an admin can set a temporary one under Settings > Users.

```bash
npm test                 # automated tests (extraction, LLM validation, priority matrix, numbering, finalisation, permissions)
npm run check            # renders every dashboard route
npm run build && npm run build:server && npm start     # production build, serves web + API on :8080
docker compose up --build                               # same, in a container
```

Dev helper: `scripts/seed-demo-ba.ts` creates a sample BA on a running local server.

## Documentation

* [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) – container/AWS deployment, all environment variables, backups, SSO later
* [docs/DATA_SCHEMA.md](docs/DATA_SCHEMA.md) – the flat view/CSV the dashboard reads
* [docs/TEMPLATES.md](docs/TEMPLATES.md) – editing the LLM prompts and the Word template tags

## How the BA workflow behaves

`Documents collected → BA generated automatically → Review and edit → Finalise and download`

* Each entity's DSA and audit findings live in object storage per assessment year. As soon as both exist, the BA is generated (one LLM call per subcategory) and every section is reviewed automatically. Last year's final BA is looked up in the library as the baseline. The document-management-system connector is a clearly marked stub (`server/priors/priors.ts`).
* Uploads (Word, Excel, PDF) are checked by extension, file signature, size and readable text; filenames are sanitised.
* Each of the 10 subcategories is generated in its own LLM call, validated against a schema (ratings must be on the configured scale, cited sources must be uploaded documents), retried once, and otherwise shows an error for that section only. **Regenerate this section** warns before overwriting your edits.
* Priority comes from the configurable matrix; the auditor can override it (and reset it).
* Every field is tagged *AI generated* or *Edited by auditor*. Edits autosave; **Save draft** also stores a restorable version.
* All 10 sections must be generated and ticked *Reviewed* (editing a section clears its tick). Finalising needs the confirmation checkbox, assigns a reference number such as `BA-0001/2026`, records who and when, exports Word and Excel first and only then locks the BA. If the export fails nothing is changed. Admins can reopen a final BA (it keeps its reference number).
* Everything is audited (generate, regenerate, edit, review, finalise, reopen, download, settings, users) and previous versions are kept.

## Decisions made where the brief was open

These are deliberate, small and easy to change:

* **BA status**: *Draft* until all sections have been generated, then *In review*, then *Final*.
* **Who can edit**: the BA's owner or an admin; other auditors can view and download. One place to change it: `canEdit()` in `server/bas.ts`.
* **One BA per entity and year.**
* **Reference numbers** are taken inside a database transaction when a BA is first finalised and never reused. If an export fails the reserved number is voided, so there can be a gap but never a duplicate.
* **Definitions** are managed by admins in Settings and shown read-only in a BA; the LLM never rewrites them.
* **Change vs last year** compares impact × likelihood with last year's value (up / down / unchanged / n/a).
* Passwords: scrypt hashes, 12+ characters, lock-out after 5 failed attempts, sessions in httpOnly cookies, CSRF header on all state-changing calls.

## Known limits / placeholders (marked in the code)

* **Single instance only** (SQLite + in-process generation jobs). See DEPLOYMENT.md.
* **DMS connector**: stub only (`DmsPriorProvider`).
* **Excel template**: the Excel export is built by the app; applying a company Excel template is not implemented.
* **Large documents** are truncated to `MAX_CONTEXT_CHARS` per category; chunking/retrieval is a marked placeholder in `server/llm/generate.ts`. Scanned PDFs without text cannot be read (OCR is not included).
* **S3 storage** is implemented but was not run against a real bucket in this repository's tests.
* **SSO**: the seam exists (`AuthProvider`); no SSO provider is implemented.
* Changing the *number of levels* of a rating scale does not rewrite ratings already stored in existing BAs.
* Uploaded documents are untrusted text sent to the LLM; the model has no tools, and its output is schema-validated before it is shown, but reviewers must still read what it wrote.
* `npm audit` reports a moderate advisory in a transitive dependency of `exceljs` (`uuid`); it is not reachable from user input in this app, but plan to update when a fixed `exceljs` is released.
