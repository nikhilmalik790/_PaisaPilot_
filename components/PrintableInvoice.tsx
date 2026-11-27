import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { createClient } from '@/lib/supabase/client';
import { getLocalDate, shortDate } from '@/lib/format';
import { invoiceLineSubtotal } from '@/lib/invoiceItems';
import type { InvoiceItem } from '@/lib/invoiceItems';
import styles from './FinanceApp.module.scss';

type BillingDetails = { contact_person: string | null; billing_address: string | null };

type Props = {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  invoice: {
    invoice_number: string;
    is_draft?: boolean;
    is_cancelled?: boolean;
    customer_id: string;
    amount: number;
    currency: string;
    due_date: string;
    issue_date?: string | null;
    invoice_notes?: string | null;
    payment_instructions?: string | null;
    line_items?: InvoiceItem[] | null;
    discount_cents?: number;
    paid_at: string | null;
  };
  businessName: string;
  customer?: { name: string; email: string | null };
  onClose: () => void;
};

export default function PrintableInvoice({ invoice, supabase, userId, businessName, customer, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [billing, setBilling] = useState<BillingDetails | null>();
  const [billingError, setBillingError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function loadBilling() {
      try {
        const { data, error } = await supabase.from('customers')
          .select('contact_person,billing_address')
          .eq('id', invoice.customer_id)
          .eq('user_id', userId)
          .abortSignal(controller.signal)
          .maybeSingle();
        if (controller.signal.aborted) return;
        if (error && !['42703', 'PGRST204'].includes(error.code)) setBillingError(true);
        setBilling(data ?? null);
      } catch {
        if (controller.signal.aborted) return;
        setBillingError(true);
        setBilling(null);
      }
    }
    void loadBilling();
    return () => controller.abort();
  }, [supabase, userId, invoice.customer_id, retry]);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => { dialog?.close(); };
  }, []);

  const currencyFormat = new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: invoice.currency,
    minimumFractionDigits: 2,
  });

  const discount = invoice.discount_cents ?? 0;
  const status = invoice.is_cancelled ? 'Cancelled' : invoice.is_draft ? 'Draft' : invoice.paid_at ? 'Paid' : 'Unpaid';
  const amountLabel = status === 'Unpaid' ? 'Total due' : status === 'Paid' ? 'Total paid' : 'Invoice total';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      className={styles.invoiceEmailDialog + " " + styles.invoicePrintDialog}
      aria-labelledby="print-invoice-title"
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <article className={styles.printableInvoice}>
        <header className={styles.invoiceDocumentHeader}>
          <div className={styles.invoiceDocumentCard}>
            <div className={styles.invoiceDocumentTitle}>
              <div>
                <p className={styles.invoiceLabel}>{status}</p>
                <h2 id="print-invoice-title">Invoice</h2>
              </div>
              <div className={styles.invoiceDocumentAmount}>
                <span className={styles.invoiceLabel}>{amountLabel}</span>
                <strong>{currencyFormat.format(invoice.amount)}</strong>
              </div>
            </div>
            <section className={styles.invoiceRecipient}>
              <h3 className={styles.invoiceLabel}>Bill to</h3>
              <strong>{customer?.name ?? 'Customer'}</strong>
              {billing?.contact_person && <div>{billing.contact_person}</div>}
              {customer?.email && <div>{customer.email}</div>}
              {billing?.billing_address && (
                <div className={styles.invoiceBillingAddress}>{billing.billing_address}</div>
              )}
            </section>
          </div>
          <div className={styles.invoiceDocumentCard}>
            <p className={styles.invoiceLabel}>From</p>
            <strong className={styles.invoiceSender}>{businessName.trim() || 'PaisaPilot'}</strong>
            <dl className={styles.invoicePrintDetails}>
              <div><dt>Invoice number</dt><dd>{invoice.invoice_number}</dd></div>
              {invoice.issue_date && <div><dt>Issue date</dt><dd>{shortDate(invoice.issue_date)}</dd></div>}
              <div><dt>Due date</dt><dd>{shortDate(invoice.due_date)}</dd></div>
              {invoice.paid_at && (
                <div><dt>Payment date</dt><dd>{shortDate(getLocalDate(new Date(invoice.paid_at)))}</dd></div>
              )}
            </dl>
          </div>
        </header>
        {Boolean(invoice.line_items?.length) && (
          <table className={styles.printedItems}>
            <caption>Invoice line items</caption>
            <thead><tr><th scope="col">Description</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Amount</th></tr></thead>
            <tbody>{invoice.line_items?.map((item, index) => (
              <tr key={index}>
                <th scope="row">{item.description}</th>
                <td>{item.quantity}</td>
                <td>{currencyFormat.format(item.unit_cents / 100)}</td>
                <td>{currencyFormat.format((invoiceLineSubtotal(item.quantity, item.unit_cents) ?? 0) / 100)}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        <section className={styles.invoiceDocumentCard} aria-label="Invoice totals">
          <dl className={styles.invoiceDocumentTotals}>
            {discount > 0 && (
              <>
                <div><dt>Subtotal</dt><dd>{currencyFormat.format(Number(invoice.amount) + discount / 100)}</dd></div>
                <div><dt>Discount</dt><dd>{currencyFormat.format(-discount / 100)}</dd></div>
              </>
            )}
            <div><dt>{amountLabel} ({invoice.currency})</dt><dd>{currencyFormat.format(invoice.amount)}</dd></div>
          </dl>
        </section>
        {invoice.invoice_notes && (
          <section className={styles.invoicePrintText + " " + styles.invoiceDocumentCard}><h3>Invoice notes</h3><p>{invoice.invoice_notes}</p></section>
        )}
        {invoice.payment_instructions && (
          <section className={styles.invoicePrintText + " " + styles.invoiceDocumentCard}><h3>Payment instructions</h3><p>{invoice.payment_instructions}</p></section>
        )}
      </article>
      {billing === undefined && <p role="status">Loading billing details…</p>}
      {billingError && <p role="alert">Customer billing details could not be loaded.</p>}
      <div className={styles.customerActions}>
        {billingError && (
          <button type="button" className={styles.secondaryBtn} onClick={() => {
            setBilling(undefined);
            setBillingError(false);
            setRetry((current) => current + 1);
          }}>Retry billing details</button>
        )}
        <button type="button" className={styles.primaryBtn} disabled={billing === undefined || billingError}
          onClick={() => window.print()}>
          Print / Save as PDF
        </button>
        <button type="button" className={styles.secondaryBtn} onClick={onClose}>
          Close
        </button>
      </div>
    </dialog>,
    document.body,
  );
}
