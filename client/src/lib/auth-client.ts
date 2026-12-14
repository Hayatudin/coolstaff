import { createAuthClient } from 'better-auth/react';
import { useState, useEffect } from 'react';
import { getApiBaseUrl, fetchWithApiFallback, isUnexpectedHtmlResponse } from './utils';

const authFetchWithFallback = async (
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> => {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const isCredentialAuthRoute =
    urlStr.includes('/sign-in/') || urlStr.includes('/sign-up/');
  const headers = new Headers(init?.headers || undefined);
  if (typeof window !== 'undefined' && !isCredentialAuthRoute && !headers.has('Authorization')) {
    try {
      const cachedToken = localStorage.getItem('coolstaff_token');
      if (cachedToken) {
        headers.set('Authorization', `Bearer ${cachedToken}`);
      }
    } catch {}
  }

  const maxAttempts = 2;
  let lastError: any = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await fetchWithApiFallback(
        input,
        {
          ...init,
          headers,
          credentials: 'include',
        },
        {
          // Generous timeouts so authentication works reliably on low/slow networks
          primaryTimeoutMs: 20000,
          fallbackTimeoutMs: 35000,
        }
      );

      // Convert HTML error pages (e.g. proxy/gateway challenges) into structured JSON 502 errors
      // so Better Auth never treats raw HTML as a valid response body.
      if (await isUnexpectedHtmlResponse(response)) {
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 600));
          continue;
        }
        return new Response(
          JSON.stringify({ message: 'Connection interrupted. Please try again.' }),
          {
            status: 502,
            statusText: 'Bad Gateway',
            headers: { 'Content-Type': 'application/json' },
          }
        );
      }

      if (response.status >= 502 && response.status <= 504 && attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }

      return response;
    } catch (err: any) {
      lastError = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 600));
        continue;
      }
    }
  }

  const isTimeout =
    lastError?.name === 'AbortError' ||
    String(lastError?.message || '').toLowerCase().includes('timed out');
  return new Response(
    JSON.stringify({
      message: isTimeout
        ? 'Connection timed out. Please try again.'
        : 'Unable to reach authentication server. Please check your internet connection and try again.',
    }),
    {
      status: isTimeout ? 408 : 503,
      statusText: isTimeout ? 'Request Timeout' : 'Service Unavailable',
      headers: { 'Content-Type': 'application/json' },
    }
  );
};

export const authClient = createAuthClient({
  baseURL: getApiBaseUrl(),
  fetchOptions: {
    timeout: 65000,
    credentials: 'include',
    customFetchImpl: authFetchWithFallback,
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
    const token = sessionData.session?.token || sessionData.token;
    if (token) {
      localStorage.setItem('coolstaff_token', token);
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
        ? new Error('Connection interrupted while checking session.')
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
