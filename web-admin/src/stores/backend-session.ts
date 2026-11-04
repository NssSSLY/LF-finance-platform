import { defineStore } from "pinia";
import { ref } from "vue";
import { request, clearCsrf, ApiError } from "../services/backend-api";
import type { EntityId } from "../types";
import type { Permission } from "../models/business";
export interface ServerUser {
  id: string;
  username: string;
  name: string;
  department: string;
  entityIds: EntityId[];
  permissions: Permission[];
  pages: string[];
  enabled: boolean;
  allProjects: boolean;
}
export const useBackendSession = defineStore("backend-session", () => {
  const user = ref<ServerUser | null>(null),
    loaded = ref(false),
    metadata = ref<{
      entities: { id: EntityId; name: string }[];
      people: { id: string; name: string; department: string }[];
      projectTypes: string[];
    }>({ entities: [], people: [], projectTypes: [] });
  let pending: Promise<void> | undefined;
  async function ensure() {
    if (loaded.value) return;
    if (!pending)
      pending = (async () => {
        try {
          user.value = await request("/api/auth/me");
          metadata.value = await request("/api/bootstrap");
          loaded.value = true;
        } catch (e) {
          user.value = null;
          if (!(e instanceof ApiError) || e.status !== 401) throw e;
          loaded.value = true;
        } finally {
          pending = undefined;
        }
      })();
    await pending;
  }
  async function login(username: string, password: string) {
    clearCsrf();
    await request("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ username, password }),
    });
    clearCsrf();
    loaded.value = false;
    await ensure();
  }
  async function logout() {
    await request("/api/auth/logout", { method: "POST" });
    user.value = null;
    loaded.value = false;
    clearCsrf();
  }
  function expire() {
    user.value = null;
    loaded.value = false;
    clearCsrf();
  }
  return { user, metadata, loaded, ensure, login, logout, expire };
});
