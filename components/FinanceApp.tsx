

'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';

import {
  Activity,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  ChevronDown,
  FileText,
  Mail,
  Users,
  Download,
  LayoutDashboard,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';

import { createClient } from '@/lib/supabase/client';
import type { Bill, InvoiceBalanceFilter, PaymentDateRange, Transaction } from '@/lib/types';
import { downloadCsv } from '@/lib/downloadCsv';
import { transactionReport } from '@/lib/transactionReport';
import { readAccountDetails, type AccountDetails } from '@/lib/accountDetails';
import { dashboardPath, dashboardTab, type DashboardTab as Tab } from '@/lib/dashboardNavigation';
import { getLocalDate, money, shortDate } from '@/lib/format';

import InvoiceOverview from './InvoiceOverview';
import styles from './FinanceApp.module.scss';

function LoadingWorkspacePanel() {
  return <p role="status">Loading workspace section…</p>;
}

const CustomersPanel = dynamic(() => import('./CustomersPanel'), { loading: LoadingWorkspacePanel });
const EmailTemplatesPanel = dynamic(() => import('./EmailTemplatesPanel'), { loading: LoadingWorkspacePanel });
const InvoiceAlerts = dynamic(() => import('./InvoiceAlerts'), { loading: LoadingWorkspacePanel });
const BusinessAnalytics = dynamic(() => import('./BusinessAnalytics'), { loading: LoadingWorkspacePanel });
const ProfileDetails = dynamic(() => import('./ProfileDetails'), { loading: LoadingWorkspacePanel });
const InvoicesPanel = dynamic(() => import('./InvoicesPanel'), { loading: LoadingWorkspacePanel });
const OverviewCashFlow = dynamic(() => import('./AnalyticsCharts').then((charts) => charts.OverviewCashFlow), { ssr: false });
const OverviewSpending = dynamic(() => import('./AnalyticsCharts').then((charts) => charts.OverviewSpending), { ssr: false });

const COLORS = [
  'var(--chart-green)',
  'var(--chart-red)',
  'var(--chart-sand)',
  'var(--chart-olive)',
  'var(--chart-clay)',
  'var(--chart-sage)',
];

const transactionOrders = {
  newest: 'Newest first',
  oldest: 'Oldest first',
  highest: 'Highest amount first',
  lowest: 'Lowest amount first',
} as const;
type TransactionOrder = keyof typeof transactionOrders;

const billOrders = {
  earliest: 'Earliest due date first',
  latest: 'Latest due date first',
  highest: 'Highest amount first',
  lowest: 'Lowest amount first',
} as const;
type BillOrder = keyof typeof billOrders;

const categories = [
  'Food',
  'Travel',
  'Shopping',
  'Bills',
  'Rent',
  'Health',
  'Education',
  'Salary',
  'Freelance',
  'Other',
];

const displayCurrencies = {
  INR: 'Indian Rupee (₹)',
  USD: 'US Dollar ($)',
  EUR: 'Euro (€)',
  GBP: 'British Pound (£)',
} as const;

type DisplayCurrency = keyof typeof displayCurrencies;

function isDisplayCurrency(value: string | null): value is DisplayCurrency {
  return value !== null && Object.hasOwn(displayCurrencies, value);
}

export default function FinanceApp({ invoiceEmailEnabled, initialTab, accountDeletionEnabled, initialAccount }: { invoiceEmailEnabled: boolean; initialTab: Tab; accountDeletionEnabled: boolean; initialAccount: AccountDetails }) {
  const [supabase] = useState(() => createClient());

  const [sessionUser, setSessionUser] = useState<AccountDetails | null>(initialAccount);
  const [loading, setLoading] = useState(true);

  const searchParams = useSearchParams();
  const tab = searchParams ? dashboardTab(searchParams.get('tab')) : initialTab;
  const [invoiceCustomerId, setInvoiceCustomerId] = useState('');
  const [invoicePaymentCurrency, setInvoicePaymentCurrency] = useState('');
  const [invoicePaymentRange, setInvoicePaymentRange] = useState<PaymentDateRange | null>(null);
  const [invoiceDetailId, setInvoiceDetailId] = useState<string | null>(null);

  const [invoiceBalanceFilter, setInvoiceBalanceFilter] = useState<InvoiceBalanceFilter | null>(null);

  function navigateToTab(nextTab: Tab) {
    const path = dashboardPath(nextTab);
    if (window.location.pathname + window.location.search !== path) {
      window.history.pushState(null, '', path);
    }
  }

  function openInvoices({ customerId = '', paymentRange = null, paymentCurrency = '', detailId = null, balance = null }: {
    customerId?: string;
    paymentRange?: PaymentDateRange | null;
    paymentCurrency?: string;
    detailId?: string | null;
    balance?: InvoiceBalanceFilter | null;
  } = {}) {
    setInvoiceCustomerId(customerId);
    setInvoicePaymentRange(paymentRange);
    setInvoicePaymentCurrency(paymentCurrency);
    setInvoiceDetailId(detailId);
    setInvoiceBalanceFilter(balance);
    navigateToTab('invoices');
  }
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [billSearch, setBillSearch] = useState('');
  const [billPage, setBillPage] = useState(1);
  const [transactionPage, setTransactionPage] = useState(1);
  const [changingReminder, setChangingReminder] = useState<string | null>(null);
  const deleteInProgress = useRef(false);
  const [deletingRecord, setDeletingRecord] = useState(false);
  const [deleteStatus, setDeleteStatus] = useState<{
    userId: string; table: 'transactions' | 'bills'; error: boolean; text: string;
  } | null>(null);
  const [reminderStatus, setReminderStatus] = useState<{ error: boolean; text: string } | null>(null);
  const [billStatus, setBillStatus] = useState('all');
  const [billSchedule, setBillSchedule] = useState('all');
  const [billOrder, setBillOrder] = useState<BillOrder>('earliest');
  const [billDueFilter, setBillDueFilter] = useState('all');

  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<'transaction' | 'bill' | null>(null);
  const formDialog = useRef<HTMLDialogElement>(null);
  const firstFormInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dialog = formDialog.current;
    if (!modal || !dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    firstFormInput.current?.focus();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [modal]);
  const [mobileNav, setMobileNav] = useState(false);
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const workspaceNavigation = useRef<HTMLElement>(null);
  const restoreMenuFocus = useRef(false);

  const closeMobileNav = useCallback(() => {
    restoreMenuFocus.current = true;
    setMobileNav(false);
  }, []);

  useEffect(() => {
    if (!mobileNav) {
      if (restoreMenuFocus.current) {
        restoreMenuFocus.current = false;
        mobileMenuButton.current?.focus();
      }
      return;
    }

    const desktop = window.matchMedia('(width > 760px)');
    const closeOnDesktop = () => {
      if (desktop.matches) setMobileNav(false);
    };
    closeOnDesktop();
    if (desktop.matches) return;

    workspaceNavigation.current?.querySelector<HTMLButtonElement>('[aria-current="page"]')?.focus();
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      closeMobileNav();
    };
    window.addEventListener('keydown', handleEscape);
    desktop.addEventListener('change', closeOnDesktop);
    return () => {
      window.removeEventListener('keydown', handleEscape);
      desktop.removeEventListener('change', closeOnDesktop);
    };
  }, [mobileNav, closeMobileNav]);
  const [sidebarPreference, setSidebarPreference] = useState<{ userId: string; collapsed: boolean } | null>(null);

  const [search, setSearch] = useState('');
  const [transactionType, setTransactionType] = useState('all');
  const [transactionOrder, setTransactionOrder] = useState<TransactionOrder>('newest');
  const [transactionFrom, setTransactionFrom] = useState('');
  const [transactionThrough, setTransactionThrough] = useState('');
  const [currencyPreference, setCurrencyPreference] = useState<{
    userId: string;
    value: DisplayCurrency;
  } | null>(null);
  const [currencyStorageError, setCurrencyStorageError] = useState(false);
  const accountId = sessionUser?.id;
  const sidebarStorageKey = accountId ? `paisapilot:sidebar-collapsed:${accountId}` : null;
  const sidebarCollapsed = sidebarPreference?.userId === accountId && sidebarPreference?.collapsed === true;

  useEffect(() => {
    if (!accountId || !sidebarStorageKey) return;
    try {
      const collapsed = window.localStorage.getItem(sidebarStorageKey) === 'true';
      setSidebarPreference({ userId: accountId, collapsed });
    } catch {
      // The sidebar can still be toggled when storage is blocked.
    }
  }, [accountId, sidebarStorageKey]);

  function toggleSidebar() {
    if (!accountId || !sidebarStorageKey) return;
    const collapsed = !sidebarCollapsed;
    setSidebarPreference({ userId: accountId, collapsed });
    try {
      window.localStorage.setItem(sidebarStorageKey, String(collapsed));
    } catch {
      // Keep the current choice for this session.
    }
  }
  const currency = currencyPreference && currencyPreference.userId === accountId
    ? currencyPreference.value
    : 'INR';

  useEffect(() => {
    setCurrencyStorageError(false);
    if (!accountId) return;
    try {
      const saved = window.localStorage.getItem('paisapilot:display-currency:' + accountId);
      if (isDisplayCurrency(saved)) {
        setCurrencyPreference({ userId: accountId, value: saved });
      }
    } catch {
      // A blocked storage API still permits choosing a currency for this session.
    }
  }, [accountId]);

  function changeCurrency(value: string) {
    if (!accountId || !isDisplayCurrency(value)) return;
    setCurrencyPreference({ userId: accountId, value });
    try {
      window.localStorage.setItem('paisapilot:display-currency:' + accountId, value);
      setCurrencyStorageError(false);
    } catch {
      setCurrencyStorageError(true);
    }
  }

  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [transactionError, setTransactionError] = useState('');
  const [txType, setTxType] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('Food');
  const [description, setDescription] = useState('');
  const [txDate, setTxDate] = useState('');

  const [editingBill, setEditingBill] = useState<Bill | null>(null);
  const [billError, setBillError] = useState('');
  const [billTitle, setBillTitle] = useState('');
  const [billAmount, setBillAmount] = useState('');
  const [billDate, setBillDate] = useState('');
  const [frequency, setFrequency] = useState<'once' | 'monthly' | 'yearly'>(
    'monthly'
  );
  const [reminderDays, setReminderDays] = useState('3');
  const [emailReminder, setEmailReminder] = useState(false);

  // Date values are set after the component mounts to avoid
  // server/client date differences during hydration.
  const [todayLabel, setTodayLabel] = useState('');
  const [currentYear, setCurrentYear] = useState<number | null>(null);

  const [profileOpen, setProfileOpen] = useState(false);
  const signOutPending = useRef(false);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const topProfileRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const profileSettingsRef = useRef<HTMLButtonElement>(null);
  const workspaceContentRef = useRef<HTMLDivElement>(null);
  
  useEffect(() => {
    const now = new Date();

    setTxDate(getLocalDate());
    setBillDate(getLocalDate());

    setTodayLabel(
      now
        .toLocaleDateString('en-IN', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })
        .toUpperCase()
    );

    setCurrentYear(now.getFullYear());
  }, []);

  const dataRequest = useRef<{ controller: AbortController; userId: string } | null>(null);
  const [refreshingRecords, setRefreshingRecords] = useState(false);
  const [recordErrors, setRecordErrors] = useState({ transactions: false, bills: false });

  // Load transactions and bills belonging to the signed-in user.
  const loadData = useCallback(
    async (userId: string) => {
      dataRequest.current?.controller.abort();
      const controller = new AbortController();
      dataRequest.current = { controller, userId };
      setRefreshingRecords(true);
      const { signal } = controller;
      const pageSize = 250;

      async function readRecords<T extends { id: string }>(table: 'transactions' | 'bills') {
        const records: T[] = [];
        let cursor: string | null = null;

        while (!signal.aborted) {
          const query = supabase.from(table).select('*')
            .eq('user_id', userId).order('id').limit(pageSize).abortSignal(signal);
          const result: { data: T[] | null; error: unknown } =
            await (cursor ? query.gt('id', cursor) : query).overrideTypes<T[], { merge: false }>();
          if (signal.aborted) return null;
          const { data, error } = result;
          if (error || !data) return null;

          records.push(...data);
          if (data.length < pageSize) return records;
          cursor = data[data.length - 1].id;
        }

        return null;
      }

      const [transactionsResult, billsResult] = await Promise.allSettled([
        readRecords<Transaction>('transactions'),
        readRecords<Bill>('bills'),
      ]);
      if (signal.aborted) return;
      dataRequest.current = null;

      const transactionRows = transactionsResult.status === 'fulfilled' ? transactionsResult.value : null;
      const billRows = billsResult.status === 'fulfilled' ? billsResult.value : null;

      if (transactionRows) {
        setTransactions(transactionRows.sort((first, second) =>
          second.transaction_date.localeCompare(first.transaction_date) || first.id.localeCompare(second.id)));
      }
      if (billRows) {
        setBills(billRows.sort((first, second) =>
          first.due_date.localeCompare(second.due_date) || first.id.localeCompare(second.id)));
      }
      setRecordErrors({ transactions: transactionRows === null, bills: billRows === null });
      setRefreshingRecords(false);
      setLoading(false);
    },
    [supabase]
  );

  const initialAccountId = initialAccount.id;
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION') return;
      const user = session?.user;
      if (user?.id === initialAccountId) {
        setSessionUser(readAccountDetails(user));
        return;
      }

      dataRequest.current?.controller.abort();
      dataRequest.current = null;
      setSessionUser(null);
      if (user) window.location.reload();
      else if (!signOutPending.current) window.location.replace('/login?next=' + encodeURIComponent(
        dashboardPath(dashboardTab(new URLSearchParams(window.location.search).get('tab'))),
      ));
    });

    void loadData(initialAccountId);
    return () => {
      dataRequest.current?.controller.abort();
      dataRequest.current = null;
      subscription.unsubscribe();
    };
  }, [supabase, loadData, initialAccountId]);

  const currentMonth = getLocalDate().slice(0, 7);
  const { totals, chartData, pieData } = useMemo(
    () => transactionReport(transactions, 6, currentMonth),
    [transactions, currentMonth],
  );

  const today = getLocalDate();
  const nextWeek = new Date(today + 'T12:00:00');
  nextWeek.setDate(nextWeek.getDate() + 7);
  const upcomingThrough = getLocalDate(nextWeek);
  const upcoming = bills.filter((bill) =>
    bill.active && bill.due_date >= today && bill.due_date <= upcomingThrough,
  );
  const overdueBills = bills.filter((bill) => bill.active && bill.due_date < today);
  const billAlertCount = recordErrors.bills ? 0 : upcoming.length + overdueBills.length;

  function openTransaction(transaction: Transaction | null = null) {
    setEditingTransaction(transaction);
    setTransactionError('');
    setAmount(transaction ? String(transaction.amount) : '');
    setDescription(transaction?.description ?? '');
    setTxDate(transaction?.transaction_date ?? getLocalDate());
    if (transaction) {
      setTxType(transaction.type);
      setCategory(transaction.category);
    } else if (editingTransaction) {
      setTxType('expense');
      setCategory('Food');
    }
    setModal('transaction');
  }

  async function saveTransaction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sessionUser || busy) return;

    const values = {
      type: txType,
      amount: Number(amount),
      category,
      description: description || null,
      transaction_date: txDate,
    };
    setBusy(true);
    setTransactionError('');

    try {
      if (editingTransaction) {
        const previous = editingTransaction;
        let update = supabase.from('transactions').update(values)
          .eq('id', previous.id)
          .eq('user_id', sessionUser.id)
          .eq('type', previous.type)
          .eq('amount', previous.amount)
          .eq('category', previous.category)
          .eq('transaction_date', previous.transaction_date);
        update = previous.description === null
          ? update.is('description', null)
          : update.eq('description', previous.description);

        const { data, error } = await update.select('id').maybeSingle();
        if (error || !data) {
          setTransactionError(error
            ? 'Could not save the transaction. Try again.'
            : 'This transaction changed. Close the form and reopen it to refresh.');
          if (!error) await loadData(sessionUser.id);
          return;
        }
      } else {
        const { error } = await supabase.from('transactions').insert({
          ...values,
          user_id: sessionUser.id,
        });
        if (error) {
          setTransactionError('Could not add the transaction. Check the details and try again.');
          return;
        }
      }

      await loadData(sessionUser.id);
      setModal(null);
    } catch {
      setTransactionError('Could not save the transaction. Try again.');
    } finally {
      setBusy(false);
    }
  }

  function openBill(bill: Bill | null = null) {
    setEditingBill(bill);
    setBillError('');
    setBillTitle(bill?.title ?? '');
    setBillAmount(bill ? String(bill.amount) : '');
    setBillDate(bill?.due_date ?? getLocalDate());
    if (bill) {
      setFrequency(bill.frequency);
      setReminderDays(String(bill.reminder_days_before));
      setEmailReminder(bill.email_enabled);
    } else if (editingBill) {
      setFrequency('monthly');
      setReminderDays('3');
      setEmailReminder(false);
    }
    setModal('bill');
  }

  async function saveBill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sessionUser || busy) return;

    const title = billTitle.trim();
    if (!title) {
      setBillError('Enter a bill name.');
      return;
    }
    const values = {
      title,
      amount: Number(billAmount),
      due_date: billDate,
      frequency,
      reminder_days_before: Number(reminderDays),
      email_enabled: emailReminder,
    };
    setBusy(true);
    setBillError('');

    try {
      if (editingBill) {
        const previous = editingBill;
        const { data, error } = await supabase.from('bills').update(values)
          .eq('id', previous.id)
          .eq('user_id', sessionUser.id)
          .eq('title', previous.title)
          .eq('amount', previous.amount)
          .eq('due_date', previous.due_date)
          .eq('frequency', previous.frequency)
          .eq('reminder_days_before', previous.reminder_days_before)
          .eq('email_enabled', previous.email_enabled)
          .eq('active', previous.active)
          .select('id')
          .maybeSingle();
        if (error || !data) {
          setBillError(error
            ? 'Could not save the reminder. Try again.'
            : 'This reminder changed. Close the form and reopen it to refresh.');
          if (!error) await loadData(sessionUser.id);
          return;
        }
      } else {
        const { error } = await supabase.from('bills').insert({
          ...values,
          user_id: sessionUser.id,
          active: true,
        });
        if (error) {
          setBillError('Could not add the reminder. Check the details and try again.');
          return;
        }
      }

      await loadData(sessionUser.id);
      setModal(null);
    } catch {
      setBillError('Could not save the reminder. Try again.');
    } finally {
      setBusy(false);
    }
  }

  // Delete a transaction.
  async function deleteRecord(table: 'transactions' | 'bills', id: string, detail: string) {
    if (!sessionUser || deleteInProgress.current) return;
    const label = table === 'transactions' ? 'transaction' : 'reminder';
    if (!window.confirm(`Delete this ${label}?\n\n${detail}\n\nThis cannot be undone.`)) return;

    const userId = sessionUser.id;
    deleteInProgress.current = true;
    setDeletingRecord(true);
    setDeleteStatus(null);
    try {
      const { error, data } = await supabase.from(table).delete()
        .eq('id', id).eq('user_id', userId).select('id').maybeSingle();
      if (error) throw error;

      if (table === 'transactions') setTransactions((rows) => rows.filter((row) => row.id !== id));
      else setBills((rows) => rows.filter((row) => row.id !== id));
      if (dataRequest.current?.userId === userId) void loadData(userId);
      setDeleteStatus({
        userId, table, error: false,
        text: data ? `Deleted ${label}.` : `This ${label} is no longer available.`,
      });
    } catch {
      setDeleteStatus({ userId, table, error: true, text: `Could not delete this ${label}. Try again.` });
    } finally {
      deleteInProgress.current = false;
      setDeletingRecord(false);
    }
  }

  function removeTransaction(transaction: Transaction) {
    const detail = [transaction.category, money(transaction.amount, currency), shortDate(transaction.transaction_date)].join(' · ');
    void deleteRecord('transactions', transaction.id, detail);
  }

  async function toggleReminder(bill: Bill) {
    if (!sessionUser || changingReminder) return;
    if (!bill.active && bill.frequency === 'once' && bill.due_date < getLocalDate()) {
      setReminderStatus({ error: true, text: 'Update the due date before resuming this one-time reminder.' });
      return;
    }

    setChangingReminder(bill.id);
    setReminderStatus(null);
    try {
      const { data, error } = await supabase.from('bills')
        .update({ active: !bill.active })
        .eq('id', bill.id)
        .eq('user_id', sessionUser.id)
        .eq('active', bill.active)
        .eq('due_date', bill.due_date)
        .select('id,active')
        .maybeSingle();
      if (error || !data) {
        setReminderStatus({ error: true, text: 'Could not update this reminder. Refresh and try again.' });
        return;
      }

      setBills((current) => current.map((item) => item.id === data.id ? { ...item, active: data.active } : item));
      setReminderStatus({ error: false, text: data.active ? 'Reminder resumed.' : 'Reminder paused.' });
    } catch {
      setReminderStatus({ error: true, text: 'Could not update this reminder. Try again.' });
    } finally {
      setChangingReminder(null);
    }
  }

  // Delete a bill.
  function removeBill(bill: Bill) {
    const detail = [bill.title, money(bill.amount, currency), shortDate(bill.due_date)].join(' · ');
    void deleteRecord('bills', bill.id, detail);
  }

  async function signOut() {
    if (signOutPending.current) return;
    signOutPending.current = true;
    setSigningOut(true);
    setSignOutError(false);

    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      window.location.replace('/login');
    } catch {
      signOutPending.current = false;
      setSigningOut(false);
      setProfileOpen(false);
      setSignOutError(true);
    }
  }
  useEffect(() => {
    if (!profileOpen) return;
    profileSettingsRef.current?.focus();

    function handleOutsideClick(event: MouseEvent) {
      if (!topProfileRef.current?.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      setProfileOpen(false);
      profileButtonRef.current?.focus();
    }

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [profileOpen]);

  // Export transactions as CSV.
  function exportCSV(records: Transaction[]) {
    const rows = [
      ['Date', 'Type', 'Category', 'Description', 'Amount'],
      ...records.map((transaction) => [
        transaction.transaction_date,
        transaction.type,
        transaction.category,
        transaction.description || '',
        String(transaction.amount),
      ]),
    ];

    downloadCsv('paisapilot-transactions.csv', rows);
  }

  function exportBills(records: Bill[]) {
    downloadCsv('paisapilot-bill-reminders.csv', [
      ['Reminder', 'Due date', 'Amount', 'Display currency', 'Frequency', 'Reminder days before', 'Email reminders', 'Status'],
      ...records.map((bill) => [
        bill.title,
        bill.due_date,
        Number(bill.amount).toFixed(2),
        currency,
        bill.frequency,
        String(bill.reminder_days_before),
        bill.email_enabled ? 'On' : 'Off',
        bill.active ? 'Active' : 'Inactive',
      ]),
    ]);
  }

  const transactionRangeInvalid = Boolean(
    transactionFrom && transactionThrough && transactionFrom > transactionThrough,
  );
  const billTerm = billSearch.trim().toLowerCase();
  const visibleBills = useMemo(() => tab === 'bills' ? bills.filter((bill) => {
    if (!bill.title.toLowerCase().includes(billTerm)
      || (billStatus !== 'all' && bill.active !== (billStatus === 'active'))
      || (billSchedule !== 'all' && (bill.frequency === 'once') !== (billSchedule === 'once'))) {
      return false;
    }
    if (billDueFilter === 'all') return true;
    if (!bill.active) return false;
    if (billDueFilter === 'overdue') return bill.due_date < today;
    if (billDueFilter === 'today') return bill.due_date === today;
    return bill.due_date >= today && bill.due_date <= upcomingThrough;
  }).sort((first, second) => {
    const byDueDate = first.due_date.localeCompare(second.due_date);
    const byAmount = Number(first.amount) - Number(second.amount);
    const primary = billOrder === 'latest' ? -byDueDate
      : billOrder === 'highest' ? -byAmount
      : billOrder === 'lowest' ? byAmount : byDueDate;
    return primary || byDueDate || first.id.localeCompare(second.id);
  }) : [], [tab, bills, billTerm, billStatus, billSchedule, billDueFilter, billOrder, today, upcomingThrough]);
  const billListing = paginateRecords(visibleBills, billPage);

  function openBillsDue(filter: 'upcoming' | 'overdue') {
    setBillSearch('');
    setBillStatus('all');
    setBillSchedule('all');
    setBillDueFilter(filter);
    setBillPage(1);
    navigateToTab('bills');
  }

  function openAnalyticsTransactions(range: PaymentDateRange) {
    setSearch('');
    setTransactionType('all');
    setTransactionFrom(range.from);
    setTransactionThrough(range.through);
    setTransactionPage(1);
    navigateToTab('transactions');
  }

  const transactionSearch = search.trim().toLowerCase();
  const filtered = useMemo(() => tab === 'transactions' ? transactions.filter((transaction) => (
    !transactionRangeInvalid
    && (transactionType === 'all' || transaction.type === transactionType)
    && (!transactionFrom || transaction.transaction_date >= transactionFrom)
    && (!transactionThrough || transaction.transaction_date <= transactionThrough)
    && [transaction.description ?? '', transaction.category]
      .some((value) => value.toLowerCase().includes(transactionSearch))
  )).sort((first, second) => {
    const newestFirst = second.transaction_date.localeCompare(first.transaction_date);
    const amountDifference = Number(first.amount) - Number(second.amount);
    const primary = transactionOrder === 'oldest' ? -newestFirst
      : transactionOrder === 'highest' ? -amountDifference
      : transactionOrder === 'lowest' ? amountDifference : newestFirst;
    return primary || newestFirst || first.id.localeCompare(second.id);
  }) : [], [
    tab, transactions, transactionRangeInvalid, transactionType, transactionFrom,
    transactionThrough, transactionSearch, transactionOrder,
  ]);
  const transactionListing = paginateRecords(filtered, transactionPage);

  if (loading) {
    return (
      <div className={styles.loading}>
        <div className={styles.loader} />
        <span>Preparing your finance space…</span>
      </div>
    );
  }

  if (!sessionUser) return <p role="status" className={styles.loading}>Redirecting…</p>;

  // Sidebar navigation.
  const nav: [Tab, string, ReactNode][] = [
    ['overview', 'Overview', <LayoutDashboard size={18} aria-hidden="true" focusable="false" />],
    ['customers', 'Customers', <Users size={18} aria-hidden="true" focusable="false" />],
    ['invoices', 'Invoices', <FileText size={18} aria-hidden="true" focusable="false" />],
    ['transactions', 'Transactions', <ArrowLeftRight size={18} aria-hidden="true" focusable="false" />],
    ['bills', 'Bills & Payments', <CalendarDays size={18} aria-hidden="true" focusable="false" />],
    ['analytics', 'Analytics', <Activity size={18} aria-hidden="true" focusable="false" />],
    ['emailTemplates', 'Email Templates', <Mail size={18} aria-hidden="true" focusable="false" />],
    ['notifications', 'Notifications', <Bell size={18} aria-hidden="true" focusable="false" />],
    ['settings', 'Profile / Settings', <Settings size={18} aria-hidden="true" focusable="false" />],
  ];

  const activeLabel = nav.find(([key]) => key === tab)?.[1];
  const showTransactionError = recordErrors.transactions && (tab === 'transactions' || tab === 'overview' || tab === 'settings');
  const showBillError = recordErrors.bills && (tab === 'bills' || tab === 'notifications' || tab === 'overview');
  const recordError = showTransactionError && showBillError ? 'Transactions and bill reminders'
    : showTransactionError ? 'Transactions' : showBillError ? 'Bill reminders' : null;

  return (
    <div className={`${styles.shell} ${sidebarCollapsed ? styles.sidebarCollapsed : ''}`}>
      <a className={styles.skipLink} href="#workspace-content" hidden={mobileNav}>
        Skip to main content
      </a>
      <aside
        className={`${styles.sidebar} ${
          mobileNav ? styles.sidebarOpen : ''
        }`}
      >
        <div className={styles.brand}>
          <span className={styles.brandMark}>
            <Wallet size={21} />
          </span>
          <span className={styles.brandName}>PaisaPilot</span>
          <button
            type="button"
            className={`${styles.iconBtn} ${styles.desktopSidebarToggle}`}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-controls="workspace-navigation"
            aria-expanded={!sidebarCollapsed}
            onClick={toggleSidebar}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        </div>

        <div className={styles.navLabel}>WORKSPACE</div>

        <nav ref={workspaceNavigation} id="workspace-navigation" aria-label="Business workspace">
          {nav.map(([key, label, icon]) => (
            <button
              key={key}
              aria-current={tab === key ? 'page' : undefined}
              aria-label={key === 'bills' && billAlertCount > 0 ? `${label}, ${billAlertCount} alerts` : label}
              title={sidebarCollapsed ? label : undefined}
              className={`${styles.navItem} ${
                tab === key ? styles.navActive : ''
              }`}
              onClick={() => {
                if (key === 'invoices') openInvoices();
                else navigateToTab(key);
                setProfileOpen(false);
                if (mobileNav) closeMobileNav();
              }}
            >
              {icon}
              <span>{label}</span>

              {key === 'bills' && billAlertCount > 0 && (
                <b aria-hidden="true">{billAlertCount}</b>
              )}
            </button>
          ))}
        </nav>
      </aside>

      {mobileNav && (
        <button
          type="button"
          aria-label="Close navigation"
          tabIndex={-1}
          className={styles.scrim}
          onClick={closeMobileNav}
        />
      )}

      <main className={styles.main} inert={mobileNav}>
        <header className={styles.topbar}>
          <button
            ref={mobileMenuButton}
            type="button"
            className={styles.menuBtn}
            aria-label="Toggle workspace navigation"
            aria-controls="workspace-navigation"
            aria-expanded={mobileNav}
            onClick={() => setMobileNav(true)}
          >
            <Menu size={20} />
          </button>

          <div className={styles.breadcrumb}>
            <bdi className={styles.workspaceName} title={sessionUser.businessName || undefined}>
              {sessionUser.businessName || 'Business Workspace'}
            </bdi>
            <span aria-hidden="true">/</span>
            <strong>{activeLabel}</strong>
          </div>

          <div className={styles.topActions}>
            <ThemeToggle />
            <button
              className={styles.iconBtn}
              aria-label="Notifications"
              onClick={() => navigateToTab('notifications')}
            >
              <Bell size={18} />
              {billAlertCount > 0 && <i />}
            </button>

            <span className={styles.topDivider} />

            <div className={styles.topProfileWrapper} ref={topProfileRef} onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setProfileOpen(false);
            }}>
              <button
                type="button"
                ref={profileButtonRef}
                className={styles.topAvatar}
                aria-label={profileOpen ? "Close profile menu" : "Open profile"}
                aria-expanded={profileOpen}
                aria-controls={profileOpen ? "workspace-profile-menu" : undefined}
                onClick={() => setProfileOpen((open) => !open)}
              >
                {(sessionUser.email[0] || 'U').toUpperCase()}
              </button>

              {profileOpen && (
                <div id="workspace-profile-menu" className={styles.topProfilePopup}>
                  <strong>{sessionUser.name || sessionUser.email}</strong>

                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    ref={profileSettingsRef}
                    onClick={() => {
                      navigateToTab('settings');
                      setProfileOpen(false);
                      workspaceContentRef.current?.focus();
                    }}
                  >
                    <Settings size={15} />
                    Profile / Settings
                  </button>

                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    disabled={signingOut}
                    onClick={() => void signOut()}
                  >
                    <LogOut size={15} />
                    {signingOut ? 'Signing out…' : 'Sign out'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div id="workspace-content" ref={workspaceContentRef} className={styles.content} tabIndex={-1}>
          <div className={styles.pageHeading}>
            <div>
              <span className={styles.eyebrow}>
                {todayLabel}
              </span>

              <h1 key={tab}>{activeLabel}</h1>
              {tab === 'overview' && <p>Welcome to your business workspace.</p>}
            </div>

            {tab === 'overview' && (
              <button
                className={styles.primaryBtn}
                onClick={() => openTransaction()}
              >
                <Plus size={17} />
                Add transaction
              </button>
            )}
          </div>

          {deleteStatus?.userId === sessionUser.id && deleteStatus.table === tab && (
            <p role={deleteStatus.error ? 'alert' : 'status'}>{deleteStatus.text}</p>
          )}

          {signOutError && (
            <div className={styles.customerActions}>
              <p role="alert">Could not sign out. Your session may still be active.</p>
              <button type="button" className={styles.secondaryBtn} onClick={() => void signOut()}>
                Retry sign-out
              </button>
            </div>
          )}

          {recordError && (
            <div className={styles.customerActions}>
              <p role="alert">{recordError} could not be refreshed.
                {(tab === 'transactions' || tab === 'bills') && ' Any entries shown are from the last successful load.'}</p>
              <button type="button" className={styles.secondaryBtn} disabled={refreshingRecords}
                onClick={() => void loadData(sessionUser.id)}>
                {refreshingRecords ? 'Retrying…' : 'Retry loading'}
              </button>
            </div>
          )}

          {tab === 'overview' && (
            <div className={styles.invoiceOverview}>
              <InvoiceOverview
                key={sessionUser.id}
                supabase={supabase}
                userId={sessionUser.id}
                onViewInvoices={() => openInvoices()}
                onViewBalance={(balance) => openInvoices({ balance })}
              />
            </div>
          )}

          {/* OVERVIEW */}
          {tab === 'overview' && (
            <>
              {!recordErrors.transactions && (
                <>
                  <section className={styles.statsGrid}>
                    <StatCard
                      label="Total balance"
                      value={money(totals.balance, currency)}
                      detail="Net recorded cash flow"
                      icon={<Wallet />}
                      tone="blue"
                    />

                    <StatCard
                      label="Total income"
                      value={money(totals.income, currency)}
                      detail="All recorded inflows"
                      icon={<ArrowDownLeft />}
                      tone="green"
                    />

                    <StatCard
                      label="Total expenses"
                      value={money(totals.expense, currency)}
                      detail="All recorded outflows"
                      icon={<ArrowUpRight />}
                      tone="red"
                    />

                    <StatCard
                      label="Savings rate"
                      value={`${Math.round(totals.saved)}%`}
                      detail="Income retained"
                      icon={<Activity />}
                      tone="purple"
                    />
                  </section>

                  <section className={styles.chartGrid}>
                    <div className={styles.panel}>
                      <div className={styles.panelHead}>
                        <div>
                          <h3>Cash flow</h3>
                          <p>Income vs expenses · last 6 months</p>
                        </div>

                        <span className={styles.chartTag}>
                          6 months <ChevronDown size={13} />
                        </span>
                      </div>

                      <div className={styles.chartArea}>
                        <OverviewCashFlow data={chartData} currency={currency} />
                      </div>

                      <div className={styles.legend}>
                        <span>
                          <i className={styles.greenDot} />
                          Income
                        </span>
                        <span>
                          <i className={styles.blueDot} />
                          Expenses
                        </span>
                      </div>
                    </div>

                    <div className={styles.panel}>
                      <div className={styles.panelHead}>
                        <div>
                          <h3>Spending breakdown</h3>
                          <p>By expense category</p>
                        </div>

                        <button
                          className={styles.textBtn}
                          onClick={() => navigateToTab('analytics')}
                        >
                          Details <ArrowUpRight size={14} />
                        </button>
                      </div>

                      {pieData.length ? (
                        <>
                          <div className={styles.donutWrap}>
                            <OverviewSpending data={pieData} colors={COLORS} currency={currency} />

                            <div className={styles.donutCenter}>
                              <strong>
                                {money(totals.expense, currency)}
                              </strong>
                              <small>Total spent</small>
                            </div>
                          </div>

                          <div className={styles.categoryLegend}>
                            {pieData.slice(0, 4).map((item, index) => (
                              <span key={item.name}>
                                <i
                                  style={{
                                    background:
                                      COLORS[index % COLORS.length],
                                  }}
                                />
                                {item.name}
                                <b>{money(item.value, currency)}</b>
                              </span>
                            ))}
                          </div>
                        </>
                      ) : (
                        <Empty text="Add expenses to see your spending breakdown." />
                      )}
                    </div>
                  </section>

                </>
              )}

              {(!recordErrors.transactions || !recordErrors.bills) && (
                <section className={styles.lowerGrid}>
                  {!recordErrors.transactions && <div className={styles.panel}>
                    <div className={styles.panelHead}>
                      <div>
                        <h3>Recent transactions</h3>
                        <p>Your latest money activity</p>
                      </div>

                      <button
                        className={styles.textBtn}
                        onClick={() => navigateToTab('transactions')}
                      >
                        View all <ArrowUpRight size={14} />
                      </button>
                    </div>

                    <TransactionList
                      rows={transactions.slice(0, 5)}
                      currency={currency}
                      onDelete={removeTransaction}
                    />
                  </div>}

                  {!recordErrors.bills && <div className={styles.panel}>
                    <div className={styles.panelHead}>
                      <div>
                        <h3>Upcoming payments</h3>
                        <p>Due in the next 7 days</p>
                      </div>

                      <button
                        className={styles.textBtn}
                        onClick={() => openBillsDue('upcoming')}
                      >
                        View all <ArrowUpRight size={14} />
                      </button>
                    </div>

                    {upcoming.length ? (
                      upcoming.slice(0, 4).map((bill) => (
                        <div className={styles.billRow} key={bill.id}>
                          <span className={styles.billIcon}>
                            <CalendarDays size={17} />
                          </span>

                          <span className={styles.billInfo}>
                            <strong>{bill.title}</strong>
                            <small>
                              Due {shortDate(bill.due_date)}
                            </small>
                          </span>

                          <b>{money(Number(bill.amount), currency)}</b>
                        </div>
                      ))
                    ) : (
                      <Empty text="No payments due in the next 7 days." />
                    )}
                  </div>}
                </section>
              )}
            </>
          )}

          {tab === 'customers' && (
            <CustomersPanel key={sessionUser.id} supabase={supabase} userId={sessionUser.id} onViewInvoices={(customerId) => openInvoices({ customerId })} />
          )}

          {tab === 'invoices' && (
            <InvoicesPanel
              key={JSON.stringify([sessionUser.id, invoicePaymentRange, invoicePaymentCurrency, invoiceDetailId, invoiceBalanceFilter])}
              supabase={supabase}
              userId={sessionUser.id}
              currency={currency}
              businessName={sessionUser.businessName}
              customerId={invoiceCustomerId}
              initialPaymentRange={invoicePaymentRange}
              initialPaymentCurrency={invoicePaymentCurrency}
              initialInvoiceDetailId={invoiceDetailId}
              initialBalanceFilter={invoiceBalanceFilter}
              invoiceEmailEnabled={invoiceEmailEnabled}
              onCustomerChange={setInvoiceCustomerId}
            />
          )}

          {tab === 'emailTemplates' && (
            <EmailTemplatesPanel key={sessionUser.id} supabase={supabase} userId={sessionUser.id} />
          )}

          {tab === 'notifications' && (
            <div className={styles.notificationSections}>
              {!recordErrors.bills && <>
                <BillAlerts
                  title="Upcoming payments"
                  description="Due in the next 7 days"
                  action="View bills"
                  empty="No payments due in the next 7 days."
                  bills={upcoming}
                  currency={currency}
                  onView={() => openBillsDue('upcoming')}
                />
                <BillAlerts
                  title="Overdue bills"
                  description="Active reminders past their due date"
                  action="View overdue bills"
                  empty="No overdue active bills."
                  bills={overdueBills}
                  currency={currency}
                  onView={() => openBillsDue('overdue')}
                />
              </>}
              <InvoiceAlerts
                key={sessionUser.id}
                supabase={supabase}
                userId={sessionUser.id}
                onViewInvoices={(balance) => openInvoices({ balance })}
                onViewInvoice={(id) => openInvoices({ detailId: id })}
              />
            </div>
          )}

          {/* TRANSACTIONS */}
          {tab === 'transactions' && (
            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <div>
                  <h3>All transactions</h3>
                  <p>{filtered.length} of {transactions.length} recorded entries</p>
                </div>

                <div className={styles.toolbar}>
                  <div className={styles.searchBox}>
                    <Search size={16} />
                    <input
                      value={search}
                      onChange={(event) => {
                        setSearch(event.target.value);
                        setTransactionPage(1);
                      }}
                      aria-label="Search transactions"
                      placeholder="Search transactions"
                    />
                  </div>

                  <button
                    className={styles.secondaryBtn}
                    onClick={() => exportCSV(filtered)}
                    disabled={filtered.length === 0 || recordErrors.transactions}
                  >
                    <Download size={15} />
                    Export CSV
                  </button>

                  <button
                    className={styles.primaryBtn}
                    onClick={() => openTransaction()}
                  >
                    <Plus size={16} />
                    Add new
                  </button>
                </div>
              </div>

              <div className={styles.invoiceFilters} onChange={() => setTransactionPage(1)}>
                <label>
                  Transaction type
                  <select value={transactionType} onChange={(event) => setTransactionType(event.target.value)}>
                    <option value="all">All types</option>
                    <option value="income">Income</option>
                    <option value="expense">Expense</option>
                  </select>
                </label>
                <label>
                  Transaction date from
                  <input type="date" value={transactionFrom} onChange={(event) => setTransactionFrom(event.target.value)} />
                </label>
                <label>
                  Transaction date through
                  <input type="date" value={transactionThrough} onChange={(event) => setTransactionThrough(event.target.value)} />
                </label>
                <label>
                  Sort transactions
                  <select value={transactionOrder}
                    onChange={(event) => setTransactionOrder(event.target.value as TransactionOrder)}>
                    {Object.entries(transactionOrders).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                {(search || transactionType !== 'all' || transactionFrom || transactionThrough) && (
                  <button type="button" className={styles.secondaryBtn} onClick={() => {
                    setSearch('');
                    setTransactionType('all');
                    setTransactionFrom('');
                    setTransactionThrough('');
                    setTransactionPage(1);
                  }}>
                    Clear filters
                  </button>
                )}
              </div>
              {transactionRangeInvalid ? (
                <p role="alert">The end date must be on or after the start date.</p>
              ) : filtered.length === 0 && recordErrors.transactions ? null : filtered.length === 0 && transactions.length > 0 ? (
                <Empty text="No transactions match your filters." />
              ) : (
                <TransactionList
                  rows={transactionListing.rows}
                  currency={currency}
                  onDelete={removeTransaction}
                  onEdit={openTransaction}
                  deleting={deletingRecord || refreshingRecords}
                  showAll
                />
              )}
              <RecordPages listing={transactionListing} label="Transactions" onPageChange={setTransactionPage} />
            </section>
          )}

          {/* BILLS */}
          {tab === 'bills' && (
            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <div>
                  <h3>Your scheduled payments</h3>
                  <p>
                    Keep track of EMIs, subscriptions and household bills
                  </p>
                </div>

                <div className={styles.toolbar}>
                  <button
                    type="button"
                    className={styles.secondaryBtn}
                    onClick={() => exportBills(visibleBills)}
                    disabled={visibleBills.length === 0 || recordErrors.bills}
                  >
                    <Download size={15} />
                    Export filtered CSV
                  </button>
                  <button type="button" className={styles.primaryBtn} onClick={() => openBill()}>
                    <Plus size={16} />
                    Add reminder
                  </button>
                </div>
              </div>

              <div className={styles.invoiceFilters} onChange={() => setBillPage(1)}>
                <label className={styles.searchBox}>
                  <Search size={16} aria-hidden="true" />
                  <input type="search" aria-label="Search reminders" placeholder="Search reminders"
                    value={billSearch} onChange={(event) => setBillSearch(event.target.value)} />
                </label>
                <select aria-label="Reminder status" value={billStatus}
                  onChange={(event) => setBillStatus(event.target.value)}>
                  <option value="all">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive" disabled={billDueFilter !== 'all'}>Inactive</option>
                </select>
                <select aria-label="Reminder schedule" value={billSchedule}
                  onChange={(event) => setBillSchedule(event.target.value)}>
                  <option value="all">All schedules</option>
                  <option value="once">One-time</option>
                  <option value="recurring">Recurring</option>
                </select>
                <select aria-label="Reminder due dates" value={billDueFilter}
                  onChange={(event) => {
                    const choice = event.target.value;
                    setBillDueFilter(choice);
                    if (choice !== 'all' && billStatus === 'inactive') setBillStatus('all');
                  }}>
                  <option value="all">All due dates</option>
                  <option value="overdue">Overdue</option>
                  <option value="today">Due today</option>
                  <option value="upcoming">Next 7 days</option>
                </select>
                <label>
                  Sort reminders
                  <select value={billOrder} onChange={(event) => setBillOrder(event.target.value as BillOrder)}>
                    {Object.entries(billOrders).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </label>
                {(billSearch || billStatus !== 'all' || billSchedule !== 'all' || billDueFilter !== 'all') && (
                  <button type="button" className={styles.secondaryBtn} onClick={() => {
                    setBillSearch('');
                    setBillStatus('all');
                    setBillSchedule('all');
                    setBillDueFilter('all');
                    setBillPage(1);
                  }}>
                    Clear filters
                  </button>
                )}
              </div>

              {reminderStatus && <p role={reminderStatus.error ? 'alert' : 'status'}>{reminderStatus.text}</p>}
              {visibleBills.length ? (
                billListing.rows.map((bill) => (
                  <div className={styles.fullBill} key={bill.id}>
                    <span className={styles.billIcon}>
                      <CalendarDays size={19} />
                    </span>

                    <span className={styles.billInfo}>
                      <strong>{bill.title}</strong>
                      <small>
                        {bill.frequency === 'once'
                          ? 'One-time'
                          : `Repeats ${bill.frequency}`}
                        {' · '}
                        Due {shortDate(bill.due_date)}
                        {' · '}
                        Remind {bill.reminder_days_before} days before
                        {!bill.active && ' · Inactive'}
                        {bill.active && bill.due_date < today && ' · Overdue'}
                      </small>
                    </span>

                    <b>{money(Number(bill.amount), currency)}</b>

                    <span
                      className={
                        bill.email_enabled
                          ? styles.enabled
                          : styles.disabled
                      }
                    >
                      {bill.email_enabled ? 'Email on' : 'Email off'}
                    </span>

                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      disabled={changingReminder !== null}
                      onClick={() => void toggleReminder(bill)}
                    >
                      {changingReminder === bill.id ? 'Updating…' : bill.active ? 'Pause' : 'Resume'}
                    </button>
                    <button
                      type="button"
                      className={styles.secondaryBtn}
                      disabled={changingReminder !== null}
                      onClick={() => openBill(bill)}
                      aria-label="Edit reminder"
                    >
                      <Pencil size={15} />
                    </button>
                    <button
                      className={styles.deleteBtn}
                      disabled={changingReminder !== null || deletingRecord || refreshingRecords}
                      onClick={() => removeBill(bill)}
                      aria-label={'Delete reminder ' + bill.title}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))
              ) : !recordErrors.bills && (
                <Empty text={bills.length
                  ? 'No reminders match your filters.'
                  : 'No bills yet. Add your first EMI or bill reminder.'} />
              )}
              <RecordPages listing={billListing} label="Bill reminders" onPageChange={setBillPage} />
            </section>
          )}

          {tab === 'analytics' && (
            <BusinessAnalytics
              key={sessionUser.id}
              supabase={supabase}
              userId={sessionUser.id}
              displayCurrency={currency}
              onViewPayments={(range, code) => openInvoices({ paymentRange: range, paymentCurrency: code })}
              onViewBalance={(balance) => openInvoices({ balance })}
              onViewTransactions={openAnalyticsTransactions}
              onViewBills={openBillsDue}
            />
          )}

          {/* SETTINGS */}
          {tab === 'settings' && (
            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <div>
                  <h3>Preferences</h3>
                  <p>Personalise your finance workspace</p>
                </div>
              </div>

              <div className={styles.settingRow}>
                <div>
                  <strong>Display currency</strong>
                  <p>
                    Used for amounts across your dashboard. Existing
                    entries are not converted. Your choice is saved in this browser.
                  </p>
                  {currencyStorageError && <p role="status">This browser could not save your currency choice.</p>}
                </div>

                <select
                  aria-label="Display currency"
                  value={currency}
                  onChange={(event) => changeCurrency(event.target.value)}
                >
                  {Object.entries(displayCurrencies).map(([code, label]) => (
                    <option key={code} value={code}>{code} — {label}</option>
                  ))}
                </select>
              </div>

              <div className={styles.settingRow}>
                <div>
                  <strong>Export your transactions</strong>
                  <p>
                    Download a CSV copy of your recorded transactions.
                  </p>
                </div>

                <button
                  className={styles.secondaryBtn}
                  onClick={() => exportCSV(transactions)}
                  disabled={recordErrors.transactions}
                >
                  <Download size={15} />
                  Export CSV
                </button>
              </div>

              <ProfileDetails
                key={sessionUser.id}
                supabase={supabase}
                name={sessionUser.name}
                email={sessionUser.email}
                phone={sessionUser.phone}
                businessName={sessionUser.businessName}
                accountDeletionEnabled={accountDeletionEnabled}
                signingOut={signingOut}
                onSignOut={() => void signOut()}
              />

              <div className={styles.privacyBox}>
                <ShieldCheck size={20} />

                <div>
                  <strong>Your data is private</strong>
                  <p>
                    Database-level Row Level Security ensures users
                    can only access records belonging to their own
                    account.
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>

        <footer className={styles.footer}>
          <span>© {currentYear ?? ''} PaisaPilot</span>
          <nav className={styles.footerLegal} aria-label="Legal pages">
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Use</Link>
          </nav>

          <span>
            <ShieldCheck size={13} />
            Your data. Your control.
          </span>
        </footer>
      </main>

      {/* ADD TRANSACTION / BILL MODAL */}
      {modal && (
        <dialog
          ref={formDialog}
          className={styles.formDialog}
          aria-labelledby="finance-form-title"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) setModal(null);
          }}
          onMouseDown={(event) => {
            if (!busy && event.target === event.currentTarget) setModal(null);
          }}
        >
          <form
            className={styles.modal}
            onSubmit={
              modal === 'transaction'
                ? saveTransaction
                : saveBill
            }
          >
            <div className={styles.modalHead}>
              <div>
                <span className={styles.eyebrow}>
                  {modal === 'transaction'
                    ? 'MONEY ACTIVITY'
                    : 'PAYMENT SCHEDULE'}
                </span>

                <h2 id="finance-form-title">
                  {modal === 'transaction'
                    ? editingTransaction ? 'Edit transaction' : 'Add transaction'
                    : editingBill ? 'Edit reminder' : 'Add bill or EMI'}
                </h2>
              </div>

              <button
                type="button"
                className={styles.iconBtn}
                disabled={busy}
                onClick={() => setModal(null)}
              >
                <X size={19} />
              </button>
            </div>

            {modal === 'transaction' ? (
              <>
                <div className={styles.typeSwitch}>
                  <button
                    type="button"
                    className={
                      txType === 'expense'
                        ? styles.typeActive
                        : ''
                    }
                    onClick={() => setTxType('expense')}
                  >
                    <ArrowUpRight size={16} />
                    Expense
                  </button>

                  <button
                    type="button"
                    className={
                      txType === 'income'
                        ? styles.incomeActive
                        : ''
                    }
                    onClick={() => setTxType('income')}
                  >
                    <ArrowDownLeft size={16} />
                    Income
                  </button>
                </div>

                <label>
                  Amount
                  <input
                    type="number"
                    min="0.01"
                    max="999999999999.99"
                    step="0.01"
                    required
                    ref={firstFormInput}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                  />
                </label>

                <label>
                  Category
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {!categories.includes(category) && <option>{category}</option>}
                    {categories.map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>

                <label>
                  Description{' '}
                  <span className={styles.optional}>
                    (optional)
                  </span>

                  <input
                    value={description}
                    maxLength={240}
                    onChange={(e) =>
                      setDescription(e.target.value)
                    }
                    placeholder="What was this for?"
                  />
                </label>

                <label>
                  Date
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <>
                <label>
                  Bill / EMI name
                  <input
                    required
                    maxLength={100}
                    ref={firstFormInput}
                    value={billTitle}
                    onChange={(e) => setBillTitle(e.target.value)}
                    placeholder="e.g. Home loan EMI"
                  />
                </label>

                <label>
                  Amount
                  <input
                    type="number"
                    min="0.01"
                    max="999999999999.99"
                    step="0.01"
                    required
                    value={billAmount}
                    onChange={(e) =>
                      setBillAmount(e.target.value)
                    }
                    placeholder="0.00"
                  />
                </label>

                <label>
                  Next due date
                  <input
                    type="date"
                    required
                    value={billDate}
                    onChange={(e) => setBillDate(e.target.value)}
                  />
                </label>

                <label>
                  Repeat
                  <select
                    value={frequency}
                    onChange={(e) =>
                      setFrequency(
                        e.target.value as
                          | 'once'
                          | 'monthly'
                          | 'yearly'
                      )
                    }
                  >
                    <option value="once">One time</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </label>

                <label>
                  Remind me before
                  <select
                    value={reminderDays}
                    onChange={(e) =>
                      setReminderDays(e.target.value)
                    }
                  >
                    <option value="1">1 day</option>
                    <option value="3">3 days</option>
                    <option value="5">5 days</option>
                    <option value="7">7 days</option>
                  </select>
                </label>

                <label className={styles.checkLabel}>
                  <input
                    type="checkbox"
                    checked={emailReminder}
                    onChange={(e) =>
                      setEmailReminder(e.target.checked)
                    }
                  />
                  Enable email reminder
                  <span className={styles.optional}>
                    (requires email setup)
                  </span>
                </label>
              </>
            )}

            {modal === 'transaction' && transactionError && <p role="alert">{transactionError}</p>}
            {modal === 'bill' && billError && <p role="alert">{billError}</p>}
            <div className={styles.modalActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                disabled={busy}
                onClick={() => setModal(null)}
              >
                Cancel
              </button>

              <button
                className={styles.primaryBtn}
                disabled={busy}
              >
                {busy
                  ? 'Saving…'
                  : modal === 'transaction'
                    ? 'Save transaction'
                    : 'Save reminder'}

                <Check size={16} />
              </button>
            </div>
          </form>
        </dialog>
      )}
    </div>
  );
}

// Reusable dashboard statistic card.
function StatCard({
  label,
  value,
  detail,
  icon,
  tone,
}: {
  label: string;
  value: string;
  detail: string;
  icon: ReactNode;
  tone: string;
}) {
  return (
    <div className={styles.statCard}>
      <div className={styles.statTop}>
        <span>{label}</span>
        <i className={`${styles.statIcon} ${styles[tone]}`}>
          {icon}
        </i>
      </div>

      <strong>{value}</strong>
      <small>{detail}</small>
    </div>
  );
}

// Empty state component.
function Empty({ text }: { text: string }) {
  return (
    <div className={styles.empty}>
      <span>
        <Activity size={19} />
      </span>
      {text}
    </div>
  );
}

// Reusable transaction list.
function BillAlerts({ title, description, action, empty, bills, currency, onView }: {
  title: string;
  description: string;
  action: string;
  empty: string;
  bills: Bill[];
  currency: string;
  onView: () => void;
}) {
  return (
    <section className={styles.panel} aria-label={title}>
      <div className={styles.panelHead}>
        <div>
          <h3>{title}</h3>
          <p>{description}</p>
        </div>
        <button type="button" className={styles.textBtn} onClick={onView}>
          {action} <ArrowUpRight size={14} aria-hidden="true" />
        </button>
      </div>
      {bills.map((bill) => (
        <div className={styles.billRow} key={bill.id}>
          <span className={styles.billIcon}><CalendarDays size={17} aria-hidden="true" /></span>
          <span className={styles.billInfo}>
            <strong>{bill.title}</strong>
            <small>Due {shortDate(bill.due_date)}</small>
          </span>
          <b>{money(Number(bill.amount), currency)}</b>
        </div>
      ))}
      {bills.length === 0 && <Empty text={empty} />}
    </section>
  );
}

function paginateRecords<T>(records: T[], page: number) {
  const pageSize = 25;
  const count = records.length;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const end = Math.min(start + pageSize, count);

  return { rows: records.slice(start, end), start, end, count, pageCount, currentPage };
}

function RecordPages({ listing, label, onPageChange }: {
  listing: ReturnType<typeof paginateRecords>;
  label: string;
  onPageChange: (page: number) => void;
}) {
  const { start, end, count, pageCount, currentPage } = listing;
  if (pageCount < 2) return null;

  return (
    <nav className={styles.customerActions} aria-label={label + ' pages'}>
      <p className={styles.muted} role="status">{label} {start + 1} to {end} of {count}</p>
      <button type="button" className={styles.secondaryBtn} disabled={currentPage === 1}
        onClick={() => onPageChange(currentPage - 1)}>
        Previous
      </button>
      <button type="button" className={styles.secondaryBtn} disabled={currentPage === pageCount}
        onClick={() => onPageChange(currentPage + 1)}>
        Next
      </button>
    </nav>
  );
}

function TransactionList({
  rows,
  currency,
  onDelete,
  onEdit,
  showAll = false,
  deleting = false,
}: {
  rows: Transaction[];
  currency: string;
  onDelete: (transaction: Transaction) => void;
  deleting?: boolean;
  onEdit?: (transaction: Transaction) => void;
  showAll?: boolean;
}) {
  if (!rows.length) {
    return (
      <Empty text="No transactions yet. Add your first income or expense." />
    );
  }

  return (
    <div className={styles.transactionList}>
      {rows.map((transaction) => (
        <div
          className={styles.transactionRow}
          key={transaction.id}
        >
          <span
            className={`${styles.transactionIcon} ${
              transaction.type === 'income'
                ? styles.incomeIcon
                : styles.expenseIcon
            }`}
          >
            {transaction.type === 'income' ? (
              <ArrowDownLeft size={17} />
            ) : (
              <ArrowUpRight size={17} />
            )}
          </span>

          <span className={styles.transactionInfo}>
            <strong>
              {transaction.description || transaction.category}
            </strong>

            <small>
              {transaction.category}
              {' · '}
              {shortDate(transaction.transaction_date)}
            </small>
          </span>

          <b
            className={
              transaction.type === 'income'
                ? styles.incomeAmount
                : styles.expenseAmount
            }
          >
            {transaction.type === 'income' ? '+' : '−'}
            {money(Number(transaction.amount), currency)}
          </b>

          {onEdit && (
            <button
              type="button"
              className={styles.secondaryBtn}
              onClick={() => onEdit(transaction)}
              aria-label="Edit transaction"
            >
              <Pencil size={15} />
            </button>
          )}

          {showAll && (
            <button
              className={styles.deleteBtn}
              type="button"
              disabled={deleting}
              onClick={() => onDelete(transaction)}
              aria-label={'Delete transaction in ' + transaction.category}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
