export type Transaction = {
  id: string; user_id: string; type: 'income' | 'expense'; amount: number;
  category: string; description: string | null; transaction_date: string;
};
export type Bill = {
  id: string; user_id: string; title: string; amount: number; due_date: string;
  frequency: 'once' | 'monthly' | 'yearly'; reminder_days_before: number;
  email_enabled: boolean; active: boolean;
};

export type PaymentDateRange = { from: string; through: string };

export type InvoiceBalanceFilter = {
  status: 'unpaid' | 'overdue';
  currency: string;
  dueRange?: { from: string; through: string };
};
