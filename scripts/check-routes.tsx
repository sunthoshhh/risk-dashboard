// Renders every route (home, each project, each category, each history page) to catch crashes.
import { renderToString } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { DashboardRoutes } from '../src/App'
import { categoryRecords } from '../src/data/categories'
import { projects } from '../src/data/projects'
import { routes } from '../src/lib/queries'

const paths = new Set<string>([routes.home()])
for (const p of projects) {
  paths.add(routes.project(p.id))
  paths.add(routes.history(p.id))
}
for (const r of categoryRecords) if (r.assessed && r.year === 'FY2025') paths.add(routes.risk(r.projectId, r.categoryId))

let failed = 0
for (const path of paths) {
  try {
    const html = renderToString(
      <MemoryRouter initialEntries={[path]}>
        <DashboardRoutes />
      </MemoryRouter>,
    )
    if (html.includes('Page not found')) throw new Error('Page not found')
  } catch (e) {
    failed++
    console.error('FAIL', path, (e as Error).message)
  }
}
console.log(`${paths.size - failed}/${paths.size} routes rendered`)
if (failed) throw new Error("route check failed")
