# NcPulsa staging D1 setup

This setup is deliberately separate from production. It does not create, deploy, or modify the production Worker or production D1 database.

## 1. Create a dedicated Cloudflare D1 database

In the Cloudflare dashboard, create a new D1 database named exactly:

`ncpulsa-db-staging`

Copy its database UUID. Do not reuse the production database UUID
`f5d03cc0-3af6-4374-901f-2648d7529d3b`.

## 2. Configure the GitHub staging environment

In repository Settings -> Environments, create an environment named `staging`.

Add these environment secrets:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token scoped to the account and D1 permissions needed to apply migrations.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID.

Add this environment variable:

- `STAGING_D1_DATABASE_ID`: the UUID of `ncpulsa-db-staging`.

Do not put production secrets or the production D1 ID in these settings.

## 3. Run the staging migration

After PR #18 is approved and merged into `main`, open Actions -> NcPulsa staging D1 migration -> Run workflow. GitHub requires a `workflow_dispatch` workflow to exist on the default branch before it can be manually dispatched. The workflow job is deliberately restricted to `main` and still targets staging D1 only.

The workflow:
- Runs only when manually dispatched from `main` after the workflow has reached the default branch.
- Fails closed if any staging setting is missing.
- Explicitly rejects the production D1 UUID.
- Uses a staging-only Wrangler config with database name `ncpulsa-db-staging`.
- Applies the repository migrations to staging only.

This workflow does **not** deploy a Worker, Pages site, or APK.

## 4. Next integration-test stage

After staging migrations pass, configure a separate Worker named `ncpulsa-api-staging` with a separate staging D1 binding and staging-only secrets/provider credentials. Point a staging member APK build at that Worker and test login, WhatsApp CS, KYC status/submit, product catalog, transactions, deposits, notifications, and Live Chat.

Do not promote the change or apply migration 0031 to production until staging integration tests pass and the production rollout is explicitly approved.
