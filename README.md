# PaisaPilot

PaisaPilot is a business finance workspace built with Next.js and Supabase. It tracks customers, invoices, manually entered transactions, and bill reminders. The dashboard includes invoice balances, payment alerts, analytics, printable invoices, CSV exports, and editable invoice email drafts.

## Local setup

1. Install Node.js 20.9 or newer and run `npm ci`.
2. For a new Supabase project, run the SQL files in Supabase SQL Editor in this order.

   1. `supabase/schema.sql`
   2. `supabase/customers.sql`
   3. `supabase/invoices.sql`
   4. `supabase/email_templates.sql`

   On an existing database, rerun the updated `supabase/customers.sql` to enable optional contact person, billing address, and internal notes. The additive columns preserve existing customers and their owner-based access rules.

   On an existing PaisaPilot database with the Customers and Invoices tables, rerun the updated `supabase/invoices.sql` to enable invoice line items, fixed discounts, issue dates, notes, payment instructions, draft issuance, and cancellation of issued unpaid invoices. The script updates grants and policies without removing invoice records.

3. Copy `.env.example` to `.env.local` and set the Supabase project URL, public key, and app URL.

   ```dotenv
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLIC_KEY
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   ```

4. Run `npm run dev` and open [PaisaPilot](http://localhost:3000). Configure the Supabase Auth Site URL and allowed redirect URLs for the origin you use to sign in.

Use `npm run lint` for the TypeScript check. Run `npm run build` for the production build and `npm start` to serve it.

## Account security

Profile / Settings supports requesting an email change and updating the current password through Supabase Auth. In the Supabase email provider settings, keep Secure email change enabled and enable Require current password when changing password. Test old and new email confirmation and password reauthentication with a disposable account before release.

Account deletion is off by default. In a disposable Supabase project with the checked-in schema, test with two accounts before setting the server-only ENABLE_ACCOUNT_DELETION flag to true. Verify that the correct owner's records cascade and the other account is unaffected. The app currently has no Supabase Storage uploads. Review deletion behavior again before introducing storage or shared data.

## Optional email delivery

Invoice drafts can be previewed and copied without an email provider. Direct invoice sending uses the server-only `BREVO_API_KEY` and `INVOICE_FROM_EMAIL` variables. Configure a Brevo-authorized From address. Replies go to the signed-in user's verified signup email.

Scheduled bill reminders use a separate Resend integration. The existing daily schedule in `vercel.json` invokes `GET /api/reminders`. To enable that job, set the server-only `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, and `REMINDER_FROM_EMAIL`. For a deployment with scheduled reminders disabled, omit the cron entry from that deployment's configuration.

## Deployment

Deploy the app from a repository or project connected to your hosting account. Set the three core environment variables on the host, using the public deployment origin for `NEXT_PUBLIC_APP_URL`. Add that origin to Supabase Auth and verify sign-in and the dashboard on the deployed site. Keep `.env.local`, provider keys, and the Supabase service-role key out of source control.

Database policies scope dashboard records to the signed-in account. Payment status and dates record manually reported payments.

## Release verification

- Run TypeScript and production build checks using the commands above. On the hosted preview, verify sign-in, browser Back and Forward, and a protected section link opened while signed out.
- With two disposable accounts, verify each account can manage its own data and cannot access the other account's customer, invoice, transaction, or bill. Verify a workspace export contains only the signed-in account's records.
- Use an issued unpaid test invoice to verify cancellation, the Cancelled filter, printable status, CSV export, and exclusion from open balances, Analytics, and Alerts. Confirm a paid or draft invoice cannot be cancelled.
- Test account changes and deletion on a disposable account. Keep the deletion flag disabled until its cascade and account-isolation checks pass.
- On the hosted preview, measure landing and dashboard performance on mobile and desktop, including LCP. Record the results before release.
- Public operator and support/privacy contact details and Brevo sending are deferred. Review remaining product requirements in REQUIREMENTS_AUDIT.md.
