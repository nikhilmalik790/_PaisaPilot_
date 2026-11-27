import { getLocalDate } from './format';
import type { Transaction } from './types';

type MonthTotals = { month: string; income: number; expense: number };

export function transactionReport(
  records: Transaction[],
  monthCount: number,
  currentMonth: string,
  limitToPeriod = false,
) {
  const [year, month] = currentMonth.split('-').map(Number);
  const monthly = new Map(Array.from({ length: monthCount }, (_, index): [string, MonthTotals] => {
    const date = new Date(year, month - monthCount + index, 1);
    const key = getLocalDate(date).slice(0, 7);
    return [key, {
      month: date.toLocaleDateString('en-IN', { month: 'short' }),
      income: 0,
      expense: 0,
    }];
  }));
  const categories = new Map<string, number>();
  let income = 0;
  let expense = 0;
  let count = 0;
  for (const record of records) {
    const bucket = monthly.get(record.transaction_date.slice(0, 7));
    if (limitToPeriod && !bucket) continue;
    const amount = Number(record.amount);
    if (bucket) bucket[record.type] += amount;
    count += 1;
    if (record.type === 'income') {
      income += amount;
    } else {
      expense += amount;
      categories.set(record.category, (categories.get(record.category) ?? 0) + amount);
    }
  }
  const balance = income - expense;

  return {
    range: {
      from: getLocalDate(new Date(year, month - monthCount, 1)),
      through: getLocalDate(new Date(year, month, 0)),
    },
    totals: { income, expense, balance, saved: income ? Math.max(0, (balance / income) * 100) : 0 },
    count,
    chartData: [...monthly.values()],
    pieData: [...categories].map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value).slice(0, 6),
  };
}
