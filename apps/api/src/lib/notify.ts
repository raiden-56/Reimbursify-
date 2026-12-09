import { env } from '../config/env.js';
import { prisma } from './prisma.js';

/**
 * Notification types map to user-configurable preferences. In-app notifications are always stored;
 * email is sent only when the user's preference for that type allows it.
 */
export const NOTIFICATION_TYPES = {
  RECEIPT_SCANNED: { label: 'Receipt scanned', defaultEmail: false },
  CLAIM_SUBMITTED: { label: 'Claim submitted', defaultEmail: false },
  CLAIM_APPROVED: { label: 'Manager approved a claim', defaultEmail: true },
  CLAIM_REJECTED: { label: 'Claim rejected', defaultEmail: true },
  INFO_REQUESTED: { label: 'More information requested', defaultEmail: true },
  FINANCE_VERIFIED: { label: 'Reimbursement approved by finance', defaultEmail: true },
  PAYMENT_PROCESSED: { label: 'Payment processed', defaultEmail: true },
  PAYMENT_FAILED: { label: 'Payment failed', defaultEmail: true },
  APPROVAL_NEEDED: { label: 'Claims waiting for your approval', defaultEmail: true },
  REMINDER: { label: 'Reminders and deadlines', defaultEmail: true },
  RECURRING_DUE: { label: 'Recurring expense due', defaultEmail: false },
  SYSTEM: { label: 'Account and system', defaultEmail: true },
} as const;
export type NotificationType = keyof typeof NOTIFICATION_TYPES;

export interface EmailProvider {
  send(to: string, subject: string, body: string): Promise<void>;
}

/** Development email provider: records the message so it can be inspected. Nothing leaves the machine. */
class LogEmailProvider implements EmailProvider {
  async send(to: string, subject: string, body: string) {
    await prisma.emailOutbox.create({ data: { to, subject, body, provider: 'log' } });
    if (env.NODE_ENV !== 'test') console.info(`[email:log] to=${to} subject="${subject}"\n${body}\n`);
  }
}

export const email: EmailProvider = new LogEmailProvider();

export async function notify(
  userId: string,
  n: { type: NotificationType; title: string; body: string; link?: string; orgId?: string | null },
): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, notificationPrefs: true } });
  if (!user) return;
  const prefs = (user.notificationPrefs ?? {}) as Record<string, { inApp?: boolean; email?: boolean }>;
  const pref = prefs[n.type];
  const inApp = pref?.inApp ?? true;
  const wantsEmail = pref?.email ?? NOTIFICATION_TYPES[n.type].defaultEmail;
  if (inApp) {
    await prisma.notification.create({
      data: { userId, orgId: n.orgId ?? null, type: n.type, title: n.title, body: n.body, link: n.link, emailedAt: wantsEmail ? new Date() : null },
    });
  }
  if (wantsEmail) {
    const link = n.link ? `\n\nOpen in Reimbursify: ${env.APP_URL}${n.link}` : '';
    await email.send(user.email, n.title, `${n.body}${link}`).catch((e) => console.warn('[email] failed', e));
  }
}

export async function notifyMany(userIds: string[], n: Parameters<typeof notify>[1]) {
  await Promise.all([...new Set(userIds)].map((id) => notify(id, n)));
}
