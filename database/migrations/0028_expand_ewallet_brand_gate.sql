-- Extend the one-time backfill to recognized Indonesian wallet brands beyond the initial five.
-- Product-name token matching catches provider rows whose brand field is generic.
-- Existing product flags are only promoted to 1; manually gated products are never ungated.
UPDATE products
SET requires_identity_verification = 1
WHERE lower(replace(replace(replace(trim(COALESCE(brand,'')), ' ', ''), '-', ''), '_', '')) IN (
  'dana','ovo','gopay','shopeepay','linkaja',
  'isaku','sakuku','doku','astrapay','kaspro','netzme',
  'truemoney','paytren','jakonepay','motionpay','virgo',
  'ottocash','pospay','yup'
)
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% dana %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% ovo %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% gopay %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% shopeepay %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% linkaja %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% isaku %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% sakuku %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% doku %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% astrapay %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% kaspro %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% netzme %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% truemoney %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% paytren %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% jakone pay %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% motionpay %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% virgo %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% ottocash %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% pospay %'
OR lower(' ' || replace(replace(replace(trim(COALESCE(name,'')), '-', ' '), '_', ' '), '.', ' ') || ' ') LIKE '% yup %';
