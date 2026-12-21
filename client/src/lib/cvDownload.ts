import { convertImageToBase64, getDirectApiBaseUrl, getFileUrl } from '@/lib/utils';

export const FAST_ZIP_FILE_OPTIONS = { compression: 'STORE' as const };
export const FAST_ZIP_GENERATE_OPTIONS = { type: 'blob' as const, compression: 'STORE' as const };

/**
 * Inlines non-data-URL images inside an offscreen CV render node using a shared cache
 * so html-to-image does not re-fetch static template headers/backgrounds per candidate.
 */
export async function inlineOffscreenElementImages(
  element: HTMLElement,
  cache: Map<string, Promise<string | null>>
): Promise<void> {
  const imgs = Array.from(element.querySelectorAll('img'));
  await Promise.all(
    imgs.map(async (img) => {
      const src = img.getAttribute('src') || img.src;
      if (!src || src.startsWith('data:')) return;
      try {
        const dataUrl = await convertImageToBase64(src, cache);
        if (dataUrl && dataUrl.startsWith('data:') && img.src !== dataUrl) {
          img.src = dataUrl;
          if (typeof img.decode === 'function') {
            await img.decode().catch(() => {});
          }
        }
      } catch {
        // Leave existing src intact if pre-conversion fails
      }
    })
  );
}

/**
 * Preloads candidate photos for a chunk with a shared per-batch URL cache
 * so identical face/body/passport URLs are fetched only once.
 */
export async function preloadCandidateBatchImages(
  chunk: any[],
  cache: Map<string, Promise<string | null>>,
  options?: {
    includePassport?: boolean;
    getCvOverride?: (candidate: any) => any;
  }
): Promise<Record<string, { face: string | null; body: string | null; passport?: string | null }>> {
  const entries = await Promise.all(
    chunk.map(async (candidate: any) => {
      const cvOverride = options?.getCvOverride ? options.getCvOverride(candidate) : candidate.generatedCVs?.[0];
      const faceUrl = cvOverride?.facePhotoUrl || candidate.facePhotoUrl || candidate.passportImageUrl;
      const bodyUrl = cvOverride?.fullBodyPhotoUrl || candidate.fullBodyPhotoUrl || faceUrl;

      if (options?.includePassport) {
        const passportUrl = candidate.passportImageUrl || faceUrl;
        const [face, body, passport] = await Promise.all([
          convertImageToBase64(faceUrl, cache),
          convertImageToBase64(bodyUrl, cache),
          convertImageToBase64(passportUrl, cache),
        ]);
        return [candidate.id, { face, body, passport }] as const;
      }

      const [face, body] = await Promise.all([
        convertImageToBase64(faceUrl, cache),
        convertImageToBase64(bodyUrl, cache),
      ]);
      return [candidate.id, { face, body }] as const;
    })
  );

  return Object.fromEntries(entries);
}

export interface CvFileNameOptions {
  candidate?: any;
  templateLabel?: string | null;
  fallbackPassport?: string;
}

/**
 * Builds a filesystem-safe CV filename formatted as `<passportNo>_<candidateName>_<templateLabel>`.
 */
export function buildCvFileName({
  candidate,
  templateLabel,
  fallbackPassport = '',
}: CvFileNameOptions): string {
  const rawPassport =
    candidate?.passportNumber ||
    candidate?.passportData?.passportNumber ||
    fallbackPassport ||
    '';
  const pNo = String(rawPassport).replace(/[^a-zA-Z0-9]/g, '');

  const given = String(
    candidate?.givenNames || candidate?.passportData?.givenNames || ''
  )
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '');
  const sur = String(
    candidate?.surname || candidate?.passportData?.surname || ''
  )
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_]/g, '');

  const namePart = [given, sur].filter(Boolean).join('_') || 'CV';
  const tmplPart = String(templateLabel || '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9_-]/g, '');

  const parts = [pNo, namePart, tmplPart].filter(Boolean);
  return parts.join('_') || 'CV';
}

/**
 * Converts a data URL (such as a rendered JPEG from html-to-image) directly into a Blob.
 */
export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('Invalid data URL');
  }
  const header = dataUrl.slice(0, commaIdx);
  const payload = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';

  if (header.includes(';base64')) {
    const binary = atob(payload);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Blob([bytes], { type: mime });
  }

  return new Blob([decodeURIComponent(payload)], { type: mime });
}

/**
 * Triggers a browser file download from a Blob using a temporary object URL.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) {
      a.parentNode.removeChild(a);
    }
    window.URL.revokeObjectURL(url);
  }, 2000);
}

/**
 * Checks whether a URL points to YouTube rather than a directly downloadable video file.
 */
export function isYouTubeUrl(url?: string | null): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return lower.includes('youtube.com') || lower.includes('youtu.be');
}

/**
 * Collects unique directly-downloadable video URL candidates from a candidate record.
 */
export function resolveCandidateVideoUrls(candidate: any): string[] {
  const raw = [
    candidate?.videoUrl,
    candidate?.Youtube_URL,
    candidate?.quickVideoUrl,
  ];
  const urls: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || isYouTubeUrl(trimmed)) continue;
    if (!urls.includes(trimmed)) {
      urls.push(trimmed);
    }
  }
  return urls;
}

const MIME_TO_VIDEO_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
  'video/x-matroska': 'mkv',
  'video/x-m4v': 'm4v',
  'video/3gpp': '3gp',
  'video/ogg': 'ogv',
};

/**
 * Infers a video file extension from MIME type, Content-Disposition, or URL path.
 */
export function inferVideoExtension(
  url: string,
  mimeType?: string | null,
  contentDisposition?: string | null
): string {
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  if (MIME_TO_VIDEO_EXT[cleanMime]) {
    return MIME_TO_VIDEO_EXT[cleanMime];
  }

  const dispMatch = String(contentDisposition || '').match(/filename\*?=(?:UTF-8''|")?[^";\n]*?\.([a-zA-Z0-9]+)/i);
  if (dispMatch?.[1]) {
    return dispMatch[1].toLowerCase();
  }

  const cleanUrl = url.split('?')[0].split('#')[0];
  const urlMatch = cleanUrl.match(/\.([a-zA-Z0-9]{2,5})$/);
  if (urlMatch?.[1] && /^(mp4|webm|mov|m4v|avi|mkv|3gp|ogv)$/i.test(urlMatch[1])) {
    return urlMatch[1].toLowerCase();
  }

  return 'mp4';
}

export interface VideoAsset {
  blob: Blob;
  ext: string;
}

// Shared concurrency limiter so bulk downloads never flood slow networks with parallel video streams
const MAX_CONCURRENT_VIDEO_FETCHES = 2;
let activeVideoFetches = 0;
const videoFetchQueue: Array<() => void> = [];

async function withVideoFetchSlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeVideoFetches >= MAX_CONCURRENT_VIDEO_FETCHES) {
    await new Promise<void>((resolve) => videoFetchQueue.push(resolve));
  }
  activeVideoFetches++;
  try {
    return await task();
  } finally {
    activeVideoFetches--;
    const next = videoFetchQueue.shift();
    if (next) next();
  }
}

/**
 * Checks whether a resolved URL points to our own backend asset/file streamer,
 * which supports native Content-Disposition `downloadName` streaming directly to disk.
 */
function buildBackendDirectVideoDownloadUrl(targetUrl: string, desiredFileName: string): string | null {
  if (!targetUrl || targetUrl.startsWith('data:') || targetUrl.startsWith('blob:')) {
    return null;
  }
  try {
    const parsed = new URL(targetUrl, typeof window !== 'undefined' ? window.location.origin : getDirectApiBaseUrl());
    const directHost = new URL(getDirectApiBaseUrl()).hostname.toLowerCase();
    const host = parsed.hostname.toLowerCase();
    const isOurBackend =
      host === directHost ||
      (typeof window !== 'undefined' && host === window.location.hostname.toLowerCase());
    const isStreamRoute =
      parsed.pathname.startsWith('/api/assets/') || parsed.pathname.startsWith('/api/files/');
    if (!isOurBackend || !isStreamRoute) {
      return null;
    }
    parsed.searchParams.set('downloadName', desiredFileName);
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Triggers a native browser download for a direct URL (streams directly to disk with native
 * progress bar & resume support — ideal for slow networks).
 */
function triggerNativeUrlDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.style.display = 'none';
  a.href = url;
  a.download = filename;
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) {
      a.parentNode.removeChild(a);
    }
  }, 2000);
}

/**
 * Fetches a candidate's downloadable video as a Blob + inferred extension (used for ZIP bundling
 * and cross-origin fallbacks). Uses concurrency throttling + retries for low-bandwidth reliability.
 */
export async function fetchCandidateVideoAsset(candidate: any): Promise<VideoAsset | null> {
  const candidates = resolveCandidateVideoUrls(candidate);
  if (candidates.length === 0) return null;

  return withVideoFetchSlot(async () => {
    for (const rawUrl of candidates) {
      const targetUrl = getFileUrl(rawUrl);
      if (!targetUrl) continue;

      if (targetUrl.startsWith('data:')) {
        try {
          const blob = dataUrlToBlob(targetUrl);
          if (blob.size > 0) {
            return { blob, ext: inferVideoExtension(targetUrl, blob.type) };
          }
        } catch {}
        continue;
      }

      const maxAttempts = 3;
      let retryDelay = 1000;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(new Error('Video fetch timed out')), 120000) : null;

        try {
          let res = await fetch(targetUrl, {
            mode: 'cors',
            credentials: 'omit',
            ...(controller ? { signal: controller.signal } : {}),
          });

          if (!res.ok && typeof window !== 'undefined') {
            try {
              const parsed = new URL(targetUrl);
              if (parsed.origin !== window.location.origin && parsed.pathname.startsWith('/api/')) {
                res = await fetch(`${window.location.origin}${parsed.pathname}${parsed.search}`, {
                  credentials: 'include',
                  ...(controller ? { signal: controller.signal } : {}),
                });
              }
            } catch {}
          }

          if (!res.ok) {
            if (res.status >= 500 && attempt < maxAttempts) {
              await new Promise((r) => setTimeout(r, retryDelay));
              retryDelay *= 2;
              continue;
            }
            break;
          }

          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          if (contentType.includes('text/html') || contentType.includes('application/json')) {
            if (attempt < maxAttempts) {
              await new Promise((r) => setTimeout(r, retryDelay));
              retryDelay *= 2;
              continue;
            }
            break;
          }

          const blob = await res.blob();
          if (!blob || blob.size === 0) break;

          const ext = inferVideoExtension(
            targetUrl,
            blob.type || contentType,
            res.headers.get('content-disposition')
          );
          return { blob, ext };
        } catch (err) {
          console.warn(`[CV_DOWNLOAD] Attempt ${attempt}/${maxAttempts} failed fetching candidate video:`, targetUrl, err);
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, retryDelay));
            retryDelay *= 2;
          }
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
        }
      }
    }
    return null;
  });
}

/**
 * Downloads a single candidate CV along with the candidate's video (if available),
 * naming the video identically with `<baseFileName>.<videoExt>`.
 *
 * Downloads the CV immediately and streams backend-hosted videos natively to disk so slow
 * networks never time out or exhaust browser memory before starting the download.
 */
export async function downloadCvWithVideo({
  cvBlob,
  baseFileName,
  cvExtension,
  candidate,
  includeVideo = true,
  isCancelled,
}: {
  cvBlob: Blob;
  baseFileName: string;
  cvExtension: 'pdf' | 'jpg' | 'docx';
  candidate: any;
  includeVideo?: boolean;
  isCancelled?: () => boolean;
}): Promise<{ downloadedVideo: boolean }> {
  if (isCancelled?.()) {
    throw new Error('Cancelled');
  }

  // Always trigger the CV download immediately without blocking on video transfer
  downloadBlob(cvBlob, `${baseFileName}.${cvExtension}`);

  if (!includeVideo) {
    return { downloadedVideo: false };
  }

  const videoUrls = resolveCandidateVideoUrls(candidate);
  if (videoUrls.length === 0) {
    return { downloadedVideo: false };
  }

  // Prefer native direct streaming for our backend-hosted videos (supports resume & native progress on slow networks)
  for (const rawUrl of videoUrls) {
    const targetUrl = getFileUrl(rawUrl);
    if (!targetUrl) continue;
    const ext = inferVideoExtension(targetUrl);
    const desiredName = `${baseFileName}.${ext}`;
    const directStreamUrl = buildBackendDirectVideoDownloadUrl(targetUrl, desiredName);
    if (directStreamUrl) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      if (!isCancelled?.()) {
        triggerNativeUrlDownload(directStreamUrl, desiredName);
        return { downloadedVideo: true };
      }
      return { downloadedVideo: false };
    }
  }

  // Fallback for external (e.g. Cloudinary) or data: URLs — fetch with retries, then fall back to native link
  const videoAsset = await fetchCandidateVideoAsset(candidate);
  if (isCancelled?.()) {
    throw new Error('Cancelled');
  }

  if (videoAsset) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    if (!isCancelled?.()) {
      downloadBlob(videoAsset.blob, `${baseFileName}.${videoAsset.ext}`);
      return { downloadedVideo: true };
    }
  } else {
    const fallbackUrl = getFileUrl(videoUrls[0]);
    if (fallbackUrl && !isCancelled?.()) {
      const ext = inferVideoExtension(fallbackUrl);
      triggerNativeUrlDownload(fallbackUrl, `${baseFileName}.${ext}`);
      return { downloadedVideo: true };
    }
  }

  return { downloadedVideo: false };
}
