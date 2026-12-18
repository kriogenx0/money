# Money

A personal Rocket Money-style app: connect Wells Fargo (or any bank) through Plaid, pull transactions with
`/transactions/sync`, and categorize your spending.

## What it does

- **Plaid Link** to connect checking and credit card accounts.
- **Webhook receiver** at `/api/plaid/webhook`. Signatures are verified with Plaid's `Plaid-Verification` JWT,
  and `SYNC_UPDATES_AVAILABLE` triggers a sync in the background.
- **`/transactions/sync`** with the cursor stored per bank connection, so nothing is processed twice.
  Pending transactions that post keep your manual category.
- **Categorization**, in this order:
  1. Your choice on a single transaction.
  2. Your merchant rules ("merchant contains *costco* → Groceries"), newest first.
  3. Plaid's `personal_finance_category`, mapped to friendly categories (see `src/lib/categories.ts`).
- Income, transfers, and credit card payments are marked "not spending" so paying the card from checking
  doesn't double count.
- **Recurring** page: subscriptions, bills, and paychecks, with the next expected date and the monthly cost.
  A pattern pass groups transactions by merchant and looks for a steady schedule (weekly to yearly).
  "Review with Claude" then sends each merchant's dates, amounts, and category (no account names or numbers)
  to Claude Opus 5.5, which confirms what's really recurring, drops habits like groceries and coffee,
  and gives each one a clean name. Claude's verdict wins; merchants it hasn't seen show as "Pattern".
- **Account filter** on the Spending page (`/?account=<account_id>`), which scopes the totals, category
  bars and transaction list to one account. Account names on the Accounts page and in the list link to it.
- **Essentials vs extras** (`/essentials`): every spending category is an essential (a need: rent, utilities,
  groceries, insurance) or an extra (a want: dining out, shopping, entertainment), with sensible defaults you can
  change on the Categories page. Click the tag on any transaction to move just that one. The page shows each
  month's needs vs wants, the difference, a 12-month trend, both groups by category, and top merchants.
- **Money in & out** (`/cashflow`): income vs spending each month, what's left over, what's left after essentials,
  and where income came from. Transfers and card payments count as neither.
- **Notification delay** stats on the Accounts page, to measure how long Plaid takes to report purchases.
- **Sample data** so the app is usable before Plaid keys are added.

## Running locally

```sh
cp .env.example .env.local   # fill in what you have; everything is optional locally
npm install
npm run dev                  # http://localhost:3000
npm test
```

In production, money.kriogenx.com sits behind the Home Cloud sign-in (Authelia, set up in
perfect-ink/home-cloud `vps/auth`) with `AUTH_MODE=proxy`: the app then requires the `Remote-User`
header Traefik adds after sign-in, and only `/api/plaid/webhook` and `/api/health` are open.

Without `AUTH_MODE=proxy` the app uses its own `APP_PASSWORD` login. Without `APP_PASSWORD` the app is open locally. In production it refuses to serve until a password is set.

In Plaid sandbox, connect "First Platypus Bank" (or any bank) with `user_good` / `pass_good`.
`user_transactions_dynamic` gives transactions that change over time and fire webhooks.

## Environment

| Variable | Purpose |
| --- | --- |
| `AUTH_MODE` | `proxy` to rely on the Home Cloud sign-in instead of the app's own password. |
| `SIGN_OUT_URL` | With `AUTH_MODE=proxy`, where "Sign out" goes (`https://auth.kriogenx.com/logout`). |
| `APP_PASSWORD` | Password for the app's own login, when not behind the shared sign-in. |
| `SESSION_SECRET` | Signs the login cookie. Any long random string. |
| `PLAID_CLIENT_ID`, `PLAID_SECRET` | From the Plaid dashboard. |
| `PLAID_ENV` | `sandbox` or `production`. |
| `PUBLIC_URL` | e.g. `https://money.kriogenx.com`; the webhook URL is built from it. |
| `DATA_DIR` | Folder for the SQLite database. `/data` in Docker. |
| `ANTHROPIC_API_KEY` | Optional, runtime. Turns on "Review with Claude" on the Recurring page. From console.anthropic.com. |

## Deploying

The `Dockerfile` builds a standalone Next.js server on port 3000 and keeps the SQLite database in `/data`.
Mount a persistent volume there. It is deployed with Coolify at https://money.kriogenx.com.

GitHub Actions builds the image, never the VPS. On the default branch, CI tests, pushes
`ghcr.io/kriogenx0/money/prod:sha-<commit>` (and `latest`), sets the Coolify app's build-time `IMAGE_TAG`
to that tag and deploys. Coolify builds `deploy/Dockerfile.coolify`, which only pulls the image (Auto Deploy
is off). The deploy needs the `COOLIFY_API_TOKEN` repo secret; without it the image is pushed and the deploy
is skipped. To roll back, set `IMAGE_TAG` in Coolify to an older `sha-<commit>` and redeploy.

Changing a webhook URL only affects banks connected afterwards; existing connections keep the URL they were
created with.
