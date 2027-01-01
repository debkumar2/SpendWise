import type { AuthResponse, UserDto } from '@spendwise/shared';
import { create } from 'zustand';
import { buildApiBaseUrl, DEFAULT_API_ORIGIN } from '../config/api';
import { localStorageBridge } from '../native/storage';
import {
  clearAuthToken,
  loadSessionTokens,
  saveSessionTokens,
} from '../storage/tokenStorage';

interface AuthState {
  token: string | null;
  refreshToken: string | null;
  user: UserDto | null;
  isHydrated: boolean;
  apiOrigin: string;
  setApiOrigin: (origin: string) => void;
  getApiBaseUrl: () => string;
  hydrateToken: () => Promise<string | null>;
  setSession: (auth: AuthResponse) => Promise<void>;
  setUser: (user: UserDto) => void;
  clearSession: (options?: { wipeLocalData?: boolean }) => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  token: null,
  refreshToken: null,
  user: null,
  isHydrated: false,
  apiOrigin: DEFAULT_API_ORIGIN,

  setApiOrigin: (origin) => {
    set({ apiOrigin: origin.trim() || DEFAULT_API_ORIGIN });
  },

  getApiBaseUrl: () => buildApiBaseUrl(get().apiOrigin),

  hydrateToken: async () => {
    try {
      const stored = await loadSessionTokens();
      set({
        token: stored?.token ?? null,
        refreshToken: stored?.refreshToken ?? null,
        isHydrated: true,
      });
      return stored?.token ?? null;
    } catch {
      set({ token: null, refreshToken: null, isHydrated: true });
      return null;
    }
  },

  setSession: async (auth) => {
    const refresh = auth.refreshToken ?? get().refreshToken ?? null;
    await saveSessionTokens(auth.token, refresh);
    set({
      token: auth.token,
      refreshToken: refresh,
      user: auth.user,
      isHydrated: true,
    });
  },

  setUser: (user) => {
    set({ user });
  },

  clearSession: async (options) => {
    try {
      await clearAuthToken();
      if (options?.wipeLocalData) {
        await localStorageBridge.clearAllLocalData();
      }
    } finally {
      set({ token: null, refreshToken: null, user: null, isHydrated: true });
    }
  },
}));
