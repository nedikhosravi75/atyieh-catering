const API_BASE = 'https://atyieh-food-api-v2.weblines.ir'

let authToken: string | null = null

export interface AuthUser {
  id: number
  username: string
  full_name: string
  assignment_id: number
  role_code: string
  role_name: string
  project_id: number | null
  center_id: number | null
}

interface LoginResponse {
  status: string
  token: string
}

interface MeResponse {
  status: string
  user: AuthUser
}

export function getAuthToken(): string | null {
  return authToken
}

export function clearAuthToken(): void {
  authToken = null
}

export async function login(
  username: string,
  password: string,
): Promise<AuthUser> {
  const response = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username, password }),
  })

  const data = (await response.json()) as LoginResponse & {
    message?: string
  }

  if (!response.ok || !data.token) {
    throw new Error(data.message || 'نام کاربری یا رمز عبور صحیح نیست.')
  }

  authToken = data.token

  try {
    return await getCurrentUser()
  } catch (error) {
    clearAuthToken()
    throw error
  }
}

export async function getCurrentUser(): Promise<AuthUser> {
  if (!authToken) {
    throw new Error('ابتدا وارد سامانه شوید.')
  }

  const response = await fetch(`${API_BASE}/api/auth/me`, {
    headers: {
      Authorization: `Bearer ${authToken}`,
    },
  })

  const data = (await response.json()) as MeResponse & {
    message?: string
  }

  if (!response.ok || !data.user) {
    if (response.status === 401) {
      clearAuthToken()
    }

    throw new Error(data.message || 'دریافت اطلاعات کاربر ناموفق بود.')
  }

  return data.user
}

export async function apiFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(options.headers)

  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`)
  }

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  })

  if (response.status === 401) {
    clearAuthToken()
  }

  return response
}
