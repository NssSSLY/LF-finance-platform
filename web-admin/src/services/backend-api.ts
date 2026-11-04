export const backendEnabled = import.meta.env.VITE_BACKEND_ENABLED === "true";
const base = String(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}
let csrf: { headerName: string; token: string } | undefined;
export function clearCsrf() {
  csrf = undefined;
}
export async function request<T = any>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const method = init.method || "GET";
  const headers = new Headers(init.headers);
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    if (!csrf) {
      const r = await fetch(base + "/api/auth/csrf", {
        credentials: "include",
      });
      if (!r.ok)
        throw new ApiError(r.status, "CSRF_UNAVAILABLE", "请求验证服务不可用");
      csrf = await r.json();
    }
    headers.set(csrf!.headerName, csrf!.token);
  }
  const response = await fetch(base + path, {
    ...init,
    headers,
    credentials: "include",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401)
      window.dispatchEvent(new Event("backend-session-expired"));
    throw new ApiError(
      response.status,
      result.code || "HTTP_ERROR",
      result.message || `请求失败（${response.status}）`,
      result.details,
    );
  }
  return result.data ?? result;
}
export function send<T = any>(
  path: string,
  method: string,
  body: unknown,
  headers?: Record<string, string>,
) {
  return request<T>(path, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
