import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import { formatDateIN, formatMoney, fromMinor, toMinor } from '@reimbursify/shared';

dayjs.extend(relativeTime);

export const money = (minor: number | null | undefined, opts?: { compact?: boolean; decimals?: boolean; currency?: string }) =>
  formatMoney(minor, opts?.currency ?? 'INR', opts);

export const date = (iso: string | null | undefined) => formatDateIN(iso ?? null);

export const dateTime = (iso: string | null | undefined) => (iso ? dayjs(iso).format('DD MMM YYYY, h:mm A') : '—');

export const ago = (iso: string | null | undefined) => (iso ? dayjs(iso).fromNow() : '—');

export const monthName = (key: string) => dayjs(`${key}-01`).format('MMM YYYY');
export const monthShort = (key: string) => dayjs(`${key}-01`).format('MMM');

export const toRupees = (minor: number | null | undefined) => (minor === null || minor === undefined ? '' : String(fromMinor(minor)));
export const fromRupees = (v: string | number) => toMinor(typeof v === 'number' ? v : Number.parseFloat(String(v).replace(/,/g, '')) || 0);

export const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

export const todayISO = () => dayjs().format('YYYY-MM-DD');

export const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 100) : 0);
