import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { getLocalDate } from '@/lib/format';
import type { InvoiceBalanceFilter } from '@/lib/types';
import type { createClient } from '@/lib/supabase/client';
import styles from './FinanceApp.module.scss';

type Props = {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  onViewInvoices: () => void;
  onViewBalance: (filter: InvoiceBalanceFilter) => void;
};
type InvoiceBalanceRow = { id: string; amount: number; currency: string; due_date: string };
type Totals = { unpaid: number; overdue: number };

const pageSize = 250;

export default function InvoiceOverview({ supabase, userId, onViewInvoices, onViewBalance }: Props) {
  const [summary, setSummary] = useState<Map<string, Totals> | null>(null);
  const [failed, setFailed] = useState(false);
  const today = getLocalDate();

  useEffect(() => {
    let active = true;
    async function load() {
      setFailed(false);
      setSummary(null);
      const totals = new Map<string, Totals>();
      let cursor: string | null = null;

      let supportsDrafts = true;
      let supportsCancellation = true;
      while (active) {
        const read = () => {
          let query = supabase.from('invoices')
            .select('id,amount,currency,due_date')
            .eq('user_id', userId)
            .is('paid_at', null)
            .order('id')
            .limit(pageSize);
          if (supportsDrafts) query = query.eq('is_draft', false);
          if (supportsCancellation) query = query.eq('is_cancelled', false);
          return cursor ? query.gt('id', cursor) : query;
        };
        let result = await read();
        if (supportsCancellation && ['42703', 'PGRST204'].includes(result.error?.code ?? '')) {
          supportsCancellation = false;
          result = await read();
        }
        if (supportsDrafts && ['42703', 'PGRST204'].includes(result.error?.code ?? '')) {
          supportsDrafts = false;
          result = await read();
        }
        const { data, error }: { data: InvoiceBalanceRow[] | null; error: unknown } = result;
        if (!active) return;
        if (error || !data) {
          setFailed(true);
          return;
        }

        for (const { amount, currency, due_date } of data) {
          const total = totals.get(currency) ?? { unpaid: 0, overdue: 0 };
          const cents = Math.round(Number(amount) * 100);
          total.unpaid += cents;
          if (due_date < today) total.overdue += cents;
          totals.set(currency, total);
        }

        if (data.length < pageSize) {
          setSummary(totals);
          return;
        }
        cursor = data[data.length - 1].id;
      }
    }
    void load();
    return () => { active = false; };
  }, [supabase, userId, today]);

  return (
    <section className={styles.panel} aria-label="Invoice balances">
      <div className={styles.panelHead}>
        <div>
          <h3>Invoice balances</h3>
          <p>Overdue amounts are included in the unpaid total</p>
        </div>
        <button type="button" className={styles.textBtn} onClick={onViewInvoices}>
          View invoices <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
      {failed && <p role="alert">Could not load invoice balances. Reopen Overview to try again.</p>}
      {!failed && !summary && <p role="status">Loading invoice balances…</p>}
      {summary?.size === 0 && <p className={styles.muted}>No unpaid invoices.</p>}
      {summary && summary.size > 0 && (
        <div className={styles.invoiceBalanceList}>
          {[...summary].sort(([a], [b]) => a.localeCompare(b)).map(([currency, totals]) => {
            const formatter = new Intl.NumberFormat('en-IN', { style: 'currency', currency });
            return (
              <dl className={styles.invoiceBalance} key={currency} aria-label={currency}>
                <div>
                  <dt>Unpaid ({currency})</dt>
                  <dd>
                    <button type="button" className={styles.invoiceAlertLink}
                      aria-label={'View unpaid ' + currency + ' invoices, ' + formatter.format(totals.unpaid / 100)}
                      onClick={() => onViewBalance({ status: 'unpaid', currency })}>
                      {formatter.format(totals.unpaid / 100)}
                    </button>
                  </dd>
                </div>
                <div>
                  <dt>Overdue ({currency})</dt>
                  <dd>
                    <button type="button" className={styles.invoiceAlertLink}
                      aria-label={'View overdue ' + currency + ' invoices, ' + formatter.format(totals.overdue / 100)}
                      onClick={() => onViewBalance({ status: 'overdue', currency })}>
                      {formatter.format(totals.overdue / 100)}
                    </button>
                  </dd>
                </div>
              </dl>
            );
          })}
        </div>
      )}
    </section>
  );
}
