import { store } from '@/store';
import { refreshAccessToken } from '@/services/api';
import { apiUrl } from '@/config';

/**
 * Receipts and exports are served only to authenticated users, so links can't be plain <a href>.
 * These helpers fetch with the bearer token (refreshing once if needed) and hand back a Blob.
 */
export async function authedFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const go = () =>
    fetch(apiUrl(url), { ...init, credentials: 'include', headers: { ...(init.headers ?? {}), authorization: `Bearer ${store.getState().auth.accessToken ?? ''}` } });
  let res = await go();
  if (res.status === 401 && (await refreshAccessToken(store.dispatch))) res = await go();
  return res;
}

export async function fetchBlob(url: string): Promise<Blob> {
  const res = await authedFetch(url);
  if (!res.ok) {
    let msg = 'The file could not be loaded.';
    try {
      msg = ((await res.json()) as { error?: { message?: string } }).error?.message ?? msg;
    } catch {
      /* not json */
    }
    throw new Error(msg);
  }
  return res.blob();
}

export async function downloadFile(url: string, fallbackName = 'download') {
  const res = await authedFetch(url);
  if (!res.ok) {
    let msg = 'The download failed.';
    try {
      msg = ((await res.json()) as { error?: { message?: string } }).error?.message ?? msg;
    } catch {
      /* not json */
    }
    throw new Error(msg);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') ?? '';
  const name = /filename="([^"]+)"/.exec(cd)?.[1] ?? fallbackName;
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

export const ACCEPTED_RECEIPT_TYPES = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,.heic,.heif';
export const MAX_RECEIPT_MB = 15;

export function validateReceiptFile(f: File): string | null {
  const okType = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/.test(f.type) || /\.(heic|heif|jpe?g|png|webp|pdf)$/i.test(f.name);
  if (!okType) return `${f.name}: use JPG, PNG, WEBP, HEIC or PDF.`;
  if (f.size > MAX_RECEIPT_MB * 1024 * 1024) return `${f.name}: larger than ${MAX_RECEIPT_MB} MB.`;
  return null;
}
