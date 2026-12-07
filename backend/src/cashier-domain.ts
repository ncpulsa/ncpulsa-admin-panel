export type CashierPaymentMethod = 'cash' | 'member_wallet';

export type VerifiedMemberAuthorization = {
  authorizationId: string;
  memberId: string;
  quoteId: string;
  amount: number;
  expiresAt: number;
  consumedAt: number | null;
};

export type CashierQuote = {
  quoteId: string;
  amount: number;
};

export type CashierPaymentInput =
  | { method: 'cash'; cashReceived: number }
  | { method: 'member_wallet'; memberId: string; authorization: VerifiedMemberAuthorization | null };

export type CashierPaymentResult =
  | { ok: true; method: 'cash'; amount: number; cashReceived: number; change: number }
  | { ok: true; method: 'member_wallet'; amount: number; memberId: string; authorizationId: string };

export class CashierPaymentError extends Error {
  constructor(
    public readonly code:
      | 'INVALID_AMOUNT'
      | 'INVALID_CASH_RECEIVED'
      | 'CASH_UNDERPAID'
      | 'MEMBER_AUTH_REQUIRED'
      | 'MEMBER_AUTH_MISMATCH'
      | 'MEMBER_AUTH_EXPIRED'
      | 'MEMBER_AUTH_ALREADY_USED'
  ) {
    super(code);
    this.name = 'CashierPaymentError';
  }
}

function assertPositiveSafeInteger(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new CashierPaymentError('INVALID_AMOUNT');
  }
}

/**
 * Pure validation/calculation only. The authorization argument must be loaded
 * and verified by the server from its database, never copied from request JSON.
 * This function does not debit a wallet, consume a token, or call a provider.
 */
export function prepareCashierPayment(
  quote: CashierQuote,
  input: CashierPaymentInput,
  nowEpochSeconds: number
): CashierPaymentResult {
  assertPositiveSafeInteger(quote.amount);
  if (!quote.quoteId || !Number.isSafeInteger(nowEpochSeconds) || nowEpochSeconds < 0) {
    throw new CashierPaymentError('INVALID_AMOUNT');
  }

  if (input.method === 'cash') {
    if (!Number.isSafeInteger(input.cashReceived) || input.cashReceived < 0) {
      throw new CashierPaymentError('INVALID_CASH_RECEIVED');
    }
    if (input.cashReceived < quote.amount) {
      throw new CashierPaymentError('CASH_UNDERPAID');
    }
    return {
      ok: true,
      method: 'cash',
      amount: quote.amount,
      cashReceived: input.cashReceived,
      change: input.cashReceived - quote.amount
    };
  }

  const authorization = input.authorization;
  if (!authorization) throw new CashierPaymentError('MEMBER_AUTH_REQUIRED');
  if (
    !input.memberId ||
    !authorization.authorizationId ||
    authorization.memberId !== input.memberId ||
    authorization.quoteId !== quote.quoteId ||
    authorization.amount !== quote.amount
  ) {
    throw new CashierPaymentError('MEMBER_AUTH_MISMATCH');
  }
  if (authorization.consumedAt !== null) {
    throw new CashierPaymentError('MEMBER_AUTH_ALREADY_USED');
  }
  if (!Number.isSafeInteger(authorization.expiresAt) || authorization.expiresAt <= nowEpochSeconds) {
    throw new CashierPaymentError('MEMBER_AUTH_EXPIRED');
  }

  return {
    ok: true,
    method: 'member_wallet',
    amount: quote.amount,
    memberId: input.memberId,
    authorizationId: authorization.authorizationId
  };
}
