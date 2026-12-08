const UNITS = ['B', 'KB', 'MB', 'GB']

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 B'
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit++
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${UNITS[unit]}`
}

const dateFormatter = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

export function formatTime(unixSeconds: number): string {
  if (!unixSeconds) return '—'
  return dateFormatter.format(new Date(unixSeconds * 1000))
}

export function formatExpiry(expiresAt: number): string {
  if (!expiresAt) return '永不过期'
  const diff = expiresAt * 1000 - Date.now()
  if (diff <= 0) return '已过期'
  const minutes = Math.round(diff / 60000)
  if (minutes < 60) return `${minutes} 分钟后过期`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} 小时后过期`
  return `${Math.round(hours / 24)} 天后过期`
}

export function shortId(id: string): string {
  return id.length > 12 ? `${id.slice(0, 8)}…` : id
}
