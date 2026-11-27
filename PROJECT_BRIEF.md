# PaisaPilot — Internal project brief

## Product intent
A lightweight, single-account-per-user personal finance web app. Each person registers and sees only their own manually entered financial records. It is a tracker/reminder tool, not a payment gateway, bank aggregator or financial adviser.

## Primary workflows
1. Sign up / sign in using email and password.
2. Record income or expense manually with amount, category, date and optional note.
3. Review totals and trends on dashboard and analytics.
4. Create bill / EMI reminders with due date, recurrence and lead time.
5. Receive optional email reminders on a daily scheduled check.
6. Export own transaction list as CSV.

## Navigation
Overview, Transactions, Bills & EMI, Analytics, Settings.

## Explicitly out of scope for v1
UPI/QR scan and payments, bank account linking, automatic bank transaction sync, SMS/WhatsApp, AI chatbot, investment advice, team accounts, shared workspaces, payment subscriptions, admin dashboard, budgets and complex accounting.

## Technical decisions
- Next.js App Router + React + TypeScript.
- SCSS Modules and global SCSS; CSS transitions only where useful; Recharts for charts.
- Supabase Auth + PostgreSQL.
- RLS is the security boundary. `transactions` and `bills` have `user_id`; every policy checks `auth.uid() = user_id` for SELECT/INSERT/UPDATE/DELETE.
- `reminder_logs` is server-managed and not accessible to normal authenticated clients.
- Service-role key only in server environment, used only by cron route.
- Resend for optional email delivery; Vercel Cron daily schedule.
- No database required for local app server itself, but a Supabase project is required to use authentication and persist per-user data.

## Security requirements
- Never trust a user ID supplied in a URL, query string or form to authorize data access.
- Keep database RLS enabled even if UI filters by current user.
- Never expose service-role key, Resend key or cron secret in client bundles or Git.
- Cron endpoint must reject requests without exact bearer secret.
- No storage of bank passwords, card numbers, CVVs or OTPs.
- Before production use, test isolation using two separate accounts and verify that account B cannot read, update or delete account A rows even when it knows a row UUID.

## Performance requirements
- Avoid heavy animation libraries; use small CSS transitions and chart animation.
- No large hero background images or autoplay media.
- Load charts only in the authenticated dashboard and keep the main shell responsive.
- Verify real LCP/FCP/CLS/INP after deployment; performance depends on hosting, data volume, fonts and device.

## Known v1 limitations
- Dashboard net balance = all recorded income minus all recorded expenses; it is not the actual bank balance.
- Currency setting changes formatting only and does not convert amounts.
- Bill recurrence is advanced by the daily reminder job; configure the optional server cron for that automation.
- Email delivery needs Resend sender/domain setup. SMS is not included.
- Transaction/bill editing, recurring transaction generation, password reset UI, MFA, budgets and account deletion are follow-up features.
