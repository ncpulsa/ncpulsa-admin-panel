import { describe, expect, it } from 'vitest';
import type { Env } from '../src/types';
import { cleanupExpiredTransactionHistory, cleanupExpiredMemberAuthOtpChallenges, cleanupTerminalDeposits } from '../src/history-cleanup';

describe('90-day transaction history cleanup', () => {
  it('keeps transactions that still own commission or paid postpaid inquiry history', async () => {
    const batches: Array<Array<{ sql: string; values: unknown[] }>> = [];
    const DB = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return { sql, values };
          }
        };
      },
      async batch(statements: Array<{ sql: string; values: unknown[] }>) {
        batches.push(statements);
        return [];
      }
    };

    await cleanupExpiredTransactionHistory({ DB } as unknown as Env);

    expect(batches).toHaveLength(1);
    const statements = batches[0];
    expect(statements).toHaveLength(4);
    for (const statement of statements) {
      expect(statement.sql).toContain("status IN ('success', 'failed')");
      expect(statement.sql).toContain("datetime(created_at) < datetime(?)");
      expect(statement.sql).toContain('FROM postpaid_inquiries pi');
      expect(statement.sql).toContain('FROM commissions cm');
      expect(statement.sql).toContain('cm.transaction_id = transactions.id');
    }
    expect(statements.some(statement => /DELETE FROM commissions/i.test(statement.sql))).toBe(false);
    expect(statements.every(statement => !/wallet_ledger|UPDATE wallets/i.test(statement.sql))).toBe(true);
  });
});

 
describe('member authentication OTP challenge cleanup', () => {
  it('purges only consumed or expired challenges older than one day', async () => {
    let captured = '';
    const DB = {
      prepare(sql: string) {
        captured = sql;
        return { async run() { return { meta: { changes: 0 } }; } };
      }
    };
    await cleanupExpiredMemberAuthOtpChallenges({ DB } as unknown as Env);
    expect(captured).toContain('DELETE FROM member_auth_otp_challenges');
    expect(captured).toContain("datetime(used_at) < datetime('now', '-1 day')");
    expect(captured).toContain("datetime(expires_at) < datetime('now', '-1 day')");
    expect(captured).not.toMatch(/DELETE FROM users|DELETE FROM sessions|wallet/i);
  });
});


describe('terminal deposit cleanup', () => {
  it('deletes only cancelled, expired, and rejected deposits, removes proof files first, and keeps other statuses', async () => {
    const deletedObjects: string[] = [];
    const statements: Array<{ sql: string; values: unknown[] }> = [];
    const DB = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) { return { sql, values, async all() { return { results: [
            { id: 'cancelled-1', proof_key: 'proof/cancelled.jpg' },
            { id: 'expired-1', proof_key: null },
            { id: 'rejected-1', proof_key: null }
          ] }; }, async run() { statements.push({ sql, values }); return { meta: { changes: 2 } }; } }; }
        };
      }
    };
    const FILES = { async delete(key: string) { deletedObjects.push(key); } };
    await cleanupTerminalDeposits({ DB, FILES } as unknown as Env);
    expect(deletedObjects).toEqual(['proof/cancelled.jpg']);
    expect(statements).toHaveLength(1);
    expect(statements[0].sql).toContain("status IN ('cancelled', 'expired', 'rejected')");
    expect(statements[0].values).toEqual(['cancelled-1', 'expired-1', 'rejected-1']);
    expect(statements[0].sql).not.toMatch(/wallet_ledger|wallets|approved/i);
  });

  it('retains a deposit row when its proof object cannot be deleted', async () => {
    let deleteRowsCalled = false;
    const DB = { prepare(sql: string) { return {
      async all() { return { results: [{ id: 'expired-with-proof', proof_key: 'proof/missing.jpg' }] }; },
      bind(...values: unknown[]) { return { async run() { deleteRowsCalled = true; return { meta: { changes: 0 } }; } }; }
    }; } };
    const FILES = { async delete() { throw new Error('storage unavailable'); } };
    await cleanupTerminalDeposits({ DB, FILES } as unknown as Env);
    expect(deleteRowsCalled).toBe(false);
  });
});
