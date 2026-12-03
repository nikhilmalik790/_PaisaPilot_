import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { readCustomers } from '@/lib/supabase/readCustomers';
import { downloadCsv } from '@/lib/downloadCsv';
import { getLocalDate, shortDate } from '@/lib/format';
import { invoiceTemplateValues } from '@/lib/emailTemplates';
import { invoiceItemsTotal, invoiceTotalAfterDiscount, invoiceLineSubtotal, maxInvoiceItems, parseUnitCents } from '@/lib/invoiceItems';
import type { InvoiceItem } from '@/lib/invoiceItems';
import type { InvoiceBalanceFilter, PaymentDateRange } from '@/lib/types';
import type { createClient } from '@/lib/supabase/client';
import InvoiceEmailDraft from './InvoiceEmailDraft';
import InvoiceAnalytics from './InvoiceAnalytics';
import PrintableInvoice from './PrintableInvoice';
import styles from './FinanceApp.module.scss';

type Customer = { id: string; name: string; email: string | null };
type Invoice = {
  id: string;
  customer_id: string;
  invoice_number: string;
  amount: number;
  currency: string;
  due_date: string;
  issue_date?: string | null;
  invoice_notes?: string | null;
  payment_instructions?: string | null;
  line_items?: InvoiceItem[] | null;
  discount_cents?: number;
  paid_at: string | null;
  is_draft?: boolean;
  is_cancelled?: boolean;
};
type InvoiceForm =
  | { mode: 'new' }
  | { mode: 'edit' | 'duplicate'; invoice: Invoice };

type Props = {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  currency: string;
  businessName: string;
  customerId: string;
  onCustomerChange: (customerId: string) => void;
  initialPaymentRange: PaymentDateRange | null;
  initialPaymentCurrency: string;
  initialInvoiceDetailId: string | null;
  initialBalanceFilter: InvoiceBalanceFilter | null;
  invoiceEmailEnabled: boolean;
};

const invoicesPerPage = 25;
const statusOptions = {
  all: 'All statuses',
  draft: 'Draft',
  cancelled: 'Cancelled',
  unpaid: 'Unpaid',
  overdue: 'Overdue',
  paid: 'Paid',
} as const;

type InvoiceFilter = keyof typeof statusOptions;

function invoiceStatus(invoice: Invoice, today: string): Exclude<InvoiceFilter, 'all'> {
  if (invoice.is_cancelled) return 'cancelled';
  if (invoice.is_draft) return 'draft';
  if (invoice.paid_at) return 'paid';
  return invoice.due_date < today ? 'overdue' : 'unpaid';
}

const invoiceFields = 'id,customer_id,invoice_number,amount,currency,due_date,paid_at';
const advancedFields = invoiceFields + ',issue_date,invoice_notes,payment_instructions';
const fullInvoiceFields = advancedFields + ',line_items';
const invoiceFieldsWithDiscount = fullInvoiceFields + ',discount_cents';
const missingInvoiceColumns = (error: { code: string } | null) =>
  ['42703', 'PGRST204'].includes(error?.code ?? '');
const detailColumns = ['issue_date', 'invoice_notes', 'payment_instructions'] as const;

export default function InvoicesPanel({ supabase, userId, currency, businessName, customerId, onCustomerChange, initialPaymentRange, initialPaymentCurrency, initialInvoiceDetailId, initialBalanceFilter, invoiceEmailEnabled }: Props) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasInvoiceDetails, setHasInvoiceDetails] = useState(false);
  const [hasLineItems, setHasLineItems] = useState(false);
  const [hasDiscount, setHasDiscount] = useState(false);
  const [discount, setDiscount] = useState('');
  const [itemRows, setItemRows] = useState<{ id: number; description: string; quantity: string; price: string }[]>([]);
  const itemKey = useRef(0);
  const [hasDrafts, setHasDrafts] = useState(false);
  const [hasCancellation, setHasCancellation] = useState(false);
  const selectedInvoiceFields = ( hasDiscount ? invoiceFieldsWithDiscount : hasLineItems ? fullInvoiceFields : hasInvoiceDetails ? advancedFields : invoiceFields) + (hasDrafts ? ',is_draft' : '') + (hasCancellation ? ',is_cancelled' : '');
  const [loadError, setLoadError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [printInvoiceId, setPrintInvoiceId] = useState(initialInvoiceDetailId);
  const [draftInvoiceId, setDraftInvoiceId] = useState<string | null>(null);
  const [paymentInvoice, setPaymentInvoice] = useState<Invoice | null>(null);
  const [paymentError, setPaymentError] = useState('');
  const paymentDialog = useRef<HTMLDialogElement>(null);
  const invoiceNumberInput = useRef<HTMLInputElement>(null);
  const [invoiceForm, setInvoiceForm] = useState<InvoiceForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const invoiceSearchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<InvoiceFilter>(initialBalanceFilter?.status ?? 'all');
  const [currencyFilter, setCurrencyFilter] = useState(initialBalanceFilter?.currency ?? initialPaymentCurrency);
  const [dateBasis, setDateBasis] = useState<'due' | 'issue' | 'payment'>(initialPaymentRange ? 'payment' : 'due');
  const [dateFrom, setDateFrom] = useState(initialPaymentRange?.from ?? initialBalanceFilter?.dueRange?.from ?? '');
  const [dateThrough, setDateThrough] = useState(initialPaymentRange?.through ?? initialBalanceFilter?.dueRange?.through ?? '');
  const [dateOrder, setDateOrder] = useState('earliest');
  const [page, setPage] = useState(1);
  const hasFilters = Boolean(search || customerId || currencyFilter || dateFrom || dateThrough
    || filter !== 'all' || dateBasis !== 'due');

  function clearFilters() {
    setSearch('');
    onCustomerChange('');
    setFilter('all');
    setCurrencyFilter('');
    setDateBasis('due');
    setDateFrom('');
    setDateThrough('');
    setPage(1);
    invoiceSearchInput.current?.focus();
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const pageSize = 250;
    setLoading(true);
    setLoadError(false);

    async function loadInvoices(fields: string) {
      const records: Invoice[] = [];
      let cursor: string | null = null;
      while (!signal.aborted) {
        const query = supabase.from('invoices').select(fields)
          .eq('user_id', userId).order('id').limit(pageSize).abortSignal(signal);
        const result: { data: Invoice[] | null; error: { code: string } | null } =
          await (cursor ? query.gt('id', cursor) : query).overrideTypes<Invoice[], { merge: false }>();
        const { data, error } = result;
        if (error) return { data: [], error };
        if (!data) throw new Error('Invoice data was unavailable.');
        records.push(...data);
        if (data.length < pageSize) break;
        cursor = data[data.length - 1].id;
      }
      return { data: records, error: null };
    }

    async function load() {
      const [contacts, lifecycleRecords] = await Promise.all([
        readCustomers<Customer>(supabase, userId, 'id,name,email', signal),
        loadInvoices(invoiceFieldsWithDiscount + ',is_draft,is_cancelled'),
      ]);
      if (signal.aborted) return;
      const draftRecords = missingInvoiceColumns(lifecycleRecords.error)
        ? await loadInvoices(invoiceFieldsWithDiscount + ',is_draft') : lifecycleRecords;
      if (signal.aborted) return;
      setHasCancellation(!lifecycleRecords.error);
      const supportsDrafts = !draftRecords.error;
      const discountRecords = missingInvoiceColumns(draftRecords.error)
        ? await loadInvoices(invoiceFieldsWithDiscount) : draftRecords;
      if (signal.aborted) return;
      setHasDrafts(supportsDrafts);
      const completeRecords = missingInvoiceColumns(discountRecords.error) ? await loadInvoices(fullInvoiceFields) : discountRecords;
      if (signal.aborted) return;
      setHasDiscount(!discountRecords.error);
      const hasItems = !completeRecords.error;
      const details = missingInvoiceColumns(completeRecords.error) ? await loadInvoices(advancedFields) : completeRecords;
      if (signal.aborted) return;
      const records = missingInvoiceColumns(details.error) ? await loadInvoices(invoiceFields) : details;
      if (signal.aborted) return;
      setHasLineItems(hasItems);
      setHasInvoiceDetails(!details.error);
      if (contacts.error || records.error) throw new Error('Could not load invoice data.');
      setCustomers(contacts.data);
      setInvoices(records.data);
      setLoading(false);
    }
    void load().catch(() => {
      if (signal.aborted) return;
      setLoadError(true);
      setLoading(false);
    });
    return () => controller.abort();
  }, [supabase, userId, loadAttempt]);

  useEffect(() => {
    if (!paymentInvoice) return;
    const dialog = paymentDialog.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, [paymentInvoice]);

  const editing = invoiceForm?.mode === 'edit' ? invoiceForm.invoice : null;
  const sourceInvoice = invoiceForm && 'invoice' in invoiceForm ? invoiceForm.invoice : null;
  const formCurrency = sourceInvoice?.currency ?? currency;

  function addItem(price = '') {
    const item = { id: ++itemKey.current, description: '', quantity: '1', price };
    setItemRows((current) => [...current, item]);
  }

  const lineItems = itemRows.map((row) => ({
    description: row.description.trim(),
    quantity: Number(row.quantity),
    unit_cents: parseUnitCents(row.price) ?? 0,
  }));
  const itemized = hasLineItems && itemRows.length > 0;
  const lineTotal = itemized ? invoiceItemsTotal(lineItems) : null;
  const discountCents = hasDiscount && discount.trim() ? parseUnitCents(discount.trim()) : 0;
  const finalTotal = invoiceTotalAfterDiscount(lineTotal, discountCents);
  const subtotals = lineItems.map(({ quantity, unit_cents }) => invoiceLineSubtotal(quantity, unit_cents));
  const displayAmount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: formCurrency });

  function openForm(next: InvoiceForm) {
    setMessage('');
    const existingDiscount = 'invoice' in next ? next.invoice.discount_cents : undefined;
    setDiscount(existingDiscount ? (existingDiscount / 100).toFixed(2) : '');
    if (hasLineItems) {
      const source = 'invoice' in next ? next.invoice : null;
      const items = source?.line_items;
      setItemRows(items?.length ? items.map(({ description, quantity, unit_cents }) => ({
        id: ++itemKey.current, description, quantity: String(quantity), price: (unit_cents / 100).toFixed(2),
      })) : []);
      if (!items?.length && next.mode !== 'edit') addItem(source ? Number(source.amount).toFixed(2) : '');
    } else {
      setItemRows([]);
    }
    setInvoiceForm(next);
  }

  function suggestInvoiceNumber() {
    const input = invoiceNumberInput.current;
    if (!input) return;

    let latest = BigInt(0);
    const used = new Set<bigint>();
    for (const { invoice_number } of invoices) {
      const match = /^INV-(\d+)$/i.exec(invoice_number);
      if (!match) continue;
      const number = BigInt(match[1]);
      used.add(number);
      if (number > latest) latest = number;
    }

    const one = BigInt(1);
    let next = latest + one;
    if (next.toString().length > input.maxLength - 'INV-'.length) {
      next = one;
      while (used.has(next)) next += one;
    }
    input.value = 'INV-' + next.toString().padStart(3, '0');
    input.focus();
  }

  function closeForm() {
    setMessage('');
    setInvoiceForm(null);
  }

  async function saveInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !invoiceForm) return;
    const form = new FormData(event.currentTarget);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const saveAsDraft = submitter?.getAttribute('value') === 'draft';
    const invoiceNumber = String(form.get('invoiceNumber') ?? '').trim();
    const dueDate = String(form.get('dueDate') ?? '');
    const field = (name: string) => String(form.get(name) ?? '').trim() || null;
    const issueDate = hasInvoiceDetails ? field('issueDate') : null;
    if (!invoiceNumber) {
      setMessage('Enter an invoice number.');
      return;
    }
    if (itemized && lineTotal === null) {
      const allRowsValid = lineItems.every((item, index) => item.description && subtotals[index] !== null);
      setMessage(allRowsValid
        ? 'The combined invoice total exceeds the supported amount.'
        : 'Check the description, quantity, and unit price on each item.');
      return;
    }
    if (itemized && finalTotal === null) {
      setMessage('Enter a discount smaller than the subtotal. Use up to two decimal places.');
      return;
    }
    if (issueDate && issueDate > dueDate) {
      setMessage('The due date must be on or after the issue date.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const values = {
        customer_id: form.get('customerId'),
        invoice_number: invoiceNumber,
        amount: itemized ? ((finalTotal ?? 0) / 100).toFixed(2) : form.get('amount'),
        ...(itemized && { line_items: lineItems }),
        ...(itemized && hasDiscount && { discount_cents: discountCents }),
        due_date: dueDate,
        ...(hasInvoiceDetails && {
          issue_date: issueDate,
          invoice_notes: field('invoiceNotes'),
          payment_instructions: field('paymentInstructions'),
        }),
      };
      let query = editing
        ? supabase.from('invoices').update(values)
          .eq('id', editing.id).eq('user_id', userId).is('paid_at', null)
          .eq('customer_id', editing.customer_id)
          .eq('invoice_number', editing.invoice_number)
          .eq('amount', editing.amount)
          .eq('due_date', editing.due_date)
        : supabase.from('invoices').insert({ ...values, user_id: userId, currency: formCurrency, ...(hasDrafts && { is_draft: saveAsDraft }) });
      if (editing && hasDrafts) query = query.eq('is_draft', Boolean(editing.is_draft));
      if (editing && hasLineItems) {
        query = editing.line_items == null
          ? query.is('line_items', null)
          : query.filter('line_items', 'eq', JSON.stringify(editing.line_items));
      }
      if (editing && hasDiscount) query = query.eq('discount_cents', editing.discount_cents ?? 0);
      if (editing && hasInvoiceDetails) {
        for (const column of detailColumns) {
          const previous = editing[column];
          query = previous == null ? query.is(column, null) : query.eq(column, previous);
        }
      }
      const { data, error } = await query.select(selectedInvoiceFields).maybeSingle().overrideTypes<Invoice, { merge: false }>();
      if (error || !data) {
        setMessage(error?.code === '23505'
          ? 'That invoice number is already in use.'
          : error
            ? 'Could not save the invoice. Try again.'
            : 'This invoice changed or was marked paid. Reopen Invoices to refresh it.');
        return;
      }
      setInvoices((current) => [...current.filter(({ id }) => id !== data.id), data]
        .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id)));
      closeForm();
    } finally {
      setBusy(false);
    }
  }

  async function issueInvoice(invoice: Invoice) {
    if (busy || !invoice.is_draft) return;
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.from('invoices').update({ is_draft: false })
        .eq('id', invoice.id).eq('user_id', userId).eq('is_draft', true)
        .select(selectedInvoiceFields).maybeSingle().overrideTypes<Invoice, { merge: false }>();
      if (error || !data) {
        setMessage('Could not issue this draft. Reopen Invoices to refresh it and try again.');
        return;
      }
      setInvoices((current) => current.map((row) => row.id === data.id ? data : row));
      setMessage('Invoice issued.');
    } finally {
      setBusy(false);
    }
  }

  async function cancelInvoice(invoice: Invoice) {
    if (busy || !hasCancellation || invoice.is_draft || invoice.paid_at || invoice.is_cancelled) return;
    if (!window.confirm('Cancel invoice ' + invoice.invoice_number + '? This cannot be undone.')) return;

    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.from('invoices').update({ is_cancelled: true })
        .eq('id', invoice.id).eq('user_id', userId).eq('is_cancelled', false)
        .eq('is_draft', false).is('paid_at', null)
        .select(selectedInvoiceFields).maybeSingle().overrideTypes<Invoice, { merge: false }>();
      if (error || !data) throw new Error('Invoice cancellation failed.');
      setInvoices((current) => current.map((row) => row.id === data.id ? data : row));
      setMessage('Invoice cancelled.');
    } catch {
      setMessage('Could not cancel this invoice. Reopen Invoices to check its status.');
    } finally {
      setBusy(false);
    }
  }

  async function markPaid(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !paymentInvoice) return;
    const invoice = paymentInvoice;
    const form = new FormData(event.currentTarget);
    const selected = String(form.get('paymentDate') ?? '');
    const now = new Date();
    const today = getLocalDate(now);
    const date = selected === today ? now : new Date(selected + 'T12:00:00');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(selected) || selected > today
      || Number.isNaN(date.getTime()) || getLocalDate(date) !== selected) {
      setPaymentError('Choose a valid payment date on or before today.');
      return;
    }

    setBusy(true);
    setPaymentError('');
    try {
      const { data, error } = await supabase.from('invoices')
        .update({ paid_at: date.toISOString() })
        .eq('id', invoice.id)
        .eq('user_id', userId)
        .is('paid_at', null)
        .eq('customer_id', invoice.customer_id)
        .eq('invoice_number', invoice.invoice_number)
        .eq('amount', invoice.amount)
        .eq('due_date', invoice.due_date)
        .select(selectedInvoiceFields)
        .maybeSingle()
        .overrideTypes<Invoice, { merge: false }>();
      if (error || !data) {
        setPaymentError('Could not record the payment. Reopen Invoices to check its current status.');
        return;
      }
      setInvoices((current) => current.map((invoice) => invoice.id === data.id ? data : invoice));
      setPaymentInvoice(null);
    } finally {
      setBusy(false);
    }
  }

  const contacts = new Map(customers.map((customer) => [customer.id, customer]));
  const today = getLocalDate();
  const term = search.trim().toLowerCase();
  const byPaymentDate = dateBasis === 'payment';
  const byIssueDate = dateBasis === 'issue';
  const dates = new Map(invoices.map((invoice) => [
    invoice.id,
    byPaymentDate
      ? invoice.paid_at && getLocalDate(new Date(invoice.paid_at))
      : byIssueDate ? invoice.issue_date : invoice.due_date,
  ]));
  const invalidRange = Boolean(dateFrom && dateThrough && dateFrom > dateThrough);
  const currencies = [...new Set(invoices.map((invoice) => invoice.currency)
    .concat(currencyFilter ? [currencyFilter] : []))].sort();
  const visibleInvoices = invoices.filter((invoice) => {
    if (currencyFilter && invoice.currency !== currencyFilter) return false;
    const date = dates.get(invoice.id);
    if (invalidRange || (byPaymentDate && !date)) return false;
    if ((dateFrom || dateThrough) && (!date || (dateFrom && date < dateFrom)
      || (dateThrough && date > dateThrough))) return false;
    if (customerId && invoice.customer_id !== customerId) return false;
    const customerName = contacts.get(invoice.customer_id)?.name ?? '';
    const matchesSearch = [invoice.invoice_number, customerName]
      .some((value) => value.toLowerCase().includes(term));

    if (!matchesSearch) return false;
    const status = invoiceStatus(invoice, today);
    return filter === 'all' || status === filter || (filter === 'unpaid' && status === 'overdue');
  }).sort((a, b) => {
    const first = dates.get(a.id);
    const second = dates.get(b.id);
    if (!first || !second) return Number(!first) - Number(!second) || a.id.localeCompare(b.id);
    const byDate = first.localeCompare(second);
    return (dateOrder === 'earliest' ? byDate : -byDate) || a.id.localeCompare(b.id);
  });

  const pageCount = Math.max(1, Math.ceil(visibleInvoices.length / invoicesPerPage));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * invoicesPerPage;
  const pageEnd = Math.min(pageStart + invoicesPerPage, visibleInvoices.length);
  const pageInvoices = visibleInvoices.slice(pageStart, pageEnd);

  function exportInvoices() {
    downloadCsv('paisapilot-invoices.csv', [
      ['Invoice number', 'Customer', 'Issue date', 'Due date', 'Status', 'Payment date', 'Amount', 'Currency'],
      ...visibleInvoices.map((invoice) => [
        invoice.invoice_number,
        contacts.get(invoice.customer_id)?.name ?? '',
        invoice.issue_date ?? '',
        invoice.due_date,
        statusOptions[invoiceStatus(invoice, today)],
        invoice.paid_at ? getLocalDate(new Date(invoice.paid_at)) : '',
        Number(invoice.amount).toFixed(2),
        invoice.currency,
      ]),
    ]);
  }

  const printInvoice = invoices.find(({ id }) => id === printInvoiceId);
  const draftInvoice = invoices.find(({ id }) => id === draftInvoiceId);
  const draftCustomer = draftInvoice && contacts.get(draftInvoice.customer_id);

  return (
    <section className={styles.panel} aria-label="Invoices">
      <div className={styles.panelHead}>
        <h2>Invoice register</h2>
        <button
          type="button"
          className={styles.primaryBtn}
          disabled={loading || loadError || Boolean(invoiceForm) || busy || customers.length === 0}
          onClick={() => openForm({ mode: 'new' })}
        >
          New invoice
        </button>
      </div>
      {loading && <p role="status">Loading invoices…</p>}
      {loadError && (
        <div className={styles.customerActions}>
          <p role="alert">Could not load invoice data.</p>
          <button type="button" className={styles.secondaryBtn} onClick={() => setLoadAttempt((attempt) => attempt + 1)}>
            Retry loading invoices
          </button>
        </div>
      )}
      {message && <p role="alert">{message}</p>}
      {!loading && !loadError && customers.length === 0 && (
        <p className={styles.muted}>Add a contact in Customers to create your first invoice.</p>
      )}
      {invoiceForm && (
        <form className={styles.customerForm} onSubmit={saveInvoice}>
          <h3>{editing ? 'Edit invoice' : invoiceForm.mode === 'duplicate' ? 'Duplicate invoice' : 'New invoice'}</h3>
          <label>
            Invoice number
            <input ref={invoiceNumberInput} name="invoiceNumber" required autoFocus maxLength={40}
              placeholder="INV-001" defaultValue={editing?.invoice_number} />
          </label>
          {!editing && (
            <div className={styles.customerActions}>
              <button type="button" className={styles.secondaryBtn} disabled={busy} onClick={suggestInvoiceNumber}>
                Suggest number
              </button>
            </div>
          )}
          <label>
            Customer
            <select name="customerId" required defaultValue={sourceInvoice?.customer_id ?? customerId}>
              <option value="" disabled>Select a customer</option>
              {customers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          {itemized ? (
            <fieldset className={styles.invoiceItems}>
              <legend>Invoice line items ({formCurrency})</legend>
              {itemRows.map((row, index) => (
                <div key={row.id} className={styles.invoiceItemRow}>
                  <label>Item {index + 1} description
                    <input required maxLength={200} value={row.description}
                      onChange={(event) => setItemRows((current) => current.map((item) =>
                        item.id === row.id ? { ...item, description: event.target.value } : item))} />
                  </label>
                  <label>Quantity
                    <input aria-label={'Item ' + (index + 1) + ' quantity'} type="number" required min="1" max="9999" step="1" value={row.quantity}
                      onChange={(event) => setItemRows((current) => current.map((item) =>
                        item.id === row.id ? { ...item, quantity: event.target.value } : item))} />
                  </label>
                  <label>Unit price
                    <input aria-label={'Item ' + (index + 1) + ' unit price'} inputMode="decimal" required
                      pattern="[0-9]{1,12}([.][0-9]{1,2})?" title="Enter a price with up to two decimal places."
                      value={row.price}
                      onChange={(event) => setItemRows((current) => current.map((item) =>
                        item.id === row.id ? { ...item, price: event.target.value } : item))} />
                  </label>
                  <div className={styles.invoiceLineTotal}>
                    <span>Item {index + 1} subtotal</span>
                    <strong>{subtotals[index] === null ? '—' : displayAmount.format(subtotals[index]! / 100)}</strong>
                  </div>
                  {itemRows.length > 1 && (
                    <button type="button" className={styles.secondaryBtn}
                      onClick={() => setItemRows((current) => current.filter((item) => item.id !== row.id))}>
                      Remove item {index + 1}
                    </button>
                  )}
                </div>
              ))}
              <div className={styles.customerActions}>
                <button type="button" className={styles.secondaryBtn} disabled={itemRows.length >= maxInvoiceItems}
                  onClick={() => addItem()}>Add line item</button>
              </div>
              {hasDiscount && (
                <div className={styles.invoiceDiscount}>
                  <p>Subtotal <strong>{lineTotal === null ? '—' : displayAmount.format(lineTotal / 100)}</strong></p>
                  <label>Fixed discount (optional)
                    <input inputMode="decimal" value={discount} placeholder="0.00"
                      pattern="[0-9]{1,12}([.][0-9]{1,2})?"
                      onChange={(event) => setDiscount(event.target.value)} />
                  </label>
                </div>
              )}
              <p className={styles.invoiceFinalTotal}>Total <strong>{finalTotal === null ? '—' : displayAmount.format(finalTotal / 100)}</strong></p>
            </fieldset>
          ) : (
            <>
              <label>
                Amount ({formCurrency})
                <input name="amount" type="number" required min="0.01" max="999999999999.99" step="0.01" defaultValue={sourceInvoice?.amount} />
              </label>
              {hasLineItems && (
                <div className={styles.customerActions}>
                  <button type="button" className={styles.secondaryBtn}
                    onClick={() => addItem(sourceInvoice ? Number(sourceInvoice.amount).toFixed(2) : '')}>
                    Use line items
                  </button>
                </div>
              )}
            </>
          )}
          {hasInvoiceDetails && (
            <label>Issue date
              <input name="issueDate" type="date" required={!editing}
                defaultValue={editing ? editing.issue_date ?? '' : getLocalDate()} />
            </label>
          )}
          <label>Due date<input name="dueDate" type="date" required defaultValue={editing?.due_date} /></label>
          {hasInvoiceDetails && (
            <>
              <label>Invoice notes (optional)
                <textarea name="invoiceNotes" rows={3} maxLength={1000} defaultValue={editing?.invoice_notes ?? ''} />
              </label>
              <label>Payment instructions (optional)
                <textarea name="paymentInstructions" rows={3} maxLength={1000}
                  defaultValue={editing?.payment_instructions ?? ''} />
              </label>
              <p className={styles.muted}>These details appear on the printable invoice. Keep passwords and card details out.</p>
            </>
          )}
          <div className={styles.customerActions}>
            <button type="submit" className={styles.primaryBtn} disabled={busy}>
              {busy ? 'Saving…' : editing?.is_draft ? 'Save draft' : 'Save invoice'}
            </button>
            {hasDrafts && !editing && (
              <button type="submit" value="draft" className={styles.secondaryBtn} disabled={busy}>Save draft</button>
            )}
            <button type="button" className={styles.secondaryBtn} disabled={busy} onClick={closeForm}>Cancel</button>
          </div>
        </form>
      )}
      {!loading && !loadError && customers.length > 0 && invoices.length === 0 && !customerId && (
        <p className={styles.muted}>No invoices yet.</p>
      )}
      {!loading && !loadError && (invoices.length > 0 || customerId) && (
        <>
          <div className={styles.invoiceFilters} onChange={() => setPage(1)}>
            <label className={styles.searchBox}>
              <input
                ref={invoiceSearchInput}
                type="search"
                aria-label="Search invoices"
                placeholder="Invoice number or customer"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <select
              aria-label="Filter invoices by customer"
              value={customerId}
              onChange={(event) => onCustomerChange(event.target.value)}
            >
              <option value="">All customers</option>
              {customers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
            <select
              aria-label="Filter invoices by status"
              value={filter}
              onChange={(event) => setFilter(event.target.value as InvoiceFilter)}
            >
              {Object.entries(statusOptions).filter(([value]) => (hasDrafts || value !== 'draft') && (hasCancellation || value !== 'cancelled')).map(([value, label]) => (
                <option key={value} value={value} disabled={byPaymentDate && (value === 'cancelled' || value === 'draft' || value === 'unpaid' || value === 'overdue')}>
                  {label}
                </option>
              ))}
            </select>
            <select aria-label="Filter invoices by currency" value={currencyFilter}
              onChange={(event) => setCurrencyFilter(event.target.value)}>
              <option value="">All currencies</option>
              {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
            </select>
            <button
              type="button"
              className={styles.secondaryBtn}
              disabled={visibleInvoices.length === 0}
              onClick={exportInvoices}
            >
              Export filtered CSV
            </button>
            {hasFilters && (
              <button type="button" className={styles.secondaryBtn} onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
          <div className={styles.invoiceFilters} onChange={() => setPage(1)}>
            <label>
              Filter dates by
              <select value={dateBasis} onChange={(event) => {
                const selected = event.target.value;
                const choice = selected === 'payment' || selected === 'issue' ? selected : 'due';
                setDateBasis(choice);
                if (choice === 'payment' && (filter === 'cancelled' || filter === 'draft' || filter === 'unpaid' || filter === 'overdue')) {
                  setFilter('all');
                }
              }}>
                <option value="due">Due date</option>
                {hasInvoiceDetails && <option value="issue">Issue date</option>}
                <option value="payment">Payment date (paid invoices)</option>
              </select>
            </label>
            <label>
              {byPaymentDate ? 'Paid from' : byIssueDate ? 'Issued from' : 'Due from'}
              <input type="date" value={dateFrom}
                onChange={(event) => setDateFrom(event.target.value)} />
            </label>
            <label>
              {byPaymentDate ? 'Paid through' : byIssueDate ? 'Issued through' : 'Due through'}
              <input type="date" value={dateThrough}
                onChange={(event) => setDateThrough(event.target.value)} />
            </label>
            <label>
              {byPaymentDate ? 'Sort by payment date' : byIssueDate ? 'Sort by issue date' : 'Sort by due date'}
              <select value={dateOrder} onChange={(event) => setDateOrder(event.target.value)}>
                <option value="earliest">Earliest first</option>
                <option value="latest">Latest first</option>
              </select>
            </label>
            {(dateFrom || dateThrough) && (
              <button type="button" className={styles.secondaryBtn} onClick={() => {
                setDateFrom('');
                setDateThrough('');
                setPage(1);
              }}>
                Clear dates
              </button>
            )}
          </div>
          {invalidRange && <p role="alert">The end date must be on or after the start date.</p>}
          {!invalidRange && (
            <p className={styles.muted} role="status">
              {visibleInvoices.length === 0
                ? 'No invoices match your filters.'
                : pageCount > 1
                  ? `Showing ${pageStart + 1} to ${pageEnd} of ${visibleInvoices.length} matching invoices`
                  : `Showing ${visibleInvoices.length} of ${invoices.length} invoices`}
            </p>
          )}
        </>
      )}
      {!loading && !loadError && !invalidRange && (
        <InvoiceAnalytics
          invoices={visibleInvoices.map((invoice) => ({
            amount: invoice.amount,
            currency: invoice.currency,
            paid_at: invoice.paid_at,
            status: invoiceStatus(invoice, today),
          }))}
          preferredCurrency={currency}
        />
      )}
      <ul className={styles.customerList}>
        {pageInvoices.map((invoice) => (
          <li key={invoice.id}>
            <div>
              <strong>{invoice.invoice_number} · {contacts.get(invoice.customer_id)?.name ?? 'Customer'}</strong>
              <div>Due {shortDate(invoice.due_date)} · {statusOptions[invoiceStatus(invoice, today)]}</div>
              {invoice.issue_date && <div>{invoice.is_draft ? 'Issue date' : 'Issued on'} {shortDate(invoice.issue_date)}</div>}
              {invoice.paid_at && <div>Paid on {shortDate(getLocalDate(new Date(invoice.paid_at)))}</div>}
              <div>{new Intl.NumberFormat('en-IN', {
                style: 'currency',
                currency: invoice.currency,
                minimumFractionDigits: 2,
              }).format(invoice.amount)}</div>
            </div>
            <div className={styles.customerActions}>
              <button
                type="button"
                className={styles.secondaryBtn}
                aria-label={'View invoice ' + invoice.invoice_number}
                onClick={() => setPrintInvoiceId(invoice.id)}
              >
                View
              </button>
              {!invoice.is_draft && !invoice.is_cancelled && <button
                type="button"
                className={styles.secondaryBtn}
                disabled={!contacts.has(invoice.customer_id)}
                onClick={() => setDraftInvoiceId(invoice.id)}
              >
                Draft email
              </button>}
              <button
                type="button"
                className={styles.secondaryBtn}
                aria-label={'Duplicate invoice ' + invoice.invoice_number}
                disabled={busy || Boolean(invoiceForm) || !contacts.has(invoice.customer_id)}
                onClick={() => openForm({ mode: 'duplicate', invoice })}
              >
                Duplicate
              </button>
              {!invoice.paid_at && !invoice.is_cancelled && (
                <>
                  <button type="button" className={styles.secondaryBtn} disabled={busy || Boolean(invoiceForm)}
                    aria-label={'Edit invoice ' + invoice.invoice_number}
                    onClick={() => openForm({ mode: 'edit', invoice })}>
                    Edit
                  </button>
                  {invoice.is_draft ? (
                    <button type="button" className={styles.primaryBtn} disabled={busy || Boolean(invoiceForm)}
                      onClick={() => void issueInvoice(invoice)}>Issue invoice</button>
                  ) : <button type="button" className={styles.secondaryBtn} disabled={busy || Boolean(invoiceForm)}
                    onClick={() => {
                      setPaymentError('');
                      setPaymentInvoice(invoice);
                    }}>
                    Mark paid
                  </button>}
                  {hasCancellation && !invoice.is_draft && (
                    <button type="button" className={styles.secondaryBtn} disabled={busy || Boolean(invoiceForm)}
                      onClick={() => void cancelInvoice(invoice)}>Cancel invoice</button>
                  )}
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {!loading && !loadError && pageCount > 1 && (
        <nav className={styles.customerActions} aria-label="Invoice register pages">
          <button type="button" className={styles.secondaryBtn} disabled={currentPage === 1}
            onClick={() => setPage(currentPage - 1)}>
            Previous
          </button>
          <button type="button" className={styles.secondaryBtn} disabled={currentPage === pageCount}
            onClick={() => setPage(currentPage + 1)}>
            Next
          </button>
        </nav>
      )}
      {paymentInvoice && (
        <dialog
          ref={paymentDialog}
          className={styles.invoiceEmailDialog}
          aria-labelledby="record-payment-title"
          onCancel={(event) => {
            event.preventDefault();
            if (!busy) setPaymentInvoice(null);
          }}
        >
          <form className={styles.customerForm} onSubmit={markPaid}>
            <h2 id="record-payment-title">Record payment</h2>
            <p>{paymentInvoice.invoice_number}</p>
            <label>
              Payment date
              <input name="paymentDate" type="date" defaultValue={today} max={today} required />
            </label>
            {paymentError && <p role="alert">{paymentError}</p>}
            <div className={styles.customerActions}>
              <button type="submit" className={styles.primaryBtn} disabled={busy}>
                {busy ? 'Saving…' : 'Confirm payment'}
              </button>
              <button type="button" className={styles.secondaryBtn} disabled={busy}
                onClick={() => setPaymentInvoice(null)}>
                Cancel
              </button>
            </div>
          </form>
        </dialog>
      )}
      {printInvoiceId && !loading && !loadError && !printInvoice && (
        <p role="status">This invoice is no longer available.</p>
      )}
      {printInvoice && (
        <PrintableInvoice
          key={printInvoice.id}
          invoice={printInvoice}
          supabase={supabase}
          userId={userId}
          businessName={businessName}
          customer={contacts.get(printInvoice.customer_id)}
          onClose={() => setPrintInvoiceId(null)}
        />
      )}
      {draftInvoice && draftCustomer && (
        <InvoiceEmailDraft
          key={draftInvoice.id}
          invoiceId={draftInvoice.id}
          emailEnabled={invoiceEmailEnabled}
          supabase={supabase}
          userId={userId}
          recipient={draftCustomer.email}
          paid={Boolean(draftInvoice.paid_at)}
          values={invoiceTemplateValues(draftInvoice, draftCustomer.name)}
          onClose={() => setDraftInvoiceId(null)}
        />
      )}
    </section>
  );
}
