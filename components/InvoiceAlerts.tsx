import { useEffect, useState } from 'react';
import { ArrowUpRight, FileText } from 'lucide-react';
import { getLocalDate, shortDate } from '@/lib/format';
import type { InvoiceBalanceFilter } from '@/lib/types';
import type { createClient } from '@/lib/supabase/client';
import styles from './FinanceApp.module.scss';

type Alert = {
  id: string;
  invoice_number: string;
  due_date: string;
  amount: number;
  currency: string;
};

type Props = {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  onViewInvoices: (balance: InvoiceBalanceFilter) => void;
  onViewInvoice: (invoiceId: string) => void;
};

const pageSize = 20;
const alertFilters = {
  all: { label: 'All alerts', empty: 'No overdue or upcoming unpaid invoices.' },
  overdue: { label: 'Overdue', empty: 'No overdue invoices.' },
  upcoming: { label: 'Due in 7 days', empty: 'No unpaid invoices due today or in the next 7 days.' },
} as const;
type AlertFilter = keyof typeof alertFilters;

export default function InvoiceAlerts({ supabase, userId, onViewInvoices, onViewInvoice }: Props) {
  const [filter, setFilter] = useState<AlertFilter>('all');
  const [retry, setRetry] = useState(0);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const today = getLocalDate();
  const nextWeek = new Date(today + 'T12:00:00');
  nextWeek.setDate(nextWeek.getDate() + 7);
  const lastDay = getLocalDate(nextWeek);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    function read(excludeDrafts: boolean, excludeCancelled = false) {
      let query = supabase.from('invoices')
        .select('id,invoice_number,due_date,amount,currency')
        .eq('user_id', userId)
        .is('paid_at', null);

      if (filter === 'overdue') query = query.lt('due_date', today);
      else query = query.lte('due_date', lastDay);
      if (filter === 'upcoming') query = query.gte('due_date', today);
      if (excludeDrafts) query = query.eq('is_draft', false);
      if (excludeCancelled) query = query.eq('is_cancelled', false);

      return query.order('due_date').order('id').limit(pageSize + 1).abortSignal(signal);
    }

    async function load() {
      setLoading(true);
      setLoadError(false);
      try {
        const lifecycle = await read(true, true);
        if (signal.aborted) return;
        const issued = ['42703', 'PGRST204'].includes(lifecycle.error?.code ?? '')
          ? await read(true) : lifecycle;
        if (signal.aborted) return;
        const { data, error } = ['42703', 'PGRST204'].includes(issued.error?.code ?? '')
          ? await read(false) : issued;
        if (signal.aborted) return;
        if (error) throw error;

        setHasMore((data?.length ?? 0) > pageSize);
        setAlerts(data?.slice(0, pageSize) ?? []);
      } catch {
        if (!signal.aborted) setLoadError(true);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [supabase, userId, filter, retry, today, lastDay]);

  function viewFilteredInvoices() {
    if (filter === 'overdue') {
      onViewInvoices({ status: 'overdue', currency: '' });
      return;
    }
    onViewInvoices({
      status: 'unpaid',
      currency: '',
      dueRange: { from: filter === 'upcoming' ? today : '', through: lastDay },
    });
  }

  return (
    <section className={styles.panel} aria-label="Invoice alerts">
      <div className={styles.panelHead}>
        <div>
          <h3>Invoice alerts</h3>
          <p>Overdue or due in the next 7 days</p>
        </div>
        <button type="button" className={styles.textBtn} onClick={viewFilteredInvoices}>
          View invoices <ArrowUpRight size={14} />
        </button>
      </div>

      <div className={styles.invoiceFilters}>
        <label>Show
          <select value={filter} onChange={(event) => {
            setLoading(true);
            setFilter(event.target.value as AlertFilter);
          }}>
            {Object.entries(alertFilters).map(([value, option]) => (
              <option key={value} value={value}>{option.label}</option>
            ))}
          </select>
        </label>
      </div>

      {loading && <p role="status">Loading invoice alerts…</p>}
      {!loading && loadError && (
        <>
          <p role="alert">Could not load invoice alerts.</p>
          <button type="button" className={styles.secondaryBtn} onClick={() => setRetry((current) => current + 1)}>
            Retry
          </button>
        </>
      )}
      {!loading && !loadError && alerts.length === 0 && (
        <p className={styles.muted}>{alertFilters[filter].empty}</p>
      )}
      {!loading && !loadError && alerts.length > 0 && (
        <ul className={styles.transactionList} style={{ listStyle: 'none', padding: 0 }}>
          {alerts.map((invoice) => (
            <li className={styles.billRow} key={invoice.id}>
              <span className={styles.billIcon}><FileText size={17} aria-hidden="true" /></span>
              <span className={styles.billInfo}>
                <button
                  type="button"
                  className={styles.invoiceAlertLink}
                  aria-label={'View invoice ' + invoice.invoice_number}
                  onClick={() => onViewInvoice(invoice.id)}
                >
                  {invoice.invoice_number}
                </button>
                <small>
                  {invoice.due_date === today ? 'Due today' : (
                    (invoice.due_date < today ? 'Overdue since ' : 'Due ') + shortDate(invoice.due_date)
                  )}
                </small>
              </span>
              <b>{new Intl.NumberFormat('en-IN', {
                style: 'currency',
                currency: invoice.currency,
                minimumFractionDigits: 2,
              }).format(invoice.amount)}</b>
            </li>
          ))}
        </ul>
      )}
      {!loading && !loadError && hasMore && <p className={styles.muted}>Showing the first 20. Select View invoices to see all matching invoices.</p>}
    </section>
  );
}
