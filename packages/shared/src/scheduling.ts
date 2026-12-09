import { addDays, parseISODate, toISODate } from './dates.js';
import type { VehicleType } from './enums.js';

/* ------------------------------ payment cycles ------------------------------ */

export type PaymentFrequency = 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY';

export interface PaymentCycleConfig {
  frequency: PaymentFrequency;
  /** 0 = Sunday … 6 = Saturday; used by WEEKLY / BIWEEKLY */
  dayOfWeek?: number;
  /** 1..28; used by MONTHLY */
  dayOfMonth?: number;
  /** Days finance needs after approval before the payment run picks the claim up. */
  processingDays?: number;
  /** ISO date of a known biweekly payout, used to align the cycle. */
  anchorDate?: string;
}

/** Next scheduled payout on or after (approvedAt + processingDays). */
export function nextPaymentDate(fromISO: string, cycle: PaymentCycleConfig): string {
  const earliest = addDays(fromISO, cycle.processingDays ?? 2);
  const d = parseISODate(earliest);
  if (cycle.frequency === 'MONTHLY') {
    const dom = Math.min(Math.max(cycle.dayOfMonth ?? 25, 1), 28);
    const candidate = new Date(d.getFullYear(), d.getMonth(), dom);
    if (candidate < d) candidate.setMonth(candidate.getMonth() + 1);
    return toISODate(candidate);
  }
  const dow = cycle.dayOfWeek ?? 5;
  const delta = (dow - d.getDay() + 7) % 7;
  let candidate = addDays(earliest, delta);
  if (cycle.frequency === 'BIWEEKLY' && cycle.anchorDate) {
    const diffDays = Math.round((parseISODate(candidate).getTime() - parseISODate(cycle.anchorDate).getTime()) / 86_400_000);
    if (((diffDays % 14) + 14) % 14 !== 0) candidate = addDays(candidate, 7);
  }
  return candidate;
}

/* ------------------------------ mileage ------------------------------ */

/** Per-km rates in minor units. Organizations override these in settings. */
export const DEFAULT_MILEAGE_RATES: Record<VehicleType, number> = {
  CAR: 1200,
  TWO_WHEELER: 500,
  EV_CAR: 900,
  EV_TWO_WHEELER: 350,
};

export function computeMileage(distanceKm: number, ratePerKm: number, roundTrip = false): number {
  if (!Number.isFinite(distanceKm) || distanceKm <= 0 || ratePerKm <= 0) return 0;
  const km = roundTrip ? distanceKm * 2 : distanceKm;
  return Math.round(km * ratePerKm);
}

/* ------------------------------ SLA / waiting ------------------------------ */

export interface WaitingInfo {
  days: number;
  level: 'ok' | 'attention' | 'overdue';
}

export function waitingSince(sinceISO: string, nowISO: string, slaDays = 3): WaitingInfo {
  const days = Math.max(0, Math.floor((new Date(nowISO).getTime() - new Date(sinceISO).getTime()) / 86_400_000));
  return { days, level: days > slaDays * 2 ? 'overdue' : days > slaDays ? 'attention' : 'ok' };
}
