import { useState } from 'react';
import { getLocalDate } from '@/lib/format';
import { AnalyticsTrend, useChartMotion } from './AnalyticsCharts';
import styles from './FinanceApp.module.scss';

type InvoiceAnalyticsRow = {
  currency: string;
  amount: number;
  paid_at: string | null;
  status: 'paid' | 'unpaid' | 'overdue' | 'draft' | 'cancelled';
};

const monthFormat = new Intl.DateTimeFormat('en-IN', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function summarizeInvoices(invoices: InvoiceAnalyticsRow[], currency: string) {
  const totals = { issued: 0, paid: 0, outstanding: 0, overdue: 0 };
  const payments = new Map<string, number>();

  for (const invoice of invoices) {
    if (invoice.currency !== currency || invoice.status === 'draft' || invoice.status === 'cancelled') continue;
    const cents = Math.round(Number(invoice.amount) * 100);
    totals.issued += cents;

    if (invoice.status === 'paid' && invoice.paid_at) {
      totals.paid += cents;
      const month = getLocalDate(new Date(invoice.paid_at)).slice(0, 7);
      payments.set(month, (payments.get(month) ?? 0) + cents);
    } else {
      totals.outstanding += cents;
      if (invoice.status === 'overdue') totals.overdue += cents;
    }
  }

  const trend = [...payments].sort(([a], [b]) => a.localeCompare(b)).map(([key, cents]) => ({
    key,
    label: monthFormat.format(new Date(key + '-01T00:00:00Z')),
    amount: cents / 100,
    expense: 0,
  }));

  return { totals, trend };
}

export default function InvoiceAnalytics({ invoices, preferredCurrency }: {
  invoices: InvoiceAnalyticsRow[];
  preferredCurrency: string;
}) {
  const [selection, setSelection] = useState('');
  const motion = useChartMotion();
  const currencies = [...new Set(invoices.map((invoice) => invoice.currency))].sort();
  const currency = [selection, preferredCurrency].find((value) => currencies.includes(value)) ?? currencies[0];
  const summary = currency ? summarizeInvoices(invoices, currency) : null;
  const format = currency ? new Intl.NumberFormat('en-IN', { style: 'currency', currency }) : null;

  return (
    <section className={styles.invoiceAnalytics} aria-label="Invoice analytics">
      <div className={styles.invoiceAnalyticsHeader}>
        <div>
          <h3>Invoice analytics</h3>
          <p className={styles.muted}>Based on matching invoices, excluding drafts and cancellations.</p>
        </div>
        {currencies.length > 1 && (
          <label>
            Analytics currency
            <select value={currency} onChange={(event) => setSelection(event.target.value)}>
              {currencies.map((code) => <option key={code}>{code}</option>)}
            </select>
          </label>
        )}
      </div>

      {summary && format ? (
        <>
          <dl className={styles.statsGrid} aria-label={currency + ' totals'}>
            {Object.entries({
              'Total issued': summary.totals.issued,
              Paid: summary.totals.paid,
              Outstanding: summary.totals.outstanding,
              Overdue: summary.totals.overdue,
            }).map(([label, cents]) => (
              <div className={styles.statCard} key={label}>
                <dt className={styles.statTop}>{label}</dt>
                <dd>{format.format(cents / 100)}</dd>
                {label === 'Overdue' && <small className={styles.muted}>Included in outstanding</small>}
              </div>
            ))}
          </dl>
          <h4>Monthly payments ({currency})</h4>
          {summary.trend.length > 0
            ? <AnalyticsTrend data={summary.trend} format={format} motion={motion} kind="payments" />
            : <p className={styles.muted}>No recorded payments for these invoices.</p>}
        </>
      ) : <p className={styles.muted}>No matching invoices to summarize.</p>}
    </section>
  );
}
