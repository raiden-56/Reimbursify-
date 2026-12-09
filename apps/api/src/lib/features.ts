import { prisma } from './prisma.js';
import { HttpError } from './http.js';

/** Platform-wide feature flags, editable by platform admins (SystemSetting "features"). */
export const DEFAULT_FEATURES = {
  assistant: true,
  mileageClaims: true,
  recurringExpenses: true,
  bulkApprovals: true,
  emailReceiptForwarding: false,
  selfServeSignup: true,
};
export type FeatureKey = keyof typeof DEFAULT_FEATURES;

const TTL_MS = 15_000;
let cache: { at: number; value: Record<FeatureKey, boolean> } | null = null;

export async function getFeatures(): Promise<Record<FeatureKey, boolean>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  const row = await prisma.systemSetting.findUnique({ where: { key: 'features' } });
  const value = { ...DEFAULT_FEATURES, ...((row?.value as Partial<Record<FeatureKey, boolean>>) ?? {}) };
  cache = { at: Date.now(), value };
  return value;
}

export function invalidateFeatures() {
  cache = null;
}

const MESSAGES: Record<FeatureKey, string> = {
  assistant: 'The policy assistant is turned off on this platform.',
  mileageClaims: 'Mileage claims are turned off on this platform.',
  recurringExpenses: 'Recurring expenses are turned off on this platform.',
  bulkApprovals: 'Bulk approval is turned off. Approve claims one at a time.',
  emailReceiptForwarding: 'Email receipt forwarding is not enabled.',
  selfServeSignup: 'Self-service sign-up is closed. Ask your organization admin for an invitation.',
};

export async function assertFeature(key: FeatureKey): Promise<void> {
  if (!(await getFeatures())[key]) throw new HttpError(403, MESSAGES[key], 'FEATURE_DISABLED');
}
