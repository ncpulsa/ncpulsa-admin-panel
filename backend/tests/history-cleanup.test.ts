import { describe, expect, it } from 'vitest';
import type { Env } from '../src/types';
import { cleanupExpiredTransactionHistory } from '../src/history-cleanup';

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
