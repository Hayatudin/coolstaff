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

export function getDirectFallbackUrl(requestUrl: string): string | null {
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
    if (parsed.origin === origin && (parsed.pathname === '/api' || parsed.pathname.startsWith('/api/'))) {
      return `${directBase}${parsed.pathname}${parsed.search}`;
    }
  } catch {
    return null;
  }

  return null;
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
  const fallbackUrl = getDirectFallbackUrl(urlStr);
  const { primaryTimeoutMs = fallbackUrl ? 8000 : 30000, fallbackTimeoutMs = 15000 } = options;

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

  try {
    primaryResponse = await runFetch(urlStr, primaryTimeoutMs);
    if (!fallbackUrl) {
      return primaryResponse;
    }

    const badStatus = primaryResponse.status === 404 || primaryResponse.status >= 500;
    const isHtml = await isUnexpectedHtmlResponse(primaryResponse);
    if (!badStatus && !isHtml) {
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
    if (primaryResponse) return primaryResponse;
    throw fallbackErr || primaryError;
  }
}

export function getDownloadUrl(path: string | null | undefined) {
  if (!path) return '';
  if (path.startsWith('http') || path.startsWith('data:')) return path;

  const baseUrl = getApiBaseUrl();
  const cleanPath = path.startsWith('/') ? path.substring(1) : path;
  return `${baseUrl}/api/files/${cleanPath}`;
}

export function getFileUrl(path: string | null | undefined) {
  if (!path) return '';
  if (path.startsWith('http') || path.startsWith('data:')) return path;
  
  const baseUrl = getApiBaseUrl();
  
  // Ensure the path uses our new secure proxy route
  const cleanPath = path.startsWith('/') ? path.substring(1) : path;
  return `${baseUrl}/api/assets/${cleanPath}`;
}

export function generateId(): string {
  return `CND-${String(Math.floor(Math.random() * 900) + 100)}`;
}

export function delay(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function compressImage(dataUrl: string, maxWidth = 1200, quality = 0.7): Promise<string> {
  return new Promise((resolve, _reject) => {
    if (!dataUrl) return resolve(dataUrl);
    // If it's already a hosted URL or a server-relative path, don't try to compress it
    if (dataUrl.startsWith('http') || dataUrl.startsWith('uploads/') || dataUrl.startsWith('/uploads/')) return resolve(dataUrl);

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
        resolve(canvas.toDataURL('image/jpeg', quality));
      } catch (err) {
        console.error('Compression error:', err);
        resolve(dataUrl); // Fallback to original
      }
    };
    img.onerror = () => resolve(dataUrl); // Fallback to original on error
    img.src = dataUrl;
  });
}

export async function convertImageToBase64(url?: string): Promise<string | null> {
  if (!url) return null;
  if (url.startsWith('data:')) return url;
  try {
    const absoluteUrl = getFileUrl(url);
    const res = await fetch(absoluteUrl);
    if (!res.ok) throw new Error('Fetch failed');
    const blob = await res.blob();
    return new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.readAsDataURL(blob);
    });
  } catch (e) {
    console.warn('Failed to convert image to B64:', url, e);
    return getFileUrl(url); // Fallback to raw URL
  }
}

