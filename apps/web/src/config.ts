/**
 * Build-time configuration.
 *
 * VITE_API_URL  Base URL of the API. Defaults to `/api` (same origin, proxied by Vite in dev).
 *               Set it to e.g. `https://api.example.com/api` when the API is hosted separately.
 * VITE_DEMO     `1` builds the static demo: API calls are answered in the browser from a recorded
 *               snapshot of the seeded demo data (see src/demo). Used for GitHub Pages.
 */
export const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';
export const IS_DEMO = import.meta.env.VITE_DEMO === '1';

/** Maps an app path such as `/api/receipts/1/file` onto the configured API base. */
export const apiUrl = (path: string) => (path.startsWith('/api/') ? `${API_BASE}${path.slice(4)}` : path);
