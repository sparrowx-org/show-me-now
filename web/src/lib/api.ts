export type Kind = 'text' | 'code' | 'html' | 'markdown' | 'file'

export interface Share {
  id: string
  kind: Kind
  title: string
  filename: string
  mime: string
  lang: string
  size: number
  created_at: number
  expires_at: number
  views: number
  locked: boolean
  previewable: boolean
  url: string
  raw_url: string
  preview_url: string
  download_url: string
  delete_token?: string
}

export interface AppConfig {
  max_upload_bytes: number
  upload_token_required: boolean
  max_ttl_seconds: number
  default_ttl_seconds: number
}

export interface CreatePayload {
  content?: string
  kind?: Kind
  title?: string
  filename?: string
  lang?: string
  password?: string
  ttl?: number
  alias?: string
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const TOKEN_KEY = 'smn.uploadToken'

export function getUploadToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? ''
}

export function setUploadToken(token: string): void {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  else localStorage.removeItem(TOKEN_KEY)
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  const token = getUploadToken()
  if (token) headers.set('X-Upload-Token', token)

  const res = await fetch(url, { ...init, headers })
  if (!res.ok) {
    let message = `请求失败 (${res.status})`
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) message = body.error
    } catch {
      /* keep the generic message */
    }
    throw new ApiError(res.status, message)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

export const api = {
  config: () => request<AppConfig>('/api/config'),

  get: (id: string) => request<Share>(`/api/shares/${encodeURIComponent(id)}`),

  unlock: (id: string, password: string) =>
    request<{ ok: boolean }>(`/api/shares/${encodeURIComponent(id)}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }),

  remove: (id: string, deleteToken: string) =>
    request<{ ok: boolean }>(`/api/shares/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { 'X-Delete-Token': deleteToken },
    }),

  createText: (payload: CreatePayload) =>
    request<Share>('/api/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  /** Multipart upload with progress reporting. */
  createFile: (form: FormData, onProgress?: (fraction: number) => void) =>
    new Promise<Share>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', '/api/shares')
      const token = getUploadToken()
      if (token) xhr.setRequestHeader('X-Upload-Token', token)
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && onProgress) onProgress(event.loaded / event.total)
      }
      xhr.onload = () => {
        const ok = xhr.status >= 200 && xhr.status < 300
        let message = `请求失败 (${xhr.status})`
        let body: Share | undefined
        try {
          body = JSON.parse(xhr.responseText) as Share
          if (!ok && (body as unknown as { error?: string })?.error) {
            message = (body as unknown as { error: string }).error
          }
        } catch {
          /* keep the generic message */
        }
        if (ok && body) resolve(body)
        else reject(new ApiError(xhr.status, message))
      }
      xhr.onerror = () => reject(new ApiError(0, '网络错误'))
      xhr.send(form)
    }),
}
