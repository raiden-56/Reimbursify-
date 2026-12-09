import { store } from '@/store';
import { api, refreshAccessToken } from '@/services/api';
import type { Receipt } from '@/types/api';
import { API_BASE, IS_DEMO } from '@/config';

/**
 * Upload with real byte progress (fetch can't report upload progress, so XHR is used here).
 * Retries once after refreshing an expired access token.
 */
export function uploadReceipts(files: File[], source: 'UPLOAD' | 'CAMERA', onProgress: (pct: number) => void): Promise<Receipt[]> {
  if (IS_DEMO) return Promise.reject(new Error('This is a read-only demo, so receipts can’t be uploaded or scanned. Connect the Reimbursify API to try capture. You can browse the sample receipts in the vault.'));
  const attempt = () =>
    new Promise<{ status: number; body: unknown }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/receipts`);
      xhr.withCredentials = true;
      const token = store.getState().auth.accessToken;
      if (token) xhr.setRequestHeader('authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
      xhr.onload = () => {
        let body: unknown = null;
        try {
          body = JSON.parse(xhr.responseText);
        } catch {
          /* empty */
        }
        resolve({ status: xhr.status, body });
      };
      xhr.onerror = () => reject(new Error('Upload failed. Check your connection and try again.'));
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      fd.append('source', source);
      xhr.send(fd);
    });

  return attempt().then(async (r) => {
    let res = r;
    if (res.status === 401 && (await refreshAccessToken(store.dispatch))) res = await attempt();
    if (res.status >= 400) {
      const msg = (res.body as { error?: { message?: string } } | null)?.error?.message ?? 'Upload failed.';
      throw new Error(msg);
    }
    store.dispatch(api.util.invalidateTags(['Receipts', 'Dashboard']));
    return res.body as Receipt[];
  });
}
