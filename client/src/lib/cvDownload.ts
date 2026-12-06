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
