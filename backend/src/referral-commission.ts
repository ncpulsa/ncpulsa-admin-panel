export const REFERRAL_MIN_PURCHASE = 5000;
export const REFERRAL_MIN_EXCHANGE = 500;

export type FixedReferralCommissionAmounts = {
  user: number;
  agen: number;
  reseller: number;
};

const LEVELS = ['user', 'agen', 'reseller'] as const;
const DEFAULT_AMOUNTS: FixedReferralCommissionAmounts = { user: 1, agen: 2, reseller: 3 };

export function parseFixedReferralCommissionAmounts(value: unknown): FixedReferralCommissionAmounts {
  let parsed = value;
  if (typeof value === 'string') {
    try { parsed = JSON.parse(value); } catch { parsed = {}; }
  }
  const source = parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
  const amount = (level: typeof LEVELS[number]) => {
    const candidate = Number(source[level] ?? DEFAULT_AMOUNTS[level]);
    return Number.isSafeInteger(candidate) && candidate >= 0 ? candidate : 0;
  };
  return { user: amount('user'), agen: amount('agen'), reseller: amount('reseller') };
}

export function fixedReferralCommissionAmount(
  level: string | null | undefined,
  purchaseAmount: number,
  amounts: FixedReferralCommissionAmounts
): number {
  if (!Number.isSafeInteger(purchaseAmount) || purchaseAmount < REFERRAL_MIN_PURCHASE) return 0;
  const normalizedLevel = String(level || '').trim().toLowerCase();
  if (!LEVELS.includes(normalizedLevel as typeof LEVELS[number])) return 0;
  const amount = amounts[normalizedLevel as typeof LEVELS[number]];
  return Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
}
