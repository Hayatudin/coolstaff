import { createAuthClient } from 'better-auth/react';
import { useState, useEffect } from 'react';
import { getApiBaseUrl } from './utils';

export const authClient = createAuthClient({
  baseURL: getApiBaseUrl(),
  fetchOptions: {
    timeout: 12000,
  },
  user: {
    additionalFields: {
      role: {
        type: 'string',
        defaultValue: 'user',
      },
      agency: {
        type: 'string',
      },
      majorAgency: {
        type: 'string',
      },
    },
  },
});

export const SESSION_CACHE_KEY = 'coolstaff_user_session';
export const SESSION_CACHE_TTL = 3600 * 1000; // 1 hour in milliseconds

export function isValidSessionPayload(sessionData: any): boolean {
  return Boolean(
    sessionData &&
      typeof sessionData === 'object' &&
      !Array.isArray(sessionData) &&
      sessionData.user &&
      typeof sessionData.user === 'object'
  );
}

export function saveSessionToCache(sessionData: any) {
  if (typeof window === 'undefined' || !isValidSessionPayload(sessionData)) return;
  try {
    const payload = {
      data: sessionData,
      _savedAt: Date.now(),
    };
    localStorage.setItem(SESSION_CACHE_KEY, JSON.stringify(payload));
    if (sessionData.session?.token) {
      localStorage.setItem('coolstaff_token', sessionData.session.token);
    }
  } catch (e) {
    console.warn('Failed to save session to cache', e);
  }
}

export function getCachedSession(): any | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SESSION_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.data || typeof parsed.data !== 'object' || !parsed._savedAt) return null;

    if (!isValidSessionPayload(parsed.data)) {
      localStorage.removeItem(SESSION_CACHE_KEY);
      return null;
    }

    // Check if 1 hour has elapsed
    if (Date.now() - parsed._savedAt > SESSION_CACHE_TTL) {
      localStorage.removeItem(SESSION_CACHE_KEY);
      localStorage.removeItem('coolstaff_token');
      return null;
    }
    return parsed.data;
  } catch (e) {
    try {
      localStorage.removeItem(SESSION_CACHE_KEY);
    } catch {}
    return null;
  }
}

export function clearCachedSession() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SESSION_CACHE_KEY);
    localStorage.removeItem('coolstaff_token');
  } catch (e) {}
}

const nativeUseSession = authClient.useSession;

/**
 * Enhanced useSession hook:
 * - Persists session in localStorage for up to 1 hour.
 * - Prevents users from being kicked back to login when navigating between homepage and dashboard.
 * - Automatically logs out after 1 hour of expiration.
 */
export function useSession() {
  const nativeSession = nativeUseSession();
  const [mounted, setMounted] = useState(false);
  const [cachedSession, setCachedSession] = useState<any>(null);

  useEffect(() => {
    setMounted(true);
    setCachedSession(getCachedSession());
  }, []);

  useEffect(() => {
    if (!mounted) return;
    if (isValidSessionPayload(nativeSession.data)) {
      saveSessionToCache(nativeSession.data);
      setCachedSession(nativeSession.data);
    } else if (!nativeSession.isPending) {
      const valid = getCachedSession();
      if (!valid) {
        setCachedSession(null);
      }
    }
  }, [mounted, nativeSession.data, nativeSession.isPending]);

  // Keep SSR and initial hydration pass identical to avoid React hydration crashes
  if (!mounted) {
    return {
      data: null,
      isPending: true,
      error: null,
      refetch: nativeSession.refetch,
    };
  }

  if (isValidSessionPayload(nativeSession.data)) {
    return nativeSession;
  }

  if (isValidSessionPayload(cachedSession)) {
    return {
      data: cachedSession,
      isPending: false,
      error: null,
      refetch: nativeSession.refetch,
    };
  }

  const rawSessionData: unknown = nativeSession.data;
  const invalidHtmlResponse =
    typeof rawSessionData === 'string' && rawSessionData.trim().startsWith('<');

  return {
    ...nativeSession,
    data: null,
    error:
      nativeSession.error ||
      (invalidHtmlResponse
        ? new Error('Server returned an unexpected HTML response instead of JSON.')
        : null),
    isPending: nativeSession.isPending ?? true,
  };
}

// Override authClient.useSession so components accessing authClient directly also benefit
(authClient as any).useSession = useSession;

export const {
  signIn,
  signUp,
  getSession,
  changePassword,
  updateUser,
} = authClient;

export const signOut = async (options?: any) => {
  clearCachedSession();
  return authClient.signOut(options);
};
