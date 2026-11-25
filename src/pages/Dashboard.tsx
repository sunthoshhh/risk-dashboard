import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import Home from './Home'

/** Main page. Embeds the Tableau dashboard when TABLEAU_EMBED_URL is configured; otherwise shows the built-in mock-up dashboard. */
export default function Dashboard() {
  const [embed, setEmbed] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    api.get<{ tableauEmbedUrl: string | null }>('/api/config').then((c) => setEmbed(c.tableauEmbedUrl), () => setEmbed(null))
  }, [])
  if (embed === undefined) return <div className="p-10 text-muted">Loading…</div>
  if (!embed) return <Home />
  return <iframe title="Risk dashboard" src={embed} className="block h-[calc(100vh-110px)] w-full border-0" />
}
