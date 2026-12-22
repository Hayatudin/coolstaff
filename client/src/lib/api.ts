/**
 * Central API helper for the frontend to communicate with the standalone backend.
 */
import { authClient } from './auth-client';
import { getApiBaseUrl, getDirectApiBaseUrl, fetchWithApiFallback, isUnexpectedHtmlResponse } from './utils';

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(message: string, status: number, data: any) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

// In-memory token cache (valid for 4 minutes)
let cachedToken: string | null = null;
let tokenExpiresAt = 0;
let isRefreshing = false;

/**
 * Reads session token from document cookies using multi-pattern matching.
 */
function getCookieToken(): string | null {
  if (typeof window === 'undefined') return null;

  const cookies = document.cookie.split(';');
  for (const cookie of cookies) {
    const parts = cookie.trim().split('=');
    if (parts.length < 2) continue;
    const name = parts[0].trim();
    const value = parts.slice(1).join('=');
    if (
      name === 'better-auth.session_token' ||
      name === '__Secure-better-auth.session_token' ||
      name.endsWith('session_token')
    ) {
      return decodeURIComponent(value.trim());
    }
  }
  return null;
}

/**
 * Live fallback to fetch fresh token via getSession if cookie is HttpOnly
 * or cross-domain requests on desktop browsers block document.cookie.
 */
async function fetchFreshToken(): Promise<string | null> {
  try {
    const session = await authClient.getSession({
      fetchOptions: { cache: 'no-store' },
    });
    const token = (session?.data as any)?.session?.token || (session?.data as any)?.token || null;
    if (token) {
      cachedToken = token;
      tokenExpiresAt = Date.now() + 4 * 60 * 1000; // 4 minutes
    }
    return token;
  } catch (e) {
    return null;
  }
}

// Background proactive refresh every 3 minutes
if (typeof window !== 'undefined') {
  setInterval(async () => {
    if (!isRefreshing && cachedToken) {
      isRefreshing = true;
      try {
        await fetchFreshToken();
      } finally {
        isRefreshing = false;
      }
    }
  }, 3 * 60 * 1000);
}

/**
 * Resolves session token:
 * 1) In-memory cached token (4-minute TTL)
 * 2) Multi-pattern cookie check
 * 3) Direct localStorage session cache check (synchronous)
 * 4) Live fallback to Better-Auth getSession
 */
export async function resolveSessionToken(forceFresh = false): Promise<string | null> {
  if (typeof window === 'undefined') return null;

  if (!forceFresh) {
    if (cachedToken && Date.now() < tokenExpiresAt) {
      return cachedToken;
    }

    const cookieToken = getCookieToken();
    if (cookieToken) {
      cachedToken = cookieToken;
      tokenExpiresAt = Date.now() + 4 * 60 * 1000;
      return cookieToken;
    }

    // Check localStorage directly for immediate token availability
    try {
      const directToken = localStorage.getItem('coolstaff_token');
      if (directToken) {
        cachedToken = directToken;
        tokenExpiresAt = Date.now() + 4 * 60 * 1000;
        return directToken;
      }

      const raw = localStorage.getItem('coolstaff_user_session');
      if (raw) {
        const parsed = JSON.parse(raw);
        const token = parsed?.data?.session?.token || parsed?.data?.token;
        if (token) {
          cachedToken = token;
          tokenExpiresAt = Date.now() + 4 * 60 * 1000;
          return token;
        }
      }
    } catch (_) {}
  }

  return await fetchFreshToken();
}

/**
 * Safely wraps a Response so that text() and json() can be called multiple times
 * without triggering 'TypeError: body stream already read'.
 */
function attachSafeBodyMethods(response: Response): Response {
  let cachedTextPromise: Promise<string> | null = null;
  const originalText = response.text.bind(response);

  const getText = (): Promise<string> => {
    if (!cachedTextPromise) {
      cachedTextPromise = originalText().catch(() => '');
    }
    return cachedTextPromise;
  };

  response.text = getText;
  response.json = async () => {
    const text = await getText();
    if (!text || !text.trim()) return {};
    const trimmed = text.trim();
    if (trimmed.startsWith('<') || trimmed.toLowerCase().startsWith('<!doctype')) {
      throw new Error('Server returned an unexpected HTML response instead of JSON. Please try again.');
    }
    try {
      return JSON.parse(text);
    } catch (err: any) {
      throw new Error(`Invalid response format: ${err.message || 'JSON parse error'}`);
    }
  };

  return response;
}

// View-only route enforcement guard
let activeRouteViewOnly = false;

export function setCurrentRouteViewOnly(viewOnly: boolean) {
  activeRouteViewOnly = viewOnly;
}

export function isCurrentRouteViewOnly(): boolean {
  return activeRouteViewOnly;
}

const VIEW_ONLY_ALLOWED_MUTATION_PREFIXES = [
  '/api/auth/',
  '/api/cv/generate',
  '/api/cv/download',
];

const estimateBodyBytes = (body: RequestInit['body']): number => {
  if (!body) return 0;
  if (typeof body === 'string') return body.length;
  if (typeof Blob !== 'undefined' && body instanceof Blob) return body.size;
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) return body.byteLength;
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    let total = 0;
    try {
      body.forEach((value) => {
        if (typeof value === 'string') total += value.length;
        else if (value && typeof (value as Blob).size === 'number') total += (value as Blob).size;
      });
    } catch {}
    return total;
  }
  return 0;
};

const createClientRequestKey = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
};

export async function api(path: string, options: RequestInit = {}) {
  // Ensure path starts with a slash
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const method = (options.method || 'GET').toUpperCase();
  const isMutation = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';

  if (
    activeRouteViewOnly &&
    isMutation &&
    !VIEW_ONLY_ALLOWED_MUTATION_PREFIXES.some((prefix) => cleanPath.startsWith(prefix))
  ) {
    throw new ApiError(
      'View-only access: your role can view this page, but editing is disabled.',
      403,
      { readOnly: true }
    );
  }
  const bodyLength = estimateBodyBytes(options.body);
  const isRegistrationWrite =
    isMutation &&
    (cleanPath.startsWith('/api/candidates') || cleanPath.startsWith('/api/quick-registrations'));
  const isExtractOrOcr =
    cleanPath.startsWith('/api/extract/') ||
    cleanPath.startsWith('/api/ocr/') ||
    cleanPath.startsWith('/api/search') ||
    cleanPath.startsWith('/api/cv/download');
  const isGuardedCreate =
    method === 'POST' &&
    (cleanPath === '/api/quick-registrations' ||
      cleanPath === '/api/candidates' ||
      cleanPath === '/api/passports');
  const isIdempotentMutation = method === 'PATCH' || method === 'PUT';
  const isHeavyPayload = bodyLength > 1500 * 1024;
  // Prefer same-origin (/api/* Next.js proxy) for normal and moderate uploads (<= 1.5MB) so requests
  // reuse the browser's warm TLS/HTTP2 socket without cross-origin CORS preflights; fetchWithApiFallback
  // automatically fails over bidirectionally to getDirectApiBaseUrl() (and back) on any 413/5xx/network drop.
  const useDirectBackend = isMutation && isHeavyPayload;

  const primaryBase = useDirectBackend ? getDirectApiBaseUrl() : getApiBaseUrl();
  const url = `${primaryBase}${cleanPath}`;
  
  const isFormData = options.body instanceof FormData;
  const token = await resolveSessionToken();

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(isGuardedCreate ? { 'X-Idempotency-Key': createClientRequestKey() } : {}),
    ...(options.headers as Record<string, string>),
  };
  
  const requestOptions: RequestInit = {
    ...options,
    headers,
    credentials: 'include',
  };

  const needsExtendedTimeout =
    bodyLength > 100 * 1024 || isFormData || isRegistrationWrite || isExtractOrOcr;
  const timeoutConfig = isMutation
    ? {
        primaryTimeoutMs: needsExtendedTimeout ? 75000 : 25000,
        fallbackTimeoutMs: needsExtendedTimeout ? 95000 : 45000,
      }
    : { primaryTimeoutMs: 25000, fallbackTimeoutMs: 45000 };

  // Retry reads, idempotent mutations (PUT/PATCH), read-only POSTs (Musaned extract/OCR),
  // and X-Idempotency-Key protected registration creates cleanly on transient network drops.
  const maxRetries =
    isExtractOrOcr || isIdempotentMutation || !isMutation
      ? 3
      : isGuardedCreate
      ? 2
      : 1;
  let delay = 500; // ms
  let retried401 = false;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetchWithApiFallback(url, requestOptions, timeoutConfig);
      attachSafeBodyMethods(response);

      // Handle 401 Unauthorized with single auto-retry after forced live session refresh
      if (response.status === 401 && !retried401) {
        retried401 = true;
        console.warn('[API] Received 401 Unauthorized. Refreshing live session...');
        const freshToken = await resolveSessionToken(true);
        if (freshToken) {
          (requestOptions.headers as Record<string, string>)['Authorization'] = `Bearer ${freshToken}`;
          const retryResponse = await fetchWithApiFallback(url, requestOptions, timeoutConfig);
          attachSafeBodyMethods(retryResponse);
          const retryIsHtml = await isUnexpectedHtmlResponse(retryResponse);
          if (retryResponse.ok && !retryIsHtml) {
            return retryResponse;
          }
          if (retryIsHtml) {
            throw new ApiError(
              'Unable to reach API cleanly (received HTML gateway response). Please try again.',
              502,
              { isHtml: true }
            );
          }
        }
      }

      if (await isUnexpectedHtmlResponse(response)) {
        throw new ApiError(
          'Unable to reach API cleanly (received HTML gateway response). Please try again.',
          response.status >= 400 ? response.status : 502,
          { isHtml: true }
        );
      }

      if (!response.ok) {
        let errorData: any = {};
        try {
          const text = await response.text();
          if (text && !text.trim().startsWith('<')) {
            errorData = JSON.parse(text);
          }
        } catch (_) {}

        let message = errorData.error || errorData.message || `API error: ${response.statusText || response.status}`;
        if (
          typeof errorData.details === 'string' &&
          errorData.details.trim() &&
          !/failed query:|insert into|update `|select `|values \(/i.test(errorData.details)
        ) {
          message += ` | Details: ${errorData.details}`;
        }
        throw new ApiError(
          message,
          response.status,
          errorData
        );
      }

      return response;
    } catch (err: any) {
      const isRetryableHtmlGateway = err instanceof ApiError && Boolean(err.data?.isHtml);
      const isTransientGatewayStatus =
        err instanceof ApiError && [408, 429, 502, 503, 504].includes(err.status);
      if (err instanceof ApiError && !isRetryableHtmlGateway && !isTransientGatewayStatus) {
        throw err;
      }

      const canRetryTransientNetwork =
        !isMutation || isIdempotentMutation || isExtractOrOcr || isGuardedCreate;
      const errMsgLower = String(err?.message || '').toLowerCase();
      const isRawNetworkError =
        err instanceof TypeError ||
        err?.name === 'AbortError' ||
        err?.name === 'TypeError' ||
        errMsgLower.includes('fetch') ||
        errMsgLower.includes('networkerror') ||
        errMsgLower.includes('network') ||
        errMsgLower.includes('load failed') ||
        errMsgLower.includes('timed out');
      const isNetworkError = canRetryTransientNetwork && isRawNetworkError;
      const isServerTemporarilyDown =
        isRetryableHtmlGateway ||
        (isTransientGatewayStatus && canRetryTransientNetwork) ||
        errMsgLower.includes('502') ||
        errMsgLower.includes('503') ||
        errMsgLower.includes('504');

      if ((isNetworkError || isServerTemporarilyDown) && attempt < maxRetries) {
        console.warn(`[API] Attempt ${attempt} failed (${err?.message || 'network delay'}). Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        delay *= 2; // exponential backoff
        continue;
      }
      if (isRawNetworkError) {
        const isTimeout =
          err?.name === 'AbortError' || errMsgLower.includes('timed out');
        throw new ApiError(
          isTimeout
            ? 'The connection is taking too long due to a weak network. Please check your connection and try again.'
            : 'Network connection was interrupted on a weak connection. Please try again.',
          isTimeout ? 408 : 503,
          { isNetworkError: true }
        );
      }
      throw err;
    }
  }
  
  throw new Error('Failed after max retries');
}
