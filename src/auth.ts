
const API_BASE = 'https://atyieh-food-api-v2.weblines.ir';

export interface AuthUser {
  id: number;
  username: string;
  full_name: string;
  assignment_id: number;
  role_code: string;
  role_name: string;
  project_id: number | null;
  center_id: number | null;
}

interface LoginResponse {
  status: string;
  token?: string;
  message?: string;
}

interface MeResponse {
  status: string;
  user?: AuthUser;
  message?: string;
}

// مدیریت توکن نشست
const TOKEN_KEY = 'atyieh_auth_token';

let authToken: string | null =
  typeof window !== 'undefined'
    ? sessionStorage.getItem(TOKEN_KEY)
    : null;

function saveAuthToken(token: string): void {
  authToken = token;

  if (typeof window !== 'undefined') {
    sessionStorage.setItem(TOKEN_KEY, token);
  }
}

export function getAuthToken(): string | null {
  return authToken;
}

export function clearAuthToken(): void {
  authToken = null;

  if (typeof window !== 'undefined') {
    sessionStorage.removeItem(TOKEN_KEY);
  }
}

// ورود کاربر
export async function login(
  username: string,
  password: string,
): Promise<AuthUser> {
  clearAuthToken();

  const response = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      username: username.trim(),
      password,
    }),
  });

  const data = (await response.json().catch(() => ({}))) as LoginResponse;

  if (!response.ok || !data.token) {
    throw new Error(
      data.message || 'نام کاربری یا رمز عبور صحیح نیست.',
    );
  }

  saveAuthToken(data.token);

  try {
    return await getCurrentUser();
  } catch (error) {
    clearAuthToken();
    throw error;
  }
}

// دریافت اطلاعات کاربر واردشده
export async function getCurrentUser(): Promise<AuthUser> {
  if (!authToken) {
    throw new Error('ابتدا وارد سامانه شوید.');
  }

  const response = await apiFetch('/api/auth/me');

  const data = (await response.json().catch(() => ({}))) as MeResponse;

  if (!response.ok || !data.user) {
    throw new Error(
      data.message || 'دریافت اطلاعات کاربر ناموفق بود.',
    );
  }

  return data.user;
}

// بررسی نشست فعلی هنگام بارگذاری مجدد برنامه
export async function restoreSession(): Promise<AuthUser | null> {
  if (!authToken) {
    return null;
  }

  try {
    return await getCurrentUser();
  } catch {
    clearAuthToken();
    return null;
  }
}

// ارسال درخواست‌های احراز هویت‌شده به API
export async function apiFetch(
  path: string,
  options: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(options.headers);

  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    clearAuthToken();
  }

  return response;
}
