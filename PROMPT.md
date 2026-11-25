# Build: Audit Risk Intelligence Dashboard (clickable mock-up)

Build a clickable front-end mock-up of an internal audit risk dashboard with four pages. Four reference screenshots are in `./reference/`. **Open and study all four before writing any code.** The finished pages must match them as closely as possible in layout, spacing, colours, typography, card styling, chart types and copy. Treat the screenshots as the design spec. Where this prompt gives data values, use the prompt's values (they fix inconsistencies in the screenshots), but keep the visual design identical.

| Screenshot | Page | Route |
|---|---|---|
| `01_portfolio_home.png` | Portfolio Risk Overview (home) | `/` |
| `02_project_overview.png` | Project Risk Profile | `/project/:projectId` |
| `03_risk_detail.png` | Risk detail for one risk category | `/project/:projectId/risk/:categoryId` |
| `04_historical_comparison.png` | Historical BA Comparison | `/project/:projectId/history` |

This is a demo for non-technical auditors. It runs locally, uses mock data only, has no backend, no login and no API calls.

## Tech stack

- React + Vite + TypeScript
- Tailwind CSS for styling
- Recharts for the donut, line and bar charts (the heatmap is a hand-built CSS grid, not a chart library)
- React Router for the four routes
- lucide-react for the small icons (document, gear, shield, magnifier, target, bar chart, trend line)
- All mock data in `src/data/` as typed TypeScript modules. No hard-coded numbers inside components: every number, label and badge on screen must come from the data files, so changing one value updates every page consistently.

`npm install && npm run dev` must work with no extra setup. Add a short README explaining how to run it and where the data lives.

## Navigation (the core of the demo)

1. **Home → Project.**
   - Clicking a dot in the Project Risk Heatmap opens that project's page.
   - If a cell holds more than one project, show one dot with a small count badge. Clicking it opens a small popover listing those projects, and clicking a name navigates.
   - Hovering a dot shows a tooltip with the project name, rating, impact and likelihood.
   - Rows in the High Risk Projects and Low Risk Projects tables are also clickable and go to the same page.
2. **Project → Historical.**
   - Clicking the "Historical BA Comparison" card on the project page goes to `/project/:id/history`. Make the whole card header clickable and add a small "View full history ›" link at its top right, styled like the "Compare with previous BAs ›" button on the risk page.
3. **Project → Risk.**
   - Clicking any bar in "Risk Contribution by Category" opens that category's risk detail page.
   - Clicking any row in the Historical BA Comparison table on the project page does the same.
4. **Risk → Historical.** The "Compare with previous BAs ›" button goes to the history page for that project. Scroll to the row for this category and give it a brief highlight.
5. **Back links.**
   - The risk and history pages keep the "‹ Back to project view" link from the screenshots.
   - Add a matching "‹ Back to portfolio" link above the project page title. Same style and position as the other back links.
6. Clickable elements get a pointer cursor and a subtle hover state (slight lift or darker border). Nothing else changes visually.

## Global design tokens

Sample exact colours from the screenshots where you can. These are the starting values:

- Page background `#F4F6FA`. Cards white, 1px border `#E3E8EF`, radius 12px, very soft shadow.
- Home header bar: navy `#0F2A4A`, white title, right-aligned small caps meta text in light grey-blue.
- Page titles on the other pages: navy `#1B3A6B`, bold, about 30px. Subtitles grey `#6B7A90`, about 14px, with " | " separators.
- Font: Inter (load from Google Fonts), with a system sans-serif fallback.
- Rating bands. Use these everywhere a rating badge, chip or heatmap legend appears:

| Rating | Score (Impact × Likelihood) | Colour |
|---|---|---|
| Low | 1–4 | `#2E9E4F` |
| Low-Medium | 5–7 | `#8BC34A` |
| Medium | 8–14 | `#F4C430` |
| High | 15–19 | `#F57C1F` |
| Very High | 20–25 | `#E53935` |

- Badges and chips are rounded pills.
  - Very High, High and Low have white text.
  - Medium and Low-Medium have dark text.
- KPI accent colours on the home page: red `#E53935`, orange `#F57C1F`, purple `#6A4FD0`.

## Page 1: Portfolio Risk Overview (`/`)

Match `01_portfolio_home.png`.

- **Header bar:**
  - Title "Portfolio Risk Overview".
  - Right side shows "INTERNAL AUDIT | MAS REGULATED ENTITY" with "As at 31 Aug 2026" beneath it.
- **Three KPI cards** with a large coloured number, label and faint icon on the right:
  - 12 High Impact Projects (red, bar icon)
  - 8 Rating Changes (orange, trend icon)
  - 5 Incidents (purple, shield icon)
  - These are portfolio-level figures stored in `portfolio.ts`.
- **Project Risk Heatmap** (left):
  - 5×5 grid. Impact runs on the x-axis and Likelihood on the y-axis, labelled Very Low (1) to Very High (5), with axis arrows and titles as in the screenshot.
  - Legend at the top right.
  - Cell colours follow the screenshot exactly. Rows below are listed from Likelihood 5 at the top, columns from Impact 1 to 5:
    - L5: yellow, orange, orange-red, red, red
    - L4: light green, yellow, orange, orange-red, red
    - L3: green, light green, yellow, orange, orange
    - L2: green, green, light green, yellow, yellow
    - L1: dark green, green, green, light green, yellow
  - Dots are navy circles with a white ring, placed from project data.
- **Operational Risk Drivers** (right): a donut with "RISK MIX" in the centre, segment labels inside the segments and a legend with percentages:
  - Technology & Systems Risk 28%
  - Third-Party / Vendor Risk 22%
  - Human Resource Risk 18%
  - Process & Control Risk 15%
  - Cyber Security Risk 12%
  - Data Quality Risk 5%
  - Colours should match the screenshot.
- **High Risk Projects** table:
  - Pale red header band with a red title.
  - Columns are Project Name, Risk Rating badge, Impact and Likelihood.
  - Lists all projects rated High or Very High, sorted by score descending.
- **Low Risk Projects** table:
  - Pale green header band with a green title.
  - Lists all projects rated Low, sorted by score descending.

## Page 2: Project Risk Profile (`/project/:projectId`)

Match `02_project_overview.png`. Accounts Payable is the fully specified example below.

- **Title and subtitle:**
  - Title "Project Risk Profile – {project name}".
  - Subtitle "{department} | Assessment year FY2025 | Approved BA/ITI dataset".
- **Five KPI cards:**
  - Risk Rating (badge)
  - Impact
  - Likelihood
  - Control Effectiveness (orange text, for example "Needs Improvement")
  - Risks Assessed (number of categories)
- **Risk Forecast & Trend by Assessment Year:**
  - Line chart of Impact (blue, circle markers) and Likelihood (orange, square markers) for FY2022 to FY2025.
  - A dashed red forecast line runs from FY2025 to FY2026F.
  - A shaded red forecast band is labelled "Forecast 4–5".
  - Y-axis runs 1 to 5. Legend sits below the chart, with an outlook sentence under it.
- **Risk Contribution by Category:**
  - Horizontal bar chart sorted descending, with the value at the end of each bar.
  - Bar colour follows each category's rating band.
  - Caption "Inherent score (Impact × Likelihood)".
- **Project Commentary & Assessment Overview:** five icon rows:
  - Project Overview
  - Key Assessment Drivers
  - Control Environment
  - Audit Considerations
  - Management Action Focus
- **Historical BA Comparison** card:
  - Table with #, Risk Category, FY2023, FY2024, FY2025 (score chips coloured by rating band) and a YoY arrow (red ▲ up, green ▼ down, grey ▶ flat).
  - A "Total Inherent Score" row at the bottom, computed from the data.
  - Show "–" for years where a category was not assessed.

## Page 3: Risk detail (`/project/:projectId/risk/:categoryId`)

Match `03_risk_detail.png`.

- **Header:**
  - "‹ Back to project view" link.
  - Category title.
  - Subtitle "{project} | {category} | FY2025 assessment".
- **Rating strip:**
  - Impact and Likelihood numbers.
  - Inherent and Residual badges.
  - "Compare with previous BAs ›" button on the right.
- **Incidents (last 12 months) · {n}:** table with Date, What happened, Loss and Status columns.
- **Audit findings · {n}:**
  - Each finding is a card with a left accent bar coloured by severity.
  - Shows the finding ID, severity badge, description and status line.
- **Assessment Commentary:** four icon rows:
  - Overview
  - Key Assessment Drivers
  - Reason for Rating
  - Management Action Focus

## Page 4: Historical BA Comparison (`/project/:projectId/history`)

Match `04_historical_comparison.png`.

- **Header:**
  - "‹ Back to project view" link.
  - Title "Historical BA Comparison".
  - Subtitle "{project} | Current assessment (FY2025) side by side with previous BAs". This is project-level, so do not put a category in the subtitle.
- **Four KPI cards:**
  - FY2023 total inherent score
  - FY2024 total with a red ▲ delta
  - FY2025 (current) total with delta
  - Direction (red "Rising for N years", green "Falling for N years" or grey "Stable")
  - All values are computed from the category data.
- **Risk-by-risk change table:**
  - Columns are #, Risk Category, FY2023, FY2024 and FY2025 (current).
  - Each year cell holds a short risk title on a pale yellow highlight strip, a rating badge (with a red "▲ +1" when the rating band moved up a step, green "▼ −1" when down), and one grey description line.
  - The legend at the top right reads "Highlight = risk description reworded since previous BA". Only apply the yellow strip when the title text differs from the previous year.
  - If a category was not assessed in a year, the cell shows grey "Not assessed" text and a grey description, with no badge.
  - Show all categories for the project, ordered by FY2025 score descending.
- **Overall Commentary** box at the bottom.

## Mock data

Create `src/data/portfolio.ts`, `projects.ts`, `categories.ts`, `incidents.ts`, `findings.ts` and `commentary.ts`. Keep the shapes flat and table-like, with one record per project, per project-category-year, per incident and per finding, so the structure can later be reproduced in Tableau. Derive score as Impact × Likelihood and derive rating from the bands table above. Never store a rating that contradicts its score.

### Projects (FY2025)

| Project | Department | Impact | Likelihood | Score | Rating |
|---|---|---|---|---|---|
| Accounts Payable | Finance Department | 5 | 5 | 25 | Very High |
| Custody & Other Facilities to Central Banks & International FIs | Banking Department | 4 | 4 | 16 | High |
| Tax Reporting | Finance Department | 4 | 4 | 16 | High |
| Finance Services | Finance Department | 5 | 3 | 15 | High |
| Treasury Operations | Treasury Department | 3 | 3 | 9 | Medium |
| Procurement | Corporate Services | 2 | 4 | 8 | Medium |
| Payroll | Human Resources | 3 | 2 | 6 | Low-Medium |
| Budgetary Control | Finance Department | 2 | 2 | 4 | Low |
| Accounts Receivable | Finance Department | 2 | 2 | 4 | Low |
| Verification of AGD Returns | Finance Department | 1 | 2 | 2 | Low |

### Accounts Payable: fully specified

- Control Effectiveness "Needs Improvement".
- Trend: FY2022 I3 L3, FY2023 I3 L4, FY2024 I4 L4, FY2025 I5 L5. Forecast FY2026F 4.5 with a band from 4 to 5.
- Outlook text: "Outlook FY2026: stays Very High unless payment-control actions close; range 4–5 on both scales."

Category scores and history. Each FY2025 score is that category's FY2025 Impact × Likelihood; pick an I and L pair that multiplies to it.

| Category | FY2023 | FY2024 | FY2025 |
|---|---|---|---|
| Process Management | 12 | 16 | 25 (I5 L5) |
| Fraud | 10 | 12 | 18 |
| Data Management | 8 | 10 | 14 |
| Information Security | 9 | 11 | 12 |
| Third Party | 7 | 9 | 10 |
| Technology | 8 | 10 | 9 |
| Legal & Regulatory | 5 | 6 | 8 |
| Business Continuity | not assessed | not assessed | 7 |
| Human Resource | 6 | 7 | 6 |
| Physical Security & Workplace Safety | 4 | 4 | 4 |

Use the risk titles and descriptions from `04_historical_comparison.png` for Process Management, Data Management, Information Security, Technology and Business Continuity. Write similar short ones for the other categories.

Use the commentary text from `02_project_overview.png` for the project commentary and from `04_historical_comparison.png` for the overall commentary.

**Process Management risk detail:** use exactly the content in `03_risk_detail.png`.
- Inherent Very High, Residual High.
- Three incidents: 12 Aug 2026, 03 Jun 2026 and 19 Feb 2026, with the text, loss and status shown.
- Two findings:
  - IA-2026-014: High, Open · due 31 Oct 2026.
  - IA-2025-031: Medium, In progress.
- The four commentary rows as shown.

### Every other project and category

Generate plausible, internally consistent mock data in the same shape, so every click lands on a fully populated page with no empty states. Use deterministic values with no randomness at runtime.
- Each project's categories should roughly add up to its overall rating.
- Each category should have 0–3 incidents and 0–2 findings.
- Commentary should be short and written in the same tone.

## Quality bar

- Put each page side by side with its screenshot and fix differences in spacing, font size, colour and alignment before calling it done.
- Design for a 1440×900 desktop viewport. It does not need to be mobile responsive, but nothing should overflow or overlap at 1280px wide.
- No console errors. All four routes work on refresh.
- Run a quick check that every project and every category route renders.
