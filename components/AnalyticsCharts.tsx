import { downloadCsv } from '@/lib/downloadCsv';
import { money } from '@/lib/format';
import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import styles from './FinanceApp.module.scss';

const motionQuery = '(prefers-reduced-motion: reduce)';
const chartDuration = 440;
const tooltipTheme = {
  contentStyle: { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 8 },
  labelStyle: { color: 'var(--ink)' },
  itemStyle: { color: 'var(--ink)' },
};

function watchMotion(onChange: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

export function useChartMotion() {
  return useSyncExternalStore(watchMotion, () => !window.matchMedia(motionQuery).matches, () => false);
}

export type AnalyticsPoint = { key: string; label: string; amount: number; expense: number };
export type AgingBucket = { label: string; count: number; cents: number; color: string };

export function AnimatedAmount({ cents, format, motion, scope }: {
  cents: number; format: Intl.NumberFormat; motion: boolean; scope: string;
}) {
  const [frame, setFrame] = useState<{ cents: number; target: number; scope: string } | null>(null);

  useEffect(() => {
    if (!motion || cents === 0) return;
    const start = performance.now();
    let request = requestAnimationFrame(function draw(now) {
      const progress = Math.min((now - start) / 320, 1);
      setFrame({ cents: Math.round(cents * (1 - (1 - progress) ** 3)), target: cents, scope });
      if (progress < 1) request = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(request);
  }, [cents, motion, scope]);

  const visible = motion && cents !== 0 && (frame?.target !== cents || frame.scope !== scope)
    ? 0
    : motion && frame?.target === cents && frame.scope === scope ? frame.cents : cents;
  return (
    <strong>
      <span className={styles.analyticsVisuallyHidden}>{format.format(cents / 100)}</span>
      <span aria-hidden="true">{format.format(visible / 100)}</span>
    </strong>
  );
}

export function AnalyticsTrend({ data, format, motion, kind }: {
  data: AnalyticsPoint[]; format: Intl.NumberFormat; motion: boolean; kind: 'payments' | 'transactions';
}) {
  const axis = new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 });
  const transactions = kind === 'transactions';
  const dots = data.length <= 36 ? { r: 3 } : false;

  function exportTrend() {
    const currency = format.resolvedOptions().currency ?? '';
    downloadCsv(transactions ? 'paisapilot-transaction-trend.csv' : 'paisapilot-invoice-payments.csv', [
      transactions ? ['Period', 'Income', 'Expenses', 'Display currency'] : ['Period', 'Recorded payments', 'Currency'],
      ...data.map(({ key, amount, expense }) => transactions
        ? [key, amount.toFixed(2), expense.toFixed(2), currency]
        : [key, amount.toFixed(2), currency]),
    ]);
  }
  const axes = [
    <CartesianGrid key="grid" vertical={false} stroke="var(--line)" strokeDasharray="3 3" />,
    <XAxis key="x" dataKey="label" tickLine={false} axisLine={false} minTickGap={16} tick={{ fontSize: 11, fill: 'var(--muted)' }} />,
    <YAxis key="y" width={48} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--muted)' }}
      tickFormatter={(value: number) => axis.format(value)} />,
    <Tooltip {...tooltipTheme} key="tooltip" formatter={(value: number, name: string) => [format.format(value), name]}
      cursor={transactions ? { stroke: 'var(--line)' } : { fill: 'var(--bg)' }} />,
  ];
  const animation = { isAnimationActive: motion, animationDuration: chartDuration, animationEasing: 'ease-out' as const };

  return (
    <>
      {transactions && (
        <ul className={styles.analyticsLegend} aria-label="Transaction chart legend">
          <li><span style={{ background: 'var(--green)' }} />Income</li>
          <li><span style={{ background: 'var(--red)' }} />Expenses</li>
        </ul>
      )}
      <div className={styles.analyticsChart} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          {transactions ? (
            <LineChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 12, bottom: 6, left: 0 }}>
              {axes}
              <Line name="Income" type="linear" dataKey="amount" stroke="var(--green)" strokeWidth={2.5}
                dot={dots} activeDot={{ r: 5 }} {...animation} />
              <Line name="Expenses" type="linear" dataKey="expense" stroke="var(--red)" strokeWidth={2.5}
                dot={dots} activeDot={{ r: 5 }} {...animation} />
            </LineChart>
          ) : (
            <BarChart accessibilityLayer={false} data={data} margin={{ top: 8, right: 8, bottom: 6, left: 0 }}>
              {axes}
              <Bar name="Recorded payments" dataKey="amount" fill="var(--green)" radius={[5, 5, 0, 0]}
                activeBar={{ fill: 'var(--forest-mid)' }} maxBarSize={48} {...animation} />
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      <details className={styles.analyticsData}>
        <summary>View chart data</summary>
        {data.length > 0 && (
          <button type="button" className={styles.secondaryBtn} onClick={exportTrend}>
            Download chart CSV
          </button>
        )}
        <table>
          <thead>
            <tr><th scope="col">Period</th><th scope="col">{transactions ? 'Income' : 'Amount'}</th>
              {transactions && <th scope="col">Expenses</th>}</tr>
          </thead>
          <tbody>{data.map(({ key, label, amount, expense }) => (
            <tr key={key}>
              <th scope="row">{label}</th><td>{format.format(amount)}</td>
              {transactions && <td>{format.format(expense)}</td>}
            </tr>
          ))}</tbody>
        </table>
      </details>
    </>
  );
}

export function ReceivableAging({ buckets, total, format, motion }: {
  buckets: AgingBucket[]; total: number; format: Intl.NumberFormat; motion: boolean;
}) {
  return (
    <div className={styles.analyticsAging}>
      <div className={styles.analyticsDonut} aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart accessibilityLayer={false}>
            <Pie data={buckets} nameKey="label" dataKey="cents" innerRadius="62%" outerRadius="91%"
              paddingAngle={buckets.length > 1 ? 3 : 0} stroke="none"
              isAnimationActive={motion} animationDuration={chartDuration} animationEasing="ease-out">
              {buckets.map((bucket) => <Cell key={bucket.label} fill={bucket.color} />)}
            </Pie>
            <Tooltip {...tooltipTheme} formatter={(value: number, name: string) => [format.format(value / 100), name]} />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className={styles.analyticsAgingLegend} aria-label="Receivables aging breakdown">
        {buckets.map((bucket) => (
          <li key={bucket.label}>
            <span aria-hidden="true" className={styles.analyticsSwatch} style={{ background: bucket.color }} />
            <div><strong>{bucket.label}</strong><small>{bucket.count} {bucket.count === 1 ? 'invoice' : 'invoices'}</small></div>
            <div><strong>{format.format(bucket.cents / 100)}</strong>
              <small>{new Intl.NumberFormat('en-IN', { style: 'percent' }).format(bucket.cents / total)} of outstanding</small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function OverviewCashFlow({ data, currency }: { data: { month: string; income: number; expense: number }[]; currency: string }) {
  const motion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} barGap={7}>
        <CartesianGrid
          strokeDasharray="3 3"
          vertical={false}
          stroke="var(--line)"
        />

        <XAxis
          dataKey="month"
          axisLine={false}
          tickLine={false}
          tick={{ fill: 'var(--muted)', fontSize: 12 }}
        />

        <YAxis
          axisLine={false}
          tickLine={false}
          tick={{ fill: 'var(--muted)', fontSize: 11 }}
          tickFormatter={(value) =>
            value >= 1000
              ? `${value / 1000}k`
              : value
          }
        />

        <Tooltip
          formatter={(value: unknown) =>
            money(Number(value), currency)
          }
          contentStyle={{
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            borderRadius: 12,
            boxShadow: '0 8px 24px var(--shadow-color)',
          }}
        />

        <Bar
          dataKey="income"
          name="Income"
          fill="var(--chart-green)"
          radius={[5, 5, 0, 0]}
          isAnimationActive={motion}
          animationDuration={850}
        />

        <Bar
          dataKey="expense"
          name="Expenses"
          fill="var(--chart-red)"
          radius={[5, 5, 0, 0]}
          isAnimationActive={motion}
          animationDuration={950}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function OverviewSpending({ data, colors, currency }: { data: { name: string; value: number }[]; colors: string[]; currency: string }) {
  const motion = useChartMotion();
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={67}
          outerRadius={91}
          paddingAngle={3}
          stroke="none"
          isAnimationActive={motion}
          animationDuration={900}
        >
          {data.map((item, index) => (
            <Cell
              key={item.name}
              fill={colors[index % colors.length]}
            />
          ))}
        </Pie>

        <Tooltip
          contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 12 }}
          itemStyle={{ color: 'var(--ink)' }}
          formatter={(value: unknown) =>
            money(Number(value), currency)
          }
        />
      </PieChart>
    </ResponsiveContainer>
  );
}
