"""Local SQL invariants test. Uses Python stdlib SQLite; does not emulate Cloudflare Workers."""
import pathlib, sqlite3, unittest
ROOT = pathlib.Path(__file__).resolve().parents[1]
class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.execute('PRAGMA foreign_keys=ON')
        for migration in sorted((ROOT/'database/migrations').glob('*.sql')):
            self.db.executescript(migration.read_text())
        now='2026-11-22T00:00:00.000Z'
        self.db.execute("INSERT INTO roles(id,name) VALUES('role-super','Super Admin')")
        self.db.execute("INSERT INTO admins(id,username,display_name,password_hash,status,created_at) VALUES('admin','root','Root','hash','active',?)",(now,))
        self.db.execute("INSERT INTO users(id,username,name,level,status,created_at,updated_at) VALUES('u1','buyer','Buyer','user','active',?,?),( 'u2','agent','Agent','agen','active',?,?)",(now,now,now,now))
        self.db.execute("UPDATE users SET upline_id='u2' WHERE id='u1'")
        self.db.execute("INSERT INTO wallets(id,user_id,balance,updated_at) VALUES('w1','u1',50000,?)",(now,))
        self.db.execute("INSERT INTO categories(id,name,slug,created_at,updated_at) VALUES('cat','Pulsa','pulsa',?,?)",(now,now))
        self.db.execute("INSERT INTO products(id,provider_sku,name,category_id,cost_price,selling_price,pricing_mode,status,created_at,updated_at) VALUES('p1','SKU1','Pulsa 10K','cat',9000,10000,'manual','active',?,?)",(now,now))
        self.db.execute("INSERT INTO reseller_levels(id,name,rank,commission_rate,created_at) VALUES('lvl','agen',1,10,?)",(now,))
        self.db.commit()
    def test_debit_ledger_and_idempotency(self):
        now='2026-11-22T00:01:00.000Z';tx='tx1';key='request_key_12345'
        self.db.execute("UPDATE wallets SET balance=balance-10000 WHERE user_id='u1' AND balance>=10000")
        self.db.execute("INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) VALUES('l1','u1',-10000,'debit','transaction',?,'test',?)",(tx,now))
        self.db.execute("INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,idempotency_key,created_at,updated_at) VALUES('tx1','u1','p1','ref1','08123456789',9000,10000,1000,'pending',?,?,?)",(key,now,now))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,idempotency_key,created_at,updated_at) VALUES('tx2','u1','p1','ref2','08123456789',9000,10000,1000,'pending',?,?,?)",(key,now,now))
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],40000)
    def test_refund_reference_is_unique(self):
        now='2026-11-22T00:01:00.000Z'
        self.db.execute("INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) VALUES('refund1','u1',10000,'credit','transaction_refund','tx1','refund',?)",(now,))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) VALUES('refund2','u1',10000,'credit','transaction_refund','tx1','duplicate',?)",(now,))
    def test_manual_price_survives_provider_upsert(self):
        now='2026-11-22T00:02:00.000Z'
        self.db.execute("UPDATE products SET cost_price=9500,selling_price=CASE WHEN pricing_mode='manual' THEN selling_price ELSE 9500 END,updated_at=? WHERE provider_sku='SKU1'",(now,))
        row=self.db.execute("SELECT cost_price,selling_price FROM products WHERE provider_sku='SKU1'").fetchone()
        self.assertEqual(row,(9500,10000))
    def test_deposit_approval_credits_wallet_once(self):
        now='2026-11-22T00:04:00.000Z'
        self.db.execute("INSERT INTO deposits(id,user_id,amount,method,status,created_at,updated_at) VALUES('d1','u1',5000,'bank_transfer','pending',?,?)",(now,now))
        self.db.execute("UPDATE deposits SET status='approved' WHERE id='d1' AND status='pending'")
        self.db.execute('INSERT INTO wallets(id,user_id,balance,updated_at) SELECT ?,?,?,? WHERE changes()=1 ON CONFLICT(user_id) DO UPDATE SET balance=wallets.balance+excluded.balance,updated_at=excluded.updated_at',('wallet-new','u1',5000,now))
        self.db.execute("INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT 'dep-ledger','u1',5000,'credit','deposit','d1','deposit',? WHERE changes()=1",(now,))
        self.db.execute("UPDATE deposits SET status='approved' WHERE id='d1' AND status='pending'")
        self.db.execute('INSERT INTO wallets(id,user_id,balance,updated_at) SELECT ?,?,?,? WHERE changes()=1 ON CONFLICT(user_id) DO UPDATE SET balance=wallets.balance+excluded.balance,updated_at=excluded.updated_at',('wallet-new2','u1',5000,now))
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],55000)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM wallet_ledger WHERE reference_type='deposit' AND reference_id='d1'").fetchone()[0],1)

    def test_member_deposit_code_schema_and_full_transfer_amount(self):
        now='2026-11-22T00:06:00.000Z'
        expires='2026-11-23T00:06:00.000Z'
        self.db.execute(
            "INSERT INTO deposits(id,user_id,amount,method,reference_code,status,created_at,updated_at,base_amount,unique_code,expires_at) VALUES(?,?,?,?,?,'pending',?,?,?,?,?)",
            ('dep-code','u1',100123,'bank_transfer','DEP-TEST-123',now,now,100000,'123',expires)
        )
        row=self.db.execute(
            "SELECT base_amount,unique_code,amount,expires_at FROM deposits WHERE id='dep-code'"
        ).fetchone()
        self.assertEqual(row,(100000,'123',100123,expires))
        self.db.execute("UPDATE deposits SET status='approved' WHERE id='dep-code' AND status='pending'")
        self.db.execute(
            "INSERT INTO wallets(id,user_id,balance,updated_at) SELECT ?,?,?,? WHERE changes()=1 ON CONFLICT(user_id) DO UPDATE SET balance=wallets.balance+excluded.balance,updated_at=excluded.updated_at",
            ('wallet-dep-code','u1',100123,now)
        )
        self.db.execute(
            "INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at) SELECT ?,?,?,'credit','deposit',?,?,? WHERE changes()=1",
            ('ledger-dep-code','u1',100123,'dep-code','Deposit dengan kode unik',now)
        )
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],150123)
        self.assertEqual(self.db.execute("SELECT amount FROM wallet_ledger WHERE reference_type='deposit' AND reference_id='dep-code'").fetchone()[0],100123)
    def test_price_history_tracks_cost_and_selling_types(self):
        now='2026-11-22T00:05:00.000Z'
        self.db.execute("INSERT INTO price_history(id,product_id,old_price,new_price,source,created_at,price_kind) VALUES('h1','p1',9000,9500,'provider_cost_sync',?,'cost')",(now,))
        self.assertEqual(self.db.execute("SELECT price_kind FROM price_history WHERE id='h1'").fetchone()[0],'cost')
    def test_callback_commission_is_unique(self):
        now='2026-11-22T00:03:00.000Z'
        self.db.execute("INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at) VALUES('tx1','u1','p1','ref1','0812',9000,10000,1000,'success',?,?)",(now,now))
        self.db.execute("INSERT INTO commissions(id,user_id,transaction_id,amount,status,created_at) VALUES('c1','u2','tx1',100,'approved',?)",(now,))
        self.db.execute("INSERT OR IGNORE INTO commissions(id,user_id,transaction_id,amount,status,created_at) VALUES('c2','u2','tx1',100,'approved',?)",(now,))
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM commissions WHERE transaction_id='tx1'").fetchone()[0],1)

    def test_postpaid_inquiry_snapshot_is_unique_and_keeps_bill_amounts(self):
        now='2026-11-23T02:00:00.000Z'
        expires='2026-11-23T16:59:59.999Z'
        self.db.execute(
            """INSERT INTO postpaid_inquiries(
              id,user_id,product_id,provider_sku,destination,idempotency_key,inquiry_ref,status,
              customer_name,bill_amount,admin_fee,total_amount,provider_cost,customer_amount,
              raw_response,expires_at,created_at,updated_at
            ) VALUES(?,?,?,?,?,?,?,'success',?,?,?,?,?,?,?,?,?,?)""",
            ('inq1','u1','p1','PLN','530000000001','inq_key_123','NCI001',
             'SUBSCRIBER',300000,2750,302750,300950,304750,'raw',expires,now,now)
        )
        row=self.db.execute(
            "SELECT status,bill_amount,admin_fee,total_amount,provider_cost,customer_amount FROM postpaid_inquiries WHERE id='inq1'"
        ).fetchone()
        self.assertEqual(row,('success',300000,2750,302750,300950,304750))
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute(
                """INSERT INTO postpaid_inquiries(
                  id,user_id,product_id,provider_sku,destination,idempotency_key,inquiry_ref,status,created_at,updated_at
                ) VALUES('inq2','u1','p1','PLN','530000000001','inq_key_123','NCI002','success',?,?)""",
                (now,now)
            )


    def test_postpaid_payment_reserves_wallet_and_marks_invoice_once(self):
        now='2026-11-23T02:00:00.000Z'
        expires='2026-11-23T17:00:00.000Z'
        self.db.execute(
            "INSERT INTO products(id,provider_sku,name,category_id,cost_price,selling_price,pricing_mode,status,product_type,created_at,updated_at) VALUES('p2','PLN','PLN Pascabayar','cat',300950,304750,'automatic','active','postpaid',?,?)",
            (now,now)
        )
        self.db.execute(
            """INSERT INTO postpaid_inquiries(
              id,user_id,product_id,provider_sku,destination,idempotency_key,inquiry_ref,status,
              bill_amount,admin_fee,total_amount,provider_cost,customer_amount,expires_at,created_at,updated_at
            ) VALUES('inq-pay','u1','p2','PLN','530000000001','inq-pay-key','NCI-PAY','success',
              300000,2750,302750,300950,304750,?,?,?)""",
            (expires,now,now)
        )
        self.db.execute("UPDATE wallets SET balance=500000 WHERE user_id='u1'")
        txid='postpaid-tx'
        txref='NCP-POSTPAID-01'
        idem='POSTPAID_inqpay'
        for attempt in range(2):
            self.db.execute(
                """UPDATE wallets SET balance=balance-?,updated_at=? WHERE user_id='u1' AND balance>=?
                   AND EXISTS(SELECT 1 FROM postpaid_inquiries WHERE id='inq-pay' AND status='success' AND paid_transaction_id IS NULL AND expires_at>?)
                   AND NOT EXISTS(SELECT 1 FROM transactions WHERE idempotency_key=?)""",
                (304750,now,304750,now,idem)
            )
            self.db.execute(
                """INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at,idempotency_key,provider_mode)
                   SELECT ?, 'u1','p2',?,'530000000001',300950,304750,3800,'pending',?,?,?,'development' WHERE changes()=1""",
                (txid,txref,now,now,idem)
            )
            self.db.execute(
                """INSERT INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at)
                   SELECT ?, 'u1',-304750,'debit','transaction_purchase',?,'postpaid payment',? WHERE changes()=1""",
                ('ledger-'+str(attempt),txid,now)
            )
            self.db.execute(
                """UPDATE postpaid_inquiries SET status='paid',paid_transaction_id=?,updated_at=?
                   WHERE id='inq-pay' AND status='success' AND paid_transaction_id IS NULL AND expires_at>? AND changes()=1""",
                (txid,now,now)
            )
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],195250)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM transactions WHERE idempotency_key=?",(idem,)).fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM wallet_ledger WHERE reference_type='transaction_purchase' AND reference_id=?",(txid,)).fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT status,paid_transaction_id FROM postpaid_inquiries WHERE id='inq-pay'").fetchone(),('paid',txid))


    def test_member_notification_read_state_is_separate_from_delivery_status(self):
        now='2026-11-23T02:00:00.000Z'
        self.db.execute(
            "INSERT INTO notifications(id,user_id,title,message,channel,status,created_at) VALUES('n1','u1','Transaksi berhasil','Pesanan selesai','in_app','queued',?)",
            (now,)
        )
        self.db.execute("UPDATE notifications SET read_at=? WHERE id='n1' AND user_id='u1' AND read_at IS NULL",(now,))
        row=self.db.execute("SELECT status,read_at FROM notifications WHERE id='n1'").fetchone()
        self.assertEqual(row,('queued',now))


    def _insert_cashier_sale(self, sale_id, payment_method='member_wallet', member_id='u1', status='queued'):
        now='2026-11-24T00:00:00.000Z'
        quote_id='quote-'+sale_id
        self.db.execute(
            """INSERT INTO cashier_quotes(
              id,cashier_admin_id,product_id,destination,selling_price,cost_price,
              payment_method,member_id,status,expires_at,created_at,consumed_at
            ) VALUES(?,?,?,'08123456789',10000,9000,?,?, 'consumed',?,?,?)""",
            (quote_id,'admin','p1',payment_method,member_id,now,now,now)
        )
        self.db.execute(
            """INSERT INTO cashier_sales(
              id,cashier_admin_id,quote_id,product_id,destination,payment_method,member_id,
              selling_price,cost_price,profit,cash_received,change_amount,status,provider_ref,
              idempotency_key,created_at,updated_at
            ) VALUES(?,?,?,'p1','08123456789',?,?,10000,9000,1000,NULL,0,?,?,?, ?,?)""",
            (sale_id,'admin',quote_id,payment_method,member_id,status,'provider-'+sale_id,
             'idem-'+sale_id,now,now)
        )
        self.db.commit()

    def _apply_cashier_member_refund(self, sale_id, now):
        # Mirrors the guarded D1 batch in cashier-sale-settlement-db.ts.
        results = []
        results.append(self.db.execute("""
            UPDATE cashier_sales SET status='failed',provider_message='confirmed failed',updated_at=?
            WHERE id=? AND payment_method='member_wallet' AND member_id IS NOT NULL
              AND status IN ('created','queued','pending','unknown')
              AND EXISTS(SELECT 1 FROM wallets w WHERE w.user_id=cashier_sales.member_id)
        """, (now,sale_id)))
        results.append(self.db.execute("""
            UPDATE wallets SET balance=balance+10000,updated_at=?
            WHERE user_id=(SELECT member_id FROM cashier_sales
              WHERE id=? AND status='failed' AND updated_at=?)
              AND changes()=1
        """, (now,sale_id,now)))
        results.append(self.db.execute("""
            INSERT INTO wallet_ledger(
              id,user_id,amount,direction,reference_type,reference_id,description,created_at
            )
            SELECT ?,s.member_id,s.selling_price,'credit','cashier_sale_refund',s.id,
              'Cashier sale refund',?
            FROM cashier_sales s
            WHERE s.id=? AND s.status='failed' AND s.updated_at=? AND changes()=1
        """, ('refund-'+sale_id,now,sale_id,now)))
        return tuple(result.rowcount for result in results)

    def test_cashier_member_wallet_failure_refunds_exactly_once(self):
        self._insert_cashier_sale('sale-refund-once')
        now='2026-11-24T00:01:00.000Z'
        self.assertEqual(self._apply_cashier_member_refund('sale-refund-once',now),(1,1,1))
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],60000)
        self.assertEqual(self.db.execute(
            "SELECT COUNT(*) FROM wallet_ledger WHERE reference_type='cashier_sale_refund' AND reference_id='sale-refund-once'"
        ).fetchone()[0],1)
        # A duplicate provider failure callback cannot credit the wallet again.
        self.assertEqual(self._apply_cashier_member_refund('sale-refund-once',now),(0,0,0))
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],60000)
        self.assertEqual(self.db.execute(
            "SELECT COUNT(*) FROM wallet_ledger WHERE reference_type='cashier_sale_refund' AND reference_id='sale-refund-once'"
        ).fetchone()[0],1)

    def test_cashier_pending_or_unknown_never_refunds_member_wallet(self):
        for status in ('pending','unknown'):
            sale_id='sale-'+status
            self._insert_cashier_sale(sale_id,status='queued')
            now='2026-11-24T00:02:00.000Z'
            self.db.execute(
                "UPDATE cashier_sales SET status=?,updated_at=? WHERE id=? AND status IN ('created','queued','pending','unknown')",
                (status,now,sale_id)
            )
            self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],50000)
            self.assertEqual(self.db.execute(
                "SELECT COUNT(*) FROM wallet_ledger WHERE reference_type='cashier_sale_refund' AND reference_id=?",
                (sale_id,)
            ).fetchone()[0],0)

    def test_cashier_cash_failure_does_not_credit_member_wallet(self):
        self._insert_cashier_sale('sale-cash-fail',payment_method='cash',member_id=None)
        now='2026-11-24T00:03:00.000Z'
        self.db.execute("""
            UPDATE cashier_sales SET status='failed',provider_message='confirmed failed',updated_at=?
            WHERE id='sale-cash-fail' AND status IN ('created','queued','pending','unknown')
        """,(now,))
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],50000)
        self.assertEqual(self.db.execute(
            "SELECT COUNT(*) FROM wallet_ledger WHERE reference_type='cashier_sale_refund' AND reference_id='sale-cash-fail'"
        ).fetchone()[0],0)

    def test_cashier_terminal_success_cannot_be_reversed_into_refund(self):
        self._insert_cashier_sale('sale-success-terminal',status='success')
        now='2026-11-24T00:04:00.000Z'
        self.assertEqual(self._apply_cashier_member_refund('sale-success-terminal',now),(0,0,0))
        self.assertEqual(self.db.execute("SELECT status FROM cashier_sales WHERE id='sale-success-terminal'").fetchone()[0],'success')
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u1'").fetchone()[0],50000)


    def _insert_cashier_shift(self, shift_id, opening_cash=20000, status='open'):
        now='2026-11-25T00:00:00.000Z'
        self.db.execute(
            """INSERT INTO cashier_shifts(
              id,cashier_admin_id,opening_cash,status,opened_at,created_at,updated_at
            ) VALUES(?,'admin',?,?,?, ?,?)""",
            (shift_id,opening_cash,status,now,now,now)
        )

    def test_cashier_role_gets_shift_permission_without_admin_report_access(self):
        permissions=[row[0] for row in self.db.execute("""
            SELECT p.code FROM permissions p
            JOIN role_permissions rp ON rp.permission_id=p.id
            WHERE rp.role_id='role-cashier'
        """).fetchall()]
        self.assertIn('cashier.shift.manage',permissions)
        self.assertNotIn('cashier.reports.all',permissions)
        self.assertNotIn('cashiers.manage',permissions)

    def test_cashier_cannot_open_two_active_shifts(self):
        self._insert_cashier_shift('shift-one')
        with self.assertRaises(sqlite3.IntegrityError):
            self._insert_cashier_shift('shift-two')
        self.assertEqual(self.db.execute(
            "SELECT COUNT(*) FROM cashier_shifts WHERE cashier_admin_id='admin' AND status='open'"
        ).fetchone()[0],1)

    def test_cashier_shift_expected_cash_counts_only_successful_cash_sales(self):
        self._insert_cashier_shift('shift-cash')
        self._insert_cashier_sale('shift-cash-success',payment_method='cash',member_id=None,status='success')
        self.db.execute("UPDATE cashier_sales SET shift_id='shift-cash',cash_received=15000,change_amount=5000 WHERE id='shift-cash-success'")
        self._insert_cashier_sale('shift-wallet-success',payment_method='member_wallet',member_id='u1',status='success')
        self.db.execute("UPDATE cashier_sales SET shift_id='shift-cash' WHERE id='shift-wallet-success'")
        self._insert_cashier_sale('shift-cash-pending',payment_method='cash',member_id=None,status='pending')
        self.db.execute("UPDATE cashier_sales SET shift_id='shift-cash' WHERE id='shift-cash-pending'")
        expected=20000+self.db.execute(
            "SELECT COALESCE(SUM(selling_price),0) FROM cashier_sales WHERE shift_id='shift-cash' AND payment_method='cash' AND status='success'"
        ).fetchone()[0]
        self.assertEqual(expected,30000)
        now='2026-11-25T01:00:00.000Z'
        closing_cash=29500
        self.db.execute("""
            UPDATE cashier_shifts
            SET closing_cash=?,
              expected_cash=opening_cash+COALESCE((
                SELECT SUM(s.selling_price) FROM cashier_sales s
                WHERE s.shift_id=cashier_shifts.id AND s.payment_method='cash' AND s.status='success'
              ),0),
              cash_difference=?-(opening_cash+COALESCE((
                SELECT SUM(s.selling_price) FROM cashier_sales s
                WHERE s.shift_id=cashier_shifts.id AND s.payment_method='cash' AND s.status='success'
              ),0)),
              status='closed',closed_at=?,updated_at=?
            WHERE id='shift-cash' AND status='open'
        """,(closing_cash,closing_cash,now,now))
        row=self.db.execute("SELECT status,expected_cash,closing_cash,cash_difference FROM cashier_shifts WHERE id='shift-cash'").fetchone()
        self.assertEqual(row,('closed',30000,29500,-500))

    def test_cashier_shift_cannot_close_with_unresolved_sales(self):
        self._insert_cashier_shift('shift-unresolved')
        self._insert_cashier_sale('sale-unresolved',payment_method='cash',member_id=None,status='pending')
        self.db.execute("UPDATE cashier_sales SET shift_id='shift-unresolved' WHERE id='sale-unresolved'")
        now='2026-11-25T01:00:00.000Z'
        result=self.db.execute("""
            UPDATE cashier_shifts
            SET closing_cash=20000,expected_cash=20000,cash_difference=0,
                status='closed',closed_at=?,updated_at=?
            WHERE id='shift-unresolved' AND status='open'
              AND NOT EXISTS(
                SELECT 1 FROM cashier_sales s
                WHERE s.shift_id=cashier_shifts.id AND s.status IN ('created','queued','pending','unknown')
              )
        """,(now,now))
        self.assertEqual(result.rowcount,0)
        self.assertEqual(self.db.execute(
            "SELECT status FROM cashier_shifts WHERE id='shift-unresolved'"
        ).fetchone()[0],'open')

    def test_cashier_shift_close_is_idempotent(self):
        self._insert_cashier_shift('shift-close-once')
        now='2026-11-25T01:00:00.000Z'
        first=self.db.execute(
            "UPDATE cashier_shifts SET closing_cash=20000,expected_cash=20000,cash_difference=0,status='closed',closed_at=?,updated_at=? WHERE id='shift-close-once' AND status='open'",
            (now,now)
        )
        self.assertEqual(first.rowcount,1)
        replay=self.db.execute(
            "UPDATE cashier_shifts SET closing_cash=19000,expected_cash=20000,cash_difference=-1000,status='closed',closed_at=?,updated_at=? WHERE id='shift-close-once' AND status='open'",
            (now,now)
        )
        self.assertEqual(replay.rowcount,0)
        self.assertEqual(self.db.execute(
            "SELECT closing_cash,cash_difference FROM cashier_shifts WHERE id='shift-close-once'"
        ).fetchone(),(20000,0))

if __name__=='__main__': unittest.main(verbosity=2)
