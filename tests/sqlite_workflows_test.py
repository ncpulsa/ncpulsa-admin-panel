"""Local SQL invariants test. Uses Python stdlib SQLite; does not emulate Cloudflare Workers."""
import pathlib, sqlite3, unittest
from datetime import datetime, timedelta, timezone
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


    def test_product_delete_protects_postpaid_inquiry_references(self):
        now='2026-11-22T00:10:00.000Z'
        self.db.execute(
            "INSERT INTO postpaid_inquiries(id,user_id,product_id,provider_sku,destination,idempotency_key,inquiry_ref,status,created_at,updated_at) VALUES('inq-product','u1','p1','SKU1','123456','idem-inq','ref-inq','success',?,?)",
            (now,now)
        )
        protected = self.db.execute(
            "SELECT COUNT(*) FROM products p WHERE EXISTS(SELECT 1 FROM transactions t WHERE t.product_id=p.id) OR EXISTS(SELECT 1 FROM postpaid_inquiries pi WHERE pi.product_id=p.id)"
        ).fetchone()[0]
        self.assertEqual(protected,1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM products WHERE id='p1'").fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM postpaid_inquiries WHERE id='inq-product'").fetchone()[0],1)

    def test_retention_excludes_transactions_referenced_by_paid_inquiry(self):
        now='2026-11-22T00:10:00.000Z'
        old='2026-07-01T00:00:00.000Z'
        self.db.execute(
            "INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at) VALUES('tx-retain','u1','p1','ref-retain','08123456789',9000,10000,1000,'success',?,?)",
            (old,old)
        )
        self.db.execute(
            "INSERT INTO postpaid_inquiries(id,user_id,product_id,provider_sku,destination,idempotency_key,inquiry_ref,status,paid_transaction_id,created_at,updated_at) VALUES('inq-retain','u1','p1','SKU1','123456','idem-retain','ref-retain-inq','paid','tx-retain',?,?)",
            (now,now)
        )
        expired = self.db.execute(
            """SELECT id FROM transactions t WHERE status IN ('success','failed')
               AND datetime(created_at)<datetime(?)
               AND NOT EXISTS(SELECT 1 FROM postpaid_inquiries pi WHERE pi.paid_transaction_id=t.id)
               ORDER BY datetime(created_at) LIMIT 500""",
            ('2026-10-01T00:00:00.000Z',)
        ).fetchall()
        self.assertEqual(expired,[])
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM transactions WHERE id='tx-retain'").fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT paid_transaction_id FROM postpaid_inquiries WHERE id='inq-retain'").fetchone()[0],'tx-retain')


    def test_fixed_referral_commission_requires_success_and_minimum_purchase(self):
        now='2026-12-12T00:03:00.000Z'
        self.db.execute(
            "INSERT INTO provider_settings(id,provider,mode,config_json,updated_at) VALUES(?,?,?,?,?)",
            ('referral-commission-fixed-amounts','referral_commission','fixed_amounts','{"user":1000,"agen":2000,"reseller":3000}',now)
        )
        for txid, price in [('tx-referral-ok',5000),('tx-referral-small',4999)]:
            self.db.execute(
                "INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                (txid,'u1','p1','ref-'+txid,'08123456789',price-1000,price,1000,'success',now,now)
            )
            self.db.execute(
                "INSERT INTO transaction_status_history(id,transaction_id,old_status,new_status,source,note,created_at) VALUES(?,?,'pending','success','digiflazz_webhook','test',?)",
                ('history-'+txid,txid,now)
            )
        sql = """INSERT OR IGNORE INTO commissions(id,user_id,transaction_id,amount,status,created_at)
                 SELECT ?,u.upline_id,t.id,?,'approved',? FROM transactions t JOIN users u ON u.id=t.user_id
                 WHERE t.id=? AND t.status='success' AND t.selling_price>=? AND u.upline_id IS NOT NULL
                   AND ? > 0 AND EXISTS(SELECT 1 FROM transaction_status_history h
                     WHERE h.transaction_id=t.id AND h.new_status='success' AND h.created_at=?)"""
        self.db.execute(sql,('commission-ok',2000,now,'tx-referral-ok',5000,2000,now))
        self.db.execute(sql,('commission-duplicate',2000,now,'tx-referral-ok',5000,2000,now))
        self.db.execute(sql,('commission-small',2000,now,'tx-referral-small',5000,2000,now))
        self.assertEqual(self.db.execute("SELECT amount FROM commissions WHERE transaction_id='tx-referral-ok'").fetchone()[0],2000)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM commissions WHERE transaction_id='tx-referral-ok'").fetchone()[0],1)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM commissions WHERE transaction_id='tx-referral-small'").fetchone()[0],0)

    def test_referral_wallet_exchange_minimum_repeated_and_idempotent(self):
        now='2026-12-12T00:04:00.000Z'
        self.db.execute("INSERT INTO wallets(id,user_id,balance,updated_at) VALUES('wallet-u2','u2',1000,?)",(now,))
        self.db.execute(
            "INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at) VALUES('tx-commission-u2','u1','p1','ref-commission-u2','08123456789',9000,10000,1000,'success',?,?)",
            (now,now)
        )
        self.db.execute(
            "INSERT INTO commissions(id,user_id,transaction_id,amount,status,created_at) VALUES('commission-u2','u2','tx-commission-u2',1500,'approved',?)",
            (now,)
        )
        # Legacy manual requests remain archived and must not reduce the new referral balance.
        self.db.execute(
            "INSERT INTO commission_withdrawals(id,user_id,amount,status,created_at) VALUES('legacy-pending','u2',700,'pending',?)",
            (now,)
        )
        self.db.execute(
            "INSERT INTO commission_withdrawals(id,user_id,amount,status,created_at) VALUES('legacy-approved','u2',200,'approved',?)",
            (now,)
        )
        insert_exchange = """INSERT OR IGNORE INTO commission_withdrawals(id,user_id,amount,status,created_at,reviewed_at)
          SELECT ?,?,?, 'paid',?,? WHERE ? <=
            (SELECT COALESCE(SUM(amount),0) FROM commissions WHERE user_id=? AND status='approved') -
            (SELECT COALESCE(SUM(w.amount),0) FROM commission_withdrawals w
              WHERE w.user_id=? AND w.status='paid'
              AND EXISTS(SELECT 1 FROM wallet_ledger wl WHERE wl.reference_type='commission_exchange' AND wl.reference_id=w.id))
          AND ? >= 500 AND EXISTS(SELECT 1 FROM wallets WHERE user_id=?)"""
        def exchange(request_id, amount):
            self.db.execute(insert_exchange,(request_id,'u2',amount,now,now,amount,'u2','u2',amount,'u2'))
            self.db.execute("UPDATE wallets SET balance=balance+?,updated_at=? WHERE user_id=? AND changes()=1",(amount,now,'u2'))
            self.db.execute(
                """INSERT OR IGNORE INTO wallet_ledger(id,user_id,amount,direction,reference_type,reference_id,description,created_at)
                   SELECT ?,?,?,'credit','commission_exchange',?,'Penukaran komisi referral ke saldo utama',? WHERE changes()=1""",
                ('ledger-'+request_id,'u2',amount,request_id,now)
            )
        first_id='11111111-1111-4111-8111-111111111111'
        second_id='22222222-2222-4222-8222-222222222222'
        exchange(first_id,500)
        exchange(first_id,500)  # Retry with the same request ID must not credit twice.
        exchange(second_id,500) # A second, separate exchange is allowed.
        exchange('33333333-3333-4333-8333-333333333333',501) # Insufficient remaining commission.
        exchange('44444444-4444-4444-8444-444444444444',499) # Below the minimum exchange.
        self.assertEqual(self.db.execute("SELECT balance FROM wallets WHERE user_id='u2'").fetchone()[0],2000)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM commission_withdrawals WHERE user_id='u2' AND status='paid'").fetchone()[0],2)
        self.assertEqual(self.db.execute("SELECT COUNT(*) FROM wallet_ledger WHERE reference_type='commission_exchange'").fetchone()[0],2)
        self.assertEqual(self.db.execute(
            "SELECT COALESCE(SUM(amount),0) FROM commissions WHERE user_id='u2' AND status='approved'"
        ).fetchone()[0] - self.db.execute(
            """SELECT COALESCE(SUM(w.amount),0) FROM commission_withdrawals w
               WHERE w.user_id='u2' AND w.status='paid'
               AND EXISTS(SELECT 1 FROM wallet_ledger wl WHERE wl.reference_type='commission_exchange' AND wl.reference_id=w.id)"""
        ).fetchone()[0],500)
        self.assertEqual(self.db.execute(
            "SELECT COUNT(*) FROM commission_withdrawals WHERE user_id='u2' AND id LIKE 'legacy-%'"
        ).fetchone()[0],2)

    def test_dashboard_counts_only_live_pending_deposits(self):
        now = datetime.now(timezone.utc)
        now_text = now.isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        old_created = (now - timedelta(days=31)).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        recent_created = (now - timedelta(hours=1)).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        expired_created = (now - timedelta(days=2)).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        future_expiry = (now + timedelta(hours=1)).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        past_expiry = (now - timedelta(hours=1)).isoformat(timespec='milliseconds').replace('+00:00', 'Z')
        rows = [
            ('dep-live-old', 'u1', 5000, 'bank_transfer', 'pending', old_created, old_created, future_expiry),
            ('dep-live-default-expiry', 'u1', 6000, 'bank_transfer', 'pending', recent_created, recent_created, None),
            ('dep-expired-pending', 'u1', 7000, 'bank_transfer', 'pending', expired_created, expired_created, past_expiry),
            ('dep-approved', 'u1', 8000, 'bank_transfer', 'approved', recent_created, recent_created, future_expiry),
            ('dep-rejected', 'u1', 9000, 'bank_transfer', 'rejected', recent_created, recent_created, future_expiry),
        ]
        self.db.executemany(
            "INSERT INTO deposits(id,user_id,amount,method,status,created_at,updated_at,expires_at) VALUES(?,?,?,?,?,?,?,?)",
            rows
        )
        pending = self.db.execute(
            """SELECT COUNT(*) FROM deposits
               WHERE status='pending'
                 AND julianday(COALESCE(expires_at,datetime(created_at,'+24 hours'))) > julianday(?)""",
            (now_text,)
        ).fetchone()[0]
        self.assertEqual(pending, 2)

    def test_reporting_date_ranges_preserve_utc_day_boundaries_and_use_indexes(self):
        start = '2026-12-20T00:00:00.000Z'
        end = '2026-12-20T23:59:59.999Z'
        rows = [
            ('tx-before-range', '2026-12-19T23:59:59.999Z'),
            ('tx-at-range-start', start),
            ('tx-at-range-end', end),
            ('tx-after-range', '2026-12-21T00:00:00.000Z'),
        ]
        for txid, created_at in rows:
            self.db.execute(
                "INSERT INTO transactions(id,user_id,product_id,provider_ref,destination,cost_price,selling_price,profit,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
                (txid, 'u1', 'p1', 'ref-' + txid, '08123456789', 9000, 10000, 1000, 'success', created_at, created_at)
            )
        legacy = self.db.execute(
            "SELECT id FROM transactions WHERE date(created_at) BETWEEN date(?) AND date(?) ORDER BY id",
            ('2026-12-20', '2026-12-20')
        ).fetchall()
        optimized = self.db.execute(
            "SELECT id FROM transactions WHERE created_at>=? AND created_at<=? ORDER BY id",
            (start, end)
        ).fetchall()
        self.assertEqual(optimized, legacy)
        self.assertEqual([row[0] for row in optimized], ['tx-at-range-end', 'tx-at-range-start'])

        for table, index_name in [
            ('transactions', 'idx_transactions_created_at'),
            ('deposits', 'idx_deposits_created_at'),
            ('commissions', 'idx_commissions_created_at'),
        ]:
            plan = self.db.execute(
                f"EXPLAIN QUERY PLAN SELECT created_at FROM {table} WHERE created_at>=? AND created_at<=?",
                (start, end)
            ).fetchall()
            details = ' '.join(str(row[3]) for row in plan)
            self.assertIn(index_name, details, f"{table} date range should use {index_name}: {details}")

if __name__=='__main__': unittest.main(verbosity=2)
