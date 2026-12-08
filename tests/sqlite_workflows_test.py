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
    def test_product_manual_price_preserves_margin_when_provider_cost_changes(self):
        now='2026-11-22T00:02:00.000Z'
        # Match the catalog sync rule: new selling price = new provider cost
        # plus the previous non-negative nominal margin.
        self.db.execute("UPDATE products SET cost_price=9500,selling_price=9500+MAX(0,selling_price-cost_price),updated_at=? WHERE provider_sku='SKU1'",(now,))
        row=self.db.execute("SELECT cost_price,selling_price FROM products WHERE provider_sku='SKU1'").fetchone()
        self.assertEqual(row,(9500,10500))
    def test_shared_manual_rule_preserves_each_product_margin_after_cost_change(self):
        now='2026-12-08T00:00:00.000Z'
        self.db.execute(
            "INSERT INTO products(id,provider_sku,name,category_id,cost_price,selling_price,pricing_mode,status,created_at,updated_at) VALUES('p2','SKU2','Data 5K','cat',5000,12000,'automatic','active',?,?)",
            (now,now)
        )
        self.db.execute(
            "INSERT INTO price_rules(id,scope,markup_type,markup_value,created_at,updated_at) VALUES('r1','default','manual',12000,?,?)",
            (now,now)
        )
        # Simulate the same initialization SQL used when a new rule is saved.
        self.db.execute(
            """INSERT OR IGNORE INTO price_rule_product_margins(rule_id,product_id,markup_amount,created_at,updated_at)
               SELECT 'r1',p.id,MAX(0,12000-p.cost_price),?,? FROM products p""",
            (now,now)
        )
        self.db.execute("UPDATE products SET cost_price=9500 WHERE id='p1'")
        self.db.execute("UPDATE products SET cost_price=6000 WHERE id='p2'")
        prices=self.db.execute(
            """SELECT p.id,p.cost_price + rpm.markup_amount
               FROM products p JOIN price_rule_product_margins rpm ON rpm.product_id=p.id
               WHERE rpm.rule_id='r1' ORDER BY p.id"""
        ).fetchall()
        self.assertEqual(prices,[('p1',12500),('p2',13000)])

    def test_member_override_keeps_its_margin_when_provider_cost_changes(self):
        now='2026-12-08T00:00:00.000Z'
        self.db.execute(
            "INSERT INTO user_prices(id,user_id,product_id,selling_price,created_at,updated_at) VALUES('up1','u1','p1',11000,?,?)",
            (now,now)
        )
        old_cost=9000
        new_cost=10500
        self.db.execute(
            """INSERT INTO user_price_product_margins(user_id,product_id,markup_amount,created_at,updated_at)
               SELECT up.user_id,up.product_id,MAX(0,up.selling_price-p.cost_price),?,?
               FROM user_prices up JOIN products p ON p.id=up.product_id
               WHERE up.selling_price>=p.cost_price""",
            (now,now)
        )
        self.db.execute(
            """UPDATE user_prices SET selling_price=?+COALESCE(
                 (SELECT upm.markup_amount FROM user_price_product_margins upm
                  WHERE upm.user_id=user_prices.user_id AND upm.product_id=user_prices.product_id),
                 MAX(0,user_prices.selling_price-?)),updated_at=?
               WHERE product_id=? AND (user_prices.selling_price>=? OR EXISTS(
                 SELECT 1 FROM user_price_product_margins upm
                 WHERE upm.user_id=user_prices.user_id AND upm.product_id=user_prices.product_id))""",
            (new_cost,old_cost,now,'p1',old_cost)
        )
        self.assertEqual(
            self.db.execute("SELECT selling_price FROM user_prices WHERE user_id='u1' AND product_id='p1'").fetchone()[0],
            12500
        )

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

    def test_admin_product_cost_edit_preserves_margin_and_member_override(self):
        now='2026-12-08T00:03:00.000Z'
        self.db.execute(
            "INSERT INTO user_prices(id,user_id,product_id,selling_price,created_at,updated_at) VALUES('up-admin','u1','p1',11000,?,?)",
            (now,now)
        )
        old_cost,old_selling,next_cost=9000,10000,10500
        next_selling=next_cost+max(0,old_selling-old_cost)
        self.db.execute(
            """INSERT INTO user_price_product_margins(user_id,product_id,markup_amount,created_at,updated_at)
               SELECT up.user_id,up.product_id,MAX(0,up.selling_price-p.cost_price),?,?
               FROM user_prices up JOIN products p ON p.id=up.product_id
               WHERE up.selling_price>=p.cost_price""",
            (now,now)
        )
        self.db.execute("UPDATE products SET cost_price=?,selling_price=?,updated_at=? WHERE id='p1'",(next_cost,next_selling,now))
        self.db.execute(
            """UPDATE user_prices SET selling_price=?+COALESCE(
                 (SELECT upm.markup_amount FROM user_price_product_margins upm
                  WHERE upm.user_id=user_prices.user_id AND upm.product_id=user_prices.product_id),
                 MAX(0,user_prices.selling_price-?)),updated_at=?
               WHERE product_id='p1' AND (user_prices.selling_price>=? OR EXISTS(
                 SELECT 1 FROM user_price_product_margins upm
                 WHERE upm.user_id=user_prices.user_id AND upm.product_id=user_prices.product_id))""",
            (next_cost,old_cost,now,old_cost)
        )
        self.assertEqual(self.db.execute("SELECT cost_price,selling_price FROM products WHERE id='p1'").fetchone(),(10500,11500))
        self.assertEqual(self.db.execute("SELECT selling_price FROM user_prices WHERE product_id='p1'").fetchone()[0],12500)

    def test_new_product_gets_matching_shared_manual_rule_margin_snapshots(self):
        now='2026-12-08T00:04:00.000Z'
        self.db.execute("INSERT INTO price_rules(id,scope,markup_type,markup_value,created_at,updated_at) VALUES('rule-default','default','manual',12000,?,?)",(now,now))
        self.db.execute("INSERT INTO price_rules(id,scope,scope_id,markup_type,markup_value,created_at,updated_at) VALUES('rule-category','category','cat','manual',15000,?,?)",(now,now))
        self.db.execute("INSERT INTO products(id,provider_sku,name,category_id,brand,cost_price,selling_price,pricing_mode,status,created_at,updated_at) VALUES('p-new','SKU-NEW','New product','cat','Telkomsel',7000,8000,'automatic','active',?,?)",(now,now))
        self.db.execute("""INSERT OR IGNORE INTO price_rule_product_margins(rule_id,product_id,markup_amount,created_at,updated_at)
            SELECT pr.id,'p-new',MAX(0,pr.markup_value-7000),?,? FROM price_rules pr
            WHERE pr.markup_type='manual' AND (pr.scope='level' OR (pr.scope='product' AND pr.scope_id='p-new')
            OR (pr.scope='category' AND pr.scope_id='cat') OR (pr.scope='brand' AND pr.scope_id='Telkomsel') OR pr.scope='default')""",(now,now))
        snapshots=self.db.execute("SELECT rule_id,markup_amount FROM price_rule_product_margins WHERE product_id='p-new' ORDER BY rule_id").fetchall()
        self.assertEqual(snapshots,[('rule-category',8000),('rule-default',5000)])

    def test_member_override_margin_survives_large_cost_increase_and_decrease(self):
        now='2026-12-08T00:05:00.000Z'
        self.db.execute(
            "INSERT INTO user_prices(id,user_id,product_id,selling_price,created_at,updated_at) VALUES('up-swing','u1','p1',11000,?,?)",
            (now,now)
        )
        self.db.execute(
            """INSERT OR IGNORE INTO user_price_product_margins(user_id,product_id,markup_amount,created_at,updated_at)
               SELECT up.user_id,up.product_id,MAX(0,up.selling_price-p.cost_price),?,?
               FROM user_prices up JOIN products p ON p.id=up.product_id""",
            (now,now)
        )
        self.assertEqual(
            self.db.execute("SELECT markup_amount FROM user_price_product_margins WHERE user_id='u1' AND product_id='p1'").fetchone()[0],
            2000
        )
        # Cost rises above the old selling price: preserve margin rather than lose it at break-even.
        self.db.execute(
            """UPDATE user_prices SET selling_price=13000+COALESCE(
                 (SELECT markup_amount FROM user_price_product_margins WHERE user_id=user_prices.user_id AND product_id=user_prices.product_id),
                 MAX(0,user_prices.selling_price-9000)),updated_at=? WHERE product_id='p1'""",
            (now,)
        )
        self.assertEqual(self.db.execute("SELECT selling_price FROM user_prices WHERE product_id='p1'").fetchone()[0],15000)
        # Later cost decrease restores the same original margin.
        self.db.execute(
            """UPDATE user_prices SET selling_price=10000+COALESCE(
                 (SELECT markup_amount FROM user_price_product_margins WHERE user_id=user_prices.user_id AND product_id=user_prices.product_id),
                 MAX(0,user_prices.selling_price-13000)),updated_at=? WHERE product_id='p1'""",
            (now,)
        )
        self.assertEqual(self.db.execute("SELECT selling_price FROM user_prices WHERE product_id='p1'").fetchone()[0],12000)

    def test_stale_below_cost_member_override_is_not_activated_by_cost_sync(self):
        now='2026-12-08T00:06:00.000Z'
        self.db.execute(
            "INSERT INTO user_prices(id,user_id,product_id,selling_price,created_at,updated_at) VALUES('up-stale','u1','p1',8500,?,?)",
            (now,now)
        )
        # Repeat the migration backfill statement: legacy prices below cost must not
        # receive a zero-margin snapshot that would turn them into a valid break-even override.
        self.db.execute(
            """INSERT OR IGNORE INTO user_price_product_margins(user_id,product_id,markup_amount,created_at,updated_at)
               SELECT up.user_id,up.product_id,MAX(0,up.selling_price-p.cost_price),?,?
               FROM user_prices up JOIN products p ON p.id=up.product_id
               WHERE up.selling_price>=p.cost_price""",
            (now,now)
        )
        self.assertIsNone(
            self.db.execute("SELECT markup_amount FROM user_price_product_margins WHERE user_id='u1' AND product_id='p1'").fetchone()
        )
        # Mirror the guarded catalog-sync update. The stale override remains stale,
        # so memberQuote/catalog must ignore it and use the current pricing rule instead.
        self.db.execute(
            """UPDATE user_prices SET selling_price=10500+COALESCE(
                 (SELECT upm.markup_amount FROM user_price_product_margins upm
                  WHERE upm.user_id=user_prices.user_id AND upm.product_id=user_prices.product_id),
                 MAX(0,user_prices.selling_price-9000)),updated_at=?
               WHERE product_id='p1' AND (user_prices.selling_price>=9000 OR EXISTS(
                 SELECT 1 FROM user_price_product_margins upm
                 WHERE upm.user_id=user_prices.user_id AND upm.product_id=user_prices.product_id))""",
            (now,)
        )
        self.assertEqual(
            self.db.execute("SELECT selling_price FROM user_prices WHERE user_id='u1' AND product_id='p1'").fetchone()[0],
            8500
        )

if __name__=='__main__': unittest.main(verbosity=2)
