-- Extend the one-time backfill to recognized Indonesian wallet brands beyond the initial five.
-- Existing product flags are only promoted to 1; manually gated products are never ungated.
UPDATE products
SET requires_identity_verification = 1
WHERE lower(replace(replace(replace(trim(COALESCE(brand,'')), ' ', ''), '-', ''), '_', '')) IN (
  'dana','ovo','gopay','shopeepay','linkaja',
  'isaku','sakuku','doku','astrapay','kaspro','netzme',
  'truemoney','paytren','jakonepay','motionpay','virgo',
  'ottocash','pospay','yup'
);
