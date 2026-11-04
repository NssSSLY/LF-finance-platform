export const serviceConfigured = () => !!import.meta.env.VITE_API_BASE_URL;
export async function dingtalkRequest(path: string, body?: unknown) {
  const base = import.meta.env.VITE_API_BASE_URL;
  if (!base) throw new Error("尚未配置服务端连接，请由管理员完成接口接入");
  const response = await fetch(
    `${String(base).replace(/\/$/, "")}/api/integrations/dingtalk/${path}`,
    {
      method: body ? "POST" : "GET",
      credentials: "include",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    },
  );
  if (!response.ok) throw new Error(`服务端请求失败（${response.status}）`);
  const result = await response.json();
  if (
    result.code &&
    result.code !== "OK" &&
    result.code !== "SUCCESS" &&
    result.code !== 0
  )
    throw new Error(result.message || "接口返回错误");
  return result.data ?? result;
}
