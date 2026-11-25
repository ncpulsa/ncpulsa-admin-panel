-- Persist the member profit used when a postpaid inquiry is first quoted.
-- Also persist provider detail fields so Review Tagihan displays the same data returned by Cloudflare.
ALTER TABLE postpaid_inquiries ADD COLUMN member_profit INTEGER;
ALTER TABLE postpaid_inquiries ADD COLUMN provider_message TEXT;
ALTER TABLE postpaid_inquiries ADD COLUMN bill_period TEXT;
ALTER TABLE postpaid_inquiries ADD COLUMN tariff TEXT;
