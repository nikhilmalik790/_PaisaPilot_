import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, CalendarClock, CircleCheck, Clock3 } from 'lucide-react';
import { AnalyticsTrend, AnimatedAmount, ReceivableAging, useChartMotion } from './AnalyticsCharts';
import type { AgingBucket } from './AnalyticsCharts';
import { getLocalDate, shortDate } from '@/lib/format';
import type { Bill, InvoiceBalanceFilter, PaymentDateRange, Transaction } from '@/lib/types';
import type { createClient } from '@/lib/supabase/client';
import styles from './FinanceApp.module.scss';

type Client = ReturnType<typeof createClient>;
type Props = {
  supabase: Client;
  userId: string;
  displayCurrency: string;
  onViewPayments: (range: PaymentDateRange, currency: string) => void;
  onViewBalance: (filter: InvoiceBalanceFilter) => void;
  onViewTransactions: (range: PaymentDateRange) => void;
  onViewBills: (filter: 'upcoming' | 'overdue') => void;
};

type InvoiceRow = { id: string; amount: number; currency: string; due_date: string; paid_at: string | null };
type TransactionRow = Pick<Transaction, 'id' | 'amount' | 'type' | 'transaction_date' | 'category'>;
type BillRow = Pick<Bill, 'id' | 'due_date' | 'active'>;
type AnalyticsSource = 'invoices' | 'transactions' | 'bills';

type Amount = { count: number; cents: number };
type DatedAmount = { date: string; cents: number; type?: 'income' | 'expense' };

const pageSize = 250;
const dayMilliseconds = 86400000;
const noAmount = { count: 0, cents: 0 };

async function readRows<T extends { id: string }>(
  supabase: Client, table: AnalyticsSource,
  fields: string, userId: string, signal: AbortSignal,
): Promise<T[] | null> {
  const rows: T[] = [];
  let cursor: string | null = null;
  let excludeDrafts = table === 'invoices';
  let excludeCancelled = excludeDrafts;
  try {
    while (!signal.aborted) {
      let query = supabase.from(table).select(fields).eq('user_id', userId)
        .order('id').limit(pageSize).abortSignal(signal);
      if (cursor) query = query.gt('id', cursor);
      if (excludeDrafts) query = query.eq('is_draft', false);
      if (excludeCancelled) query = query.eq('is_cancelled', false);
      const result: { data: unknown; error: { code: string } | null } = await query;
      if (excludeCancelled && ['42703', 'PGRST204'].includes(result.error?.code ?? '')) {
        excludeCancelled = false;
        continue;
      }
      if (excludeDrafts && ['42703', 'PGRST204'].includes(result.error?.code ?? '')) {
        excludeDrafts = false;
        continue;
      }
      if (result.error || !Array.isArray(result.data)) return null;
      const page = result.data as T[];
      rows.push(...page);
      if (page.length < pageSize) return rows;
      cursor = page[page.length - 1].id;
    }
  } catch {
    return null;
  }
  return null;
}

function inRange(date: string, { from, through }: PaymentDateRange) {
  return (!from || date >= from) && (!through || date <= through);
}

function summarizeInvoices(rows: InvoiceRow[], currency: string, range: PaymentDateRange, today: string) {
  const paid = { ...noAmount };
  const pending = { ...noAmount };
  const overdue = { ...noAmount };
  const payments: DatedAmount[] = [];
  const aging: AgingBucket[] = [
    { label: 'Current', count: 0, cents: 0, color: 'var(--green)' },
    { label: '1–30 days overdue', count: 0, cents: 0, color: 'var(--chart-sand)' },
    { label: '31–60 days overdue', count: 0, cents: 0, color: 'var(--red)' },
    { label: '61+ days overdue', count: 0, cents: 0, color: 'var(--danger-ink)' },
  ];
  for (const invoice of rows) {
    if (invoice.currency !== currency) continue;
    const cents = Math.round(Number(invoice.amount) * 100);
    if (invoice.paid_at) {
      const date = getLocalDate(new Date(invoice.paid_at));
      if (inRange(date, range)) {
        paid.count += 1;
        paid.cents += cents;
        payments.push({ date, cents });
      }
    } else {
      pending.count += 1;
      pending.cents += cents;
      const daysLate = (Date.parse(today) - Date.parse(invoice.due_date)) / dayMilliseconds;
      const bucket = aging[daysLate <= 0 ? 0 : daysLate <= 30 ? 1 : daysLate <= 60 ? 2 : 3];
      bucket.count += 1;
      bucket.cents += cents;
      if (daysLate > 0) {
        overdue.count += 1;
        overdue.cents += cents;
      }
    }
  }
  return { paid, pending, overdue, payments, aging: aging.filter((bucket) => bucket.count > 0) };
}

function datedSeries(payments: DatedAmount[], range: PaymentDateRange) {
  if (!payments.length) return [];
  const ordered = payments.slice().sort((a, b) => a.date.localeCompare(b.date));
  const start = range.from || ordered[0].date;
  const end = range.through || ordered[ordered.length - 1].date;
  const span = (Date.parse(end) - Date.parse(start)) / dayMilliseconds;
  const keyLength = span <= 35 ? 10 : span <= 730 ? 7 : 4;
  const group = new Map<string, { income: number; expense: number }>();
  for (const { date, cents, type = 'income' } of ordered) {
    const key = date.slice(0, keyLength);
    const totals = group.get(key) ?? { income: 0, expense: 0 };
    totals[type] += cents;
    group.set(key, totals);
  }
  const series = [];
  const first = ordered[0].date.slice(0, keyLength);
  const last = ordered[ordered.length - 1].date.slice(0, keyLength);
  const dateForKey = (key: string) => new Date(
    (keyLength === 4 ? key + '-01-01' : keyLength === 7 ? key + '-01' : key) + 'T00:00:00Z',
  );
  const cursor = dateForKey(first);
  const through = dateForKey(last).getTime();

  while (cursor.getTime() <= through) {
    const key = cursor.toISOString().slice(0, keyLength);
    const totals = group.get(key);
    const label = keyLength === 4 ? key : cursor.toLocaleDateString('en-IN', {
      ...(keyLength === 10 ? { day: 'numeric', month: 'short' } : { month: 'short', year: '2-digit' }),
      timeZone: 'UTC',
    });
    series.push({ key, label, amount: (totals?.income ?? 0) / 100, expense: (totals?.expense ?? 0) / 100 });

    if (keyLength === 10) cursor.setUTCDate(cursor.getUTCDate() + 1);
    else if (keyLength === 7) cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
  }
  return series;
}

function summarizeTransactions(rows: TransactionRow[], range: PaymentDateRange) {
  const income = { ...noAmount };
  const expense = { ...noAmount };
  const activity: DatedAmount[] = [];
  const categoryTotals = new Map<string, number>();
  for (const row of rows) {
    if (!inRange(row.transaction_date, range)) continue;
    const total = row.type === 'income' ? income : expense;
    total.count += 1;
    const cents = Math.round(Number(row.amount) * 100);
    total.cents += cents;
    activity.push({ date: row.transaction_date, cents, type: row.type });
    if (row.type === 'expense') {
      categoryTotals.set(row.category, (categoryTotals.get(row.category) ?? 0) + cents);
    }
  }
  return {
    income, expense, activity, count: income.count + expense.count,
    categories: [...categoryTotals].sort(([, a], [, b]) => b - a),
  };
}

function summarizeBills(rows: BillRow[], today: string) {
  const nextWeek = new Date(today + 'T12:00:00');
  nextWeek.setDate(nextWeek.getDate() + 7);
  const through = getLocalDate(nextWeek);
  let upcoming = 0;
  let overdue = 0;
  for (const bill of rows) {
    if (!bill.active) continue;
    if (bill.due_date < today) overdue += 1;
    else if (bill.due_date <= through) upcoming += 1;
  }
  return { upcoming, overdue };
}

export default function BusinessAnalytics({
  supabase, userId, displayCurrency, onViewPayments, onViewBalance, onViewTransactions, onViewBills,
}: Props) {
  const motion = useChartMotion();
  const [period, setPeriod] = useState('current');
  const [transactionChartMode, setTransactionChartMode] = useState('trend');
  const [customFrom, setCustomFrom] = useState('');
  const [customThrough, setCustomThrough] = useState('');
  const [appliedRange, setAppliedRange] = useState<PaymentDateRange | null>(null);
  const [currencyChoice, setCurrencyChoice] = useState('');
  const [retrySources, setRetrySources] = useState<AnalyticsSource[] | null>(null);
  const [invoices, setInvoices] = useState<InvoiceRow[] | null>();
  const [transactions, setTransactions] = useState<TransactionRow[] | null>();
  const [bills, setBills] = useState<BillRow[] | null>();

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    if (!retrySources || retrySources.includes('invoices')) {
      void readRows<InvoiceRow>(supabase, 'invoices', 'id,amount,currency,due_date,paid_at', userId, signal)
        .then((rows) => { if (!signal.aborted) setInvoices(rows); });
    }
    if (!retrySources || retrySources.includes('transactions')) {
      void readRows<TransactionRow>(supabase, 'transactions', 'id,amount,type,transaction_date,category', userId, signal)
        .then((rows) => { if (!signal.aborted) setTransactions(rows); });
    }
    if (!retrySources || retrySources.includes('bills')) {
      void readRows<BillRow>(supabase, 'bills', 'id,due_date,active', userId, signal)
        .then((rows) => { if (!signal.aborted) setBills(rows); });
    }
    return () => controller.abort();
  }, [supabase, userId, retrySources]);

  const loadingAnalytics = invoices === undefined || transactions === undefined || bills === undefined;
  const analyticsFailed = invoices === null || transactions === null || bills === null;
  const retryingAnalytics = retrySources !== null && loadingAnalytics;

  function retry() {
    if (loadingAnalytics) return;
    const failed: AnalyticsSource[] = [];
    if (invoices === null) {
      failed.push('invoices');
      setInvoices(undefined);
    }
    if (transactions === null) {
      failed.push('transactions');
      setTransactions(undefined);
    }
    if (bills === null) {
      failed.push('bills');
      setBills(undefined);
    }
    if (failed.length) setRetrySources(failed);
  }

  const now = new Date();
  const today = getLocalDate(now);
  const year = now.getFullYear();
  const month = now.getMonth();
  const offset = period === 'previous' ? -1 : 0;
  const monthCount = Number(period) || 1;
  const custom = period === 'custom';
  const invalidRange = custom && Boolean(customFrom && customThrough && customFrom > customThrough);
  const futureDate = custom && (customFrom > today || customThrough > today);
  const periodReady = !custom || appliedRange !== null;
  const hasRangeChanges = customFrom !== appliedRange?.from || customThrough !== appliedRange?.through;
  const canApplyRange = Boolean(customFrom && customThrough && !invalidRange && !futureDate && hasRangeChanges);

  function applyCustomRange() {
    if (custom && canApplyRange) setAppliedRange({ from: customFrom, through: customThrough });
  }
  const relativeDays = period === '7d' ? 7 : period === '30d' ? 30 : 0;
  const relativeStart = new Date(year, month, now.getDate() - relativeDays + 1);
  const range = custom ? (appliedRange ?? { from: '', through: '' }) : relativeDays
    ? { from: getLocalDate(relativeStart), through: today }
    : period === 'all'
    ? { from: '', through: '' }
    : {
      from: getLocalDate(new Date(year, month + offset - monthCount + 1, 1)),
      through: getLocalDate(new Date(year, month + offset + 1, 0)),
    };
  const { from, through } = range;
  const currencies = useMemo(() => [...new Set(invoices?.map((invoice) => invoice.currency))].sort(), [invoices]);
  const currency = currencyChoice || (currencies.includes(displayCurrency) ? displayCurrency : currencies[0] ?? displayCurrency);
  const invoiceReport = useMemo(
    () => invoices && summarizeInvoices(invoices, currency, { from, through }, today),
    [invoices, currency, from, through, today],
  );
  const payments = invoiceReport?.payments;
  const chart = useMemo(() => periodReady && payments ? datedSeries(payments, { from, through }) : [],
    [periodReady, payments, from, through]);
  const transactionTotals = useMemo(
    () => periodReady && transactions && summarizeTransactions(transactions, { from, through }),
    [transactions, periodReady, from, through],
  );
  const transactionTrend = useMemo(
    () => transactionTotals ? datedSeries(transactionTotals.activity, { from, through }) : [],
    [transactionTotals, from, through],
  );
  const billTotals = useMemo(() => bills && summarizeBills(bills, today), [bills, today]);
  const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency });
  const transactionMoney = new Intl.NumberFormat('en-IN', { style: 'currency', currency: displayCurrency });
  const amountScope = [currency, from, through].join('/');

  return (
    <div className={styles.analyticsLayout}>
      <section className={styles.panel} aria-labelledby="analytics-filters">
        <div className={styles.analyticsHeader}>
          <div>
            <h2 id="analytics-filters">Business performance</h2>
            <p>Track recorded payments, outstanding invoices, and upcoming bills.</p>
          </div>
          <div className={styles.analyticsFilters}>
            <label>
              Reporting period
              <select value={period} onChange={(event) => setPeriod(event.target.value)}>
                <option value="current">This month</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
                <option value="previous">Last month</option>
                <option value="3">Last 3 months</option>
                <option value="6">Last 6 months</option>
                <option value="12">Last 12 months</option>
                <option value="all">All dates</option>
                <option value="custom">Custom dates</option>
              </select>
            </label>
            {currencies.length > 1 && (
              <label>
                Invoice currency
                <select value={currency} onChange={(event) => setCurrencyChoice(event.target.value)}>
                  {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
                </select>
              </label>
            )}
          </div>
        </div>
        {custom && (
          <form className={styles.analyticsFilters} onSubmit={(event) => {
            event.preventDefault();
            applyCustomRange();
          }}>
            <label>
              From
              <input type="date" max={today} value={customFrom}
                onChange={(event) => setCustomFrom(event.target.value)} />
            </label>
            <label>
              Through
              <input type="date" max={today} value={customThrough}
                onChange={(event) => setCustomThrough(event.target.value)} />
            </label>
            <button type="submit" className={styles.primaryBtn} disabled={!canApplyRange}>Apply dates</button>
          </form>
        )}
        {invalidRange && <p role="alert">The end date must be on or after the start date.</p>}
        {futureDate && <p role="alert">Choose dates on or before today.</p>}
        {periodReady && (
          <p className={styles.muted} role="status">
            {from && through
              ? `Payments and transactions from ${shortDate(from)} through ${shortDate(through)}.`
              : 'Payments and transactions across all recorded dates.'}
          </p>
        )}
        {custom && appliedRange && canApplyRange && (
          <p className={styles.muted}>Select Apply dates to update the reports.</p>
        )}
        {custom && !appliedRange && !invalidRange && !futureDate && (
          <p className={styles.muted}>Choose a start and end date, then select Apply dates.</p>
        )}
        {(analyticsFailed || retryingAnalytics) && (
          <button type="button" className={styles.secondaryBtn} onClick={retry} disabled={loadingAnalytics}>
            {retryingAnalytics ? 'Retrying analytics…' : 'Retry failed sections'}
          </button>
        )}
      </section>

      {invoices === undefined && (
        <div className={styles.analyticsMetrics} role="status" aria-label="Loading invoice analytics">
          {[0, 1, 2].map((key) => (
            <div className={styles.statCard} key={key} aria-hidden="true">
              <span className={styles.analyticsSkeleton} />
              <span className={styles.analyticsSkeletonAmount} />
            </div>
          ))}
        </div>
      )}
      {invoices === null && (
        <section className={styles.panel} role="alert">
          <p>Invoice analytics could not be loaded.</p>
        </section>
      )}
      {invoices?.length === 0 && (
        <section className={styles.panel}>
          <h2>Invoice activity</h2>
          <p className={styles.muted}>Create an invoice to see payments and outstanding balances here.</p>
        </section>
      )}
      {invoiceReport && invoices && invoices.length > 0 && (
        <>
          <section className={styles.analyticsMetrics} aria-label="Invoice summary">
            <div className={styles.statCard}>
              <div className={styles.statTop}><h2>Invoice payments</h2><CircleCheck size={18} aria-hidden="true" /></div>
              {periodReady
                ? <AnimatedAmount cents={invoiceReport.paid.cents} format={money} motion={motion} scope={amountScope} />
                : <strong>—</strong>}
              <small>{periodReady ? invoiceReport.paid.count + ' paid in selected period' : 'Apply custom dates'}</small>
            </div>
            <div className={styles.statCard}>
              <div className={styles.statTop}><h2>Outstanding</h2><Clock3 size={18} aria-hidden="true" /></div>
              <AnimatedAmount cents={invoiceReport.pending.cents} format={money} motion={motion} scope={currency} />
              <small>{invoiceReport.pending.count} unpaid invoices · current balance</small>
              {invoiceReport.pending.count > 0 && (
                <button type="button" className={styles.textBtn} onClick={() => onViewBalance({ status: 'unpaid', currency })}>
                  View unpaid invoices <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className={styles.statCard}>
              <div className={styles.statTop}><h2>Overdue</h2><CalendarClock size={18} aria-hidden="true" /></div>
              <AnimatedAmount cents={invoiceReport.overdue.cents} format={money} motion={motion} scope={currency} />
              <small>{invoiceReport.overdue.count} past due · included in outstanding</small>
              {invoiceReport.overdue.count > 0 && (
                <button type="button" className={styles.textBtn} onClick={() => onViewBalance({ status: 'overdue', currency })}>
                  View overdue invoices <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
          </section>

          <section className={styles.panel} aria-labelledby="analytics-payments">
            <div className={styles.analyticsHeader}>
              <div>
                <h2 id="analytics-payments">Invoice payment activity</h2>
                <p>Payments recorded in {currency}, grouped by payment date.</p>
              </div>
              {chart.length > 0 && (
                <button type="button" className={styles.secondaryBtn} onClick={() => onViewPayments(range, currency)}>
                  View paid invoices <ArrowUpRight size={14} aria-hidden="true" />
                </button>
              )}
            </div>
            {periodReady && chart.length === 0 && (
              <p className={styles.analyticsEmpty}>No invoice payments recorded for this period and currency.</p>
            )}
            {!periodReady && <p className={styles.analyticsEmpty}>Apply a custom date range to see payment activity.</p>}
            {chart.length > 0 && (
              <AnalyticsTrend data={chart} format={money} motion={motion} kind="payments" />
            )}
          </section>

          {invoiceReport.aging.length > 0 && (
            <section className={styles.panel} aria-labelledby="analytics-aging">
              <div className={styles.analyticsHeader}>
                <div>
                  <h2 id="analytics-aging">Receivables aging</h2>
                  <p>Outstanding {currency} invoices grouped by days past due, as of today.</p>
                </div>
              </div>
              <ReceivableAging buckets={invoiceReport.aging} total={invoiceReport.pending.cents}
                format={money} motion={motion} />
            </section>
          )}
        </>
      )}

      <div className={styles.analyticsSupporting}>
        <section className={styles.panel} aria-labelledby="analytics-transactions">
          <div className={styles.analyticsHeader}>
            <div>
              <h2 id="analytics-transactions">Recorded transactions</h2>
              <p>Manual income and expenses in the selected period, shown in {displayCurrency}.</p>
            </div>
          </div>
          {transactions === undefined && <p role="status">Loading transactions…</p>}
          {transactions === null && <p role="alert">Transaction records could not be loaded.</p>}
          {transactions && !periodReady && <p className={styles.muted}>Apply a custom date range to see transactions.</p>}
          {transactionTotals && transactionTotals.count === 0 && (
            <p className={styles.analyticsEmpty}>No transactions recorded in this period.</p>
          )}
          {transactionTotals && transactionTotals.count > 0 && (
            <>
              <dl className={styles.invoiceBalance}>
                <div><dt>Income</dt><dd>{transactionMoney.format(transactionTotals.income.cents / 100)}</dd></div>
                <div><dt>Expenses</dt><dd>{transactionMoney.format(transactionTotals.expense.cents / 100)}</dd></div>
                <div><dt>Net amount</dt><dd>{transactionMoney.format((transactionTotals.income.cents - transactionTotals.expense.cents) / 100)}</dd></div>
                <div><dt>Transactions</dt><dd>{transactionTotals.count}</dd></div>
              </dl>
              <button type="button" className={styles.textBtn} onClick={() => onViewTransactions(range)}>
                View transactions <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            </>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="analytics-bills">
          <div className={styles.analyticsHeader}>
            <div>
              <h2 id="analytics-bills">Bill reminders</h2>
              <p>Active reminders, relative to today.</p>
            </div>
          </div>
          {bills === undefined && <p role="status">Loading bill reminders…</p>}
          {bills === null && <p role="alert">Bill reminders could not be loaded.</p>}
          {billTotals && billTotals.upcoming + billTotals.overdue === 0 && (
            <p className={styles.analyticsEmpty}>No active bills overdue or due in the next 7 days.</p>
          )}
          {billTotals && billTotals.upcoming + billTotals.overdue > 0 && (
            <dl className={styles.invoiceBalance}>
              <div>
                <dt>Today through next 7 days</dt>
                <dd><button className={styles.textBtn} type="button" onClick={() => onViewBills('upcoming')}>
                  {billTotals.upcoming} due <ArrowUpRight size={14} aria-hidden="true" />
                </button></dd>
              </div>
              <div>
                <dt>Overdue</dt>
                <dd><button className={styles.textBtn} type="button" onClick={() => onViewBills('overdue')}>
                  {billTotals.overdue} overdue <ArrowUpRight size={14} aria-hidden="true" />
                </button></dd>
              </div>
            </dl>
          )}
        </section>
      </div>

      {transactionTotals && transactionTotals.count > 0 && (
        <section className={styles.panel} aria-labelledby="analytics-transaction-chart">
          <div className={styles.analyticsHeader}>
            <div>
              <h2 id="analytics-transaction-chart">Transaction activity</h2>
              <p>Manual transaction records in {displayCurrency}.</p>
            </div>
            {transactionTotals.categories.length > 0 && (
              <div className={styles.analyticsFilters}>
                <label>
                  Chart view
                  <select value={transactionChartMode} onChange={(event) => setTransactionChartMode(event.target.value)}>
                    <option value="trend">Income and expenses</option>
                    <option value="categories">Expense categories</option>
                  </select>
                </label>
              </div>
            )}
          </div>
          {transactionChartMode === 'categories' && transactionTotals.categories.length > 0 ? (
            <ul className={styles.analyticsCategories}>
              {transactionTotals.categories.map(([category, cents]) => (
                <li key={category}>
                  <div><strong>{category}</strong><span>{transactionMoney.format(cents / 100)}</span></div>
                  <div className={styles.progress} aria-hidden="true">
                    <i style={{ width: (cents / transactionTotals.expense.cents) * 100 + '%', background: 'var(--green)' }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <AnalyticsTrend data={transactionTrend} format={transactionMoney} motion={motion} kind="transactions" />
          )}
        </section>
      )}
    </div>
  );
}
