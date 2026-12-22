import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDate(dateString: string): string {
  if (!dateString) return '';
  const date = new Date(dateString);
  return date.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

export function getDirectApiBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_URL || process.env.NEXT_PUBLIC_BETTER_AUTH_URL;
  if (envUrl && !envUrl.includes('localhost') && !envUrl.includes('127.0.0.1')) {
    return envUrl.replace(/\/$/, '');
  }

  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
      const bareHost = hostname.replace(/^www\./, '');
      return bareHost.startsWith('api.') ? window.location.origin : `https://api.${bareHost}`;
    }
  }

  if (process.env.NODE_ENV === 'production') {
    return 'https://api.coolstaffagency.com';
  }

  return (envUrl || 'http://localhost:4000').replace(/\/$/, '');
}

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
      // In production browser, try same-origin first so /api requests use the Next.js rewrite proxy
      // without CORS preflight; fetchWithApiFallback drops to getDirectApiBaseUrl() if proxy fails.
      return window.location.origin;
    }
  }

  return getDirectApiBaseUrl();
}

export function getAlternateApiUrl(requestUrl: string): string | null {
  if (typeof window === 'undefined') return null;

  const hostname = window.location.hostname;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return null;
  }

  const directBase = getDirectApiBaseUrl();
  const origin = window.location.origin;
  if (!directBase || directBase === origin) {
    return null;
  }

  try {
    const parsed = new URL(requestUrl, origin);
    const directOrigin = new URL(directBase).origin;
    const isApiPath = parsed.pathname === '/api' || parsed.pathname.startsWith('/api/');
    if (!isApiPath) return null;

    if (parsed.origin === origin) {
      return `${directBase}${parsed.pathname}${parsed.search}`;
    }
    if (parsed.origin === directOrigin) {
      return `${origin}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    return null;
  }

  return null;
}

export function getDirectFallbackUrl(requestUrl: string): string | null {
  return getAlternateApiUrl(requestUrl);
}

export async function isUnexpectedHtmlResponse(response: Response): Promise<boolean> {
  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  if (contentType.includes('text/html') || contentType.includes('application/xhtml+xml')) {
    return true;
  }

  // Skip buffering known JSON or binary downloads/streams
  if (
    contentType.includes('application/json') ||
    contentType.includes('application/pdf') ||
    contentType.includes('application/octet-stream') ||
    contentType.includes('video/') ||
    contentType.includes('image/') ||
    contentType.includes('application/zip')
  ) {
    return false;
  }

  try {
    const sample = (await response.clone().text()).slice(0, 200).trim().toLowerCase();
    return sample.startsWith('<') || sample.startsWith('<!doctype');
  } catch {
    return false;
  }
}

export interface ApiFallbackFetchOptions {
  primaryTimeoutMs?: number;
  fallbackTimeoutMs?: number;
}

/**
 * Fetches via the primary URL and automatically retries once against the direct API domain
 * when a same-origin /api proxy request fails, times out, returns 404/5xx, or returns HTML.
 */
export async function fetchWithApiFallback(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: ApiFallbackFetchOptions = {}
): Promise<Response> {
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const fallbackUrl = getAlternateApiUrl(urlStr);
  const { primaryTimeoutMs = fallbackUrl ? 20000 : 45000, fallbackTimeoutMs = 45000 } = options;

  const externalSignal = init.signal;
  if (externalSignal?.aborted) {
    throw externalSignal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  const runFetch = async (targetUrl: string, timeoutMs: number): Promise<Response> => {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let onExternalAbort: (() => void) | null = null;

    if (controller) {
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          controller.abort(new Error('Request timed out'));
        }, timeoutMs);
      }
      if (externalSignal) {
        onExternalAbort = () => controller.abort(externalSignal.reason);
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    try {
      return await fetch(targetUrl, {
        ...init,
        credentials: init.credentials || 'include',
        ...(controller ? { signal: controller.signal } : {}),
      });
    } finally {
      if (timer) clearTimeout(timer);
      if (externalSignal && onExternalAbort) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  };

  let primaryError: unknown = null;
  let primaryResponse: Response | null = null;
  let primaryBadOrHtml = false;

  try {
    primaryResponse = await runFetch(urlStr, primaryTimeoutMs);
    if (!fallbackUrl) {
      return primaryResponse;
    }

    const badStatus =
      primaryResponse.status === 404 ||
      primaryResponse.status === 408 ||
      primaryResponse.status === 413 ||
      primaryResponse.status === 429 ||
      primaryResponse.status >= 500;
    const isHtml = await isUnexpectedHtmlResponse(primaryResponse);
    primaryBadOrHtml = badStatus || isHtml;
    if (!primaryBadOrHtml) {
      return primaryResponse;
    }
  } catch (err) {
    primaryError = err;
    if (!fallbackUrl || externalSignal?.aborted) {
      throw err;
    }
  }

  try {
    return await runFetch(fallbackUrl!, fallbackTimeoutMs);
  } catch (fallbackErr) {
    if (primaryResponse && !primaryBadOrHtml) return primaryResponse;
    throw fallbackErr || primaryError;
  }
}

const INTERNAL_ASSET_HOSTS = new Set([
  'localhost',
  '127.0.0.1',
  'coolstaffagency.com',
  'www.coolstaffagency.com',
  'api.coolstaffagency.com',
]);

function resolveBackendAssetUrl(
  path: string | null | undefined,
  routePrefix: 'api/assets' | 'api/files'
): string {
  if (!path) return '';
  const trimmed = String(path).trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return trimmed;

  const baseUrl = getDirectApiBaseUrl();
  let directHost = '';
  try {
    directHost = new URL(baseUrl).hostname.toLowerCase();
  } catch {}

  // Normalize stored or proxied asset URLs onto the direct backend host
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      const isInternalHost = INTERNAL_ASSET_HOSTS.has(host) || (directHost !== '' && host === directHost);
      const hasAssetPrefix =
        parsed.pathname.startsWith('/api/assets/') ||
        parsed.pathname.startsWith('/api/files/') ||
        parsed.pathname.startsWith('/uploads/');

      if (!isInternalHost && !hasAssetPrefix) {
        return trimmed;
      }

      let subPath = parsed.pathname;
      if (subPath.startsWith('/api/assets/')) {
        subPath = subPath.slice('/api/assets/'.length);
      } else if (subPath.startsWith('/api/files/')) {
        subPath = subPath.slice('/api/files/'.length);
      } else {
        subPath = subPath.replace(/^\/+/, '');
      }
      return `${baseUrl}/${routePrefix}/${subPath}${parsed.search}`;
    } catch {
      return trimmed;
    }
  }

  let cleanPath = trimmed.replace(/^\/+/, '');
  if (cleanPath.startsWith('api/assets/')) {
    cleanPath = cleanPath.slice('api/assets/'.length);
  } else if (cleanPath.startsWith('api/files/')) {
    cleanPath = cleanPath.slice('api/files/'.length);
  }

  return `${baseUrl}/${routePrefix}/${cleanPath}`;
}

export function getDownloadUrl(path: string | null | undefined) {
  return resolveBackendAssetUrl(path, 'api/files');
}

export function getFileUrl(path: string | null | undefined) {
  return resolveBackendAssetUrl(path, 'api/assets');
}

export function generateId(): string {
  return `CND-${String(Math.floor(Math.random() * 900) + 100)}`;
}

export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function compressImage(
  dataUrl: string,
  maxWidth = 1200,
  quality = 0.7,
  maxDataUrlLength?: number
): Promise<string> {
  return new Promise((resolve, _reject) => {
    if (!dataUrl) return resolve(dataUrl);
    // Only compress image data URLs; leave hosted URLs, paths, and PDFs untouched
    if (!dataUrl.startsWith('data:image/')) return resolve(dataUrl);

    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(dataUrl);

        ctx.drawImage(img, 0, 0, width, height);
        let compressed = canvas.toDataURL('image/jpeg', quality);

        // If a target payload budget is specified (e.g. low-network multi-photo forms), step down quality cleanly
        if (maxDataUrlLength && compressed.length > maxDataUrlLength && quality > 0.45) {
          const fallbackQuality = Math.max(0.45, Number((quality - 0.16).toFixed(2)));
          const tighter = canvas.toDataURL('image/jpeg', fallbackQuality);
          if (tighter.length < compressed.length) {
            compressed = tighter;
          }
        }

        resolve(compressed);
      } catch (err) {
        console.error('Compression error:', err);
        resolve(dataUrl); // Fallback to original
      }
    };
    img.onerror = () => resolve(dataUrl); // Fallback to original on error
    img.src = dataUrl;
  });
}

export async function convertImageToBase64(
  url?: string,
  cache?: Map<string, Promise<string | null>>
): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  const absoluteUrl = getFileUrl(url);
  if (!absoluteUrl) return null;

  if (cache) {
    const cachedPromise = cache.get(absoluteUrl);
    if (cachedPromise) {
      return cachedPromise;
    }
  }

  const fetchAsDataUrl = async (target: string): Promise<string> => {
    const res = await fetch(target, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error(`Fetch failed (${res.status})`);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('text/html')) {
      throw new Error('Unexpected HTML response for image asset');
    }
    const blob = await res.blob();
    if (!blob || blob.size === 0) throw new Error('Empty image blob');
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error('FileReader failed'));
      reader.readAsDataURL(blob);
    });
  };

  const workPromise = (async (): Promise<string | null> => {
    try {
      return await fetchAsDataUrl(absoluteUrl);
    } catch (e) {
      try {
        const parsed = new URL(absoluteUrl);
        if (typeof window !== 'undefined' && parsed.origin !== window.location.origin && parsed.pathname.startsWith('/api/')) {
          return await fetchAsDataUrl(`${window.location.origin}${parsed.pathname}${parsed.search}`);
        }
      } catch {}
      console.warn('Failed to convert image to B64:', url, e);
      return absoluteUrl; // Fallback to resolved asset URL
    }
  })();

  if (cache) {
    cache.set(absoluteUrl, workPromise);
  }

  return workPromise;
}

