import type { Share } from './api'

export interface RecentShare {
  id: string
  title: string
  kind: Share['kind']
  url: string
  created_at: number
  delete_token: string
}

const KEY = 'smn.recent'
const LIMIT = 20

export function loadRecent(): RecentShare[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as RecentShare[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function remember(share: Share): RecentShare[] {
  if (!share.delete_token) return loadRecent()
  const entry: RecentShare = {
    id: share.id,
    title: share.title,
    kind: share.kind,
    url: share.url,
    created_at: share.created_at,
    delete_token: share.delete_token,
  }
  const next = [entry, ...loadRecent().filter((item) => item.id !== share.id)].slice(0, LIMIT)
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}

export function forget(id: string): RecentShare[] {
  const next = loadRecent().filter((item) => item.id !== id)
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}

export function findRecent(id: string): RecentShare | undefined {
  return loadRecent().find((item) => item.id === id)
}
