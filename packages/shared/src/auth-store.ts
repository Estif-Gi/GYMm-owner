import { createStore } from "zustand/vanilla";
import { ApiClientError, type ApiClient } from "./api-client";
import type { LoginResponse, PlatformRole, UserProfile } from "./types";

export type SessionStatus = "idle" | "restoring" | "authenticated" | "unauthenticated";

export interface AuthState {
  status: SessionStatus;
  user: UserProfile | null;
  platformRole: PlatformRole | null;
  error: string | null;
  restoreSession: () => Promise<void>;
  login: (login: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  clearSession: (error?: string | null) => void;
}

export interface AuthStoreOptions {
  apiClient: ApiClient;
  /**
   * Optional server-side role verification callback.
   * Needed when `/me` or `/auth/login` omits `platformRole` in `userView`.
   */
  resolvePlatformRole?: (apiClient: ApiClient, user: UserProfile) => Promise<PlatformRole | null>;
}

export function createAuthStore(options: AuthStoreOptions) {
  const { apiClient, resolvePlatformRole } = options;
  let restorePromise: Promise<void> | null = null;

  const resolveRole = async (user: UserProfile): Promise<PlatformRole | null> => {
    if (user.platformRole) {
      return user.platformRole;
    }
    if (resolvePlatformRole) {
      return resolvePlatformRole(apiClient, user);
    }
    return null;
  };

  return createStore<AuthState>((set, get) => ({
    status: "idle",
    user: null,
    platformRole: null,
    error: null,

    clearSession: (error = null) => {
      apiClient.setAccessToken(null);
      set({
        status: "unauthenticated",
        user: null,
        platformRole: null,
        error,
      });
    },

    restoreSession: async () => {
      if (get().status === "authenticated") {
        return;
      }
      if (restorePromise) {
        return restorePromise;
      }

      set({ status: "restoring", error: null });

      restorePromise = (async () => {
        try {
          if (!apiClient.getAccessToken()) {
            await apiClient.refreshAccessToken();
          }
          const user = await apiClient.get<UserProfile>("/me");
          const platformRole = await resolveRole(user);
          set({
            status: "authenticated",
            user,
            platformRole,
            error: null,
          });
        } catch {
          apiClient.setAccessToken(null);
          set({
            status: "unauthenticated",
            user: null,
            platformRole: null,
            error: null,
          });
        } finally {
          restorePromise = null;
        }
      })();

      return restorePromise;
    },

    login: async (loginInput: string, password: string) => {
      set({ error: null });
      const res = await apiClient.post<LoginResponse>(
        "/auth/login",
        { login: loginInput.trim(), password },
        { skipAuth: true },
      );
      apiClient.setAccessToken(res.accessToken);
      try {
        const platformRole = await resolveRole(res.user);
        set({
          status: "authenticated",
          user: res.user,
          platformRole,
          error: null,
        });
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 401) {
          apiClient.setAccessToken(null);
          set({ status: "unauthenticated", user: null, platformRole: null });
        }
        throw err;
      }
    },

    logout: async () => {
      try {
        await apiClient.post("/auth/logout", undefined, { skipAuth: true });
      } catch {
        // Always clear local session even if network logout fails
      } finally {
        apiClient.setAccessToken(null);
        set({
          status: "unauthenticated",
          user: null,
          platformRole: null,
          error: null,
        });
      }
    },
  }));
}
