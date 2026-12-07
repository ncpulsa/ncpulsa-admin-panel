import { describe, expect, it } from 'vitest';
import { decideCashierSettlement } from './cashier-settlement';

describe('decideCashierSettlement', () => {
  it('keeps member funds reserved when provider status is pending', () => {
    const result = decideCashierSettlement('queued', 'pending', 'member_wallet');
    expect(result.nextStatus).toBe('pending');
    expect(result.refundMemberWallet).toBe(false);
    expect(result.cashReturnRequired).toBe(false);
  });

  it('does not refund on unknown provider result or imply a retry', () => {
    const result = decideCashierSettlement('queued', 'unknown', 'member_wallet');
    expect(result.nextStatus).toBe('unknown');
    expect(result.refundMemberWallet).toBe(false);
    expect(result.message).toContain('Jangan kirim pesanan baru');
  });

  it('requests a member-wallet refund only for confirmed failure', () => {
    const result = decideCashierSettlement('pending', 'failed', 'member_wallet');
    expect(result.nextStatus).toBe('failed');
    expect(result.refundMemberWallet).toBe(true);
    expect(result.cashReturnRequired).toBe(false);
  });

  it('requires cash return, never a wallet refund, for failed cash sale', () => {
    const result = decideCashierSettlement('pending', 'failed', 'cash');
    expect(result.nextStatus).toBe('failed');
    expect(result.refundMemberWallet).toBe(false);
    expect(result.cashReturnRequired).toBe(true);
  });

  it('does not re-settle an already terminal sale', () => {
    const result = decideCashierSettlement('failed', 'failed', 'member_wallet');
    expect(result.shouldUpdate).toBe(false);
    expect(result.refundMemberWallet).toBe(false);
  });

  it('marks confirmed success terminal without refund', () => {
    const result = decideCashierSettlement('pending', 'success', 'member_wallet');
    expect(result.nextStatus).toBe('success');
    expect(result.terminal).toBe(true);
    expect(result.refundMemberWallet).toBe(false);
  });
});
