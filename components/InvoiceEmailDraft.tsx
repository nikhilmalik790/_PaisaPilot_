import { useEffect, useRef, useState } from 'react';
import { isInvoiceEmailKind, mergeEmailTemplates, renderEmailTemplate } from '@/lib/emailTemplates';
import type { EmailTemplate, EmailTemplateKind, EmailTemplateValues, InvoiceEmailKind } from '@/lib/emailTemplates';
import type { createClient } from '@/lib/supabase/client';
import styles from './FinanceApp.module.scss';

type ReviewedDraft = {
  invoiceId: string;
  kind: InvoiceEmailKind;
  recipient: string;
  subject: string;
  body: string;
};

type Props = {
  supabase: ReturnType<typeof createClient>;
  userId: string;
  invoiceId: string;
  emailEnabled: boolean;
  recipient: string | null;
  paid: boolean;
  values: EmailTemplateValues;
  onClose: () => void;
};

export default function InvoiceEmailDraft({ supabase, userId, invoiceId, emailEnabled, recipient, paid, values, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [templates, setTemplates] = useState<Record<EmailTemplateKind, EmailTemplate> | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [kind, setKind] = useState<InvoiceEmailKind>('invoice');
  const [status, setStatus] = useState('');
  const [sending, setSending] = useState(false);
  const [review, setReview] = useState<ReviewedDraft | null>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const reviewButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (review) reviewHeading.current?.focus();
  }, [review]);
  const [sentKinds, setSentKinds] = useState<InvoiceEmailKind[]>([]);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data, error } = await supabase.from('email_templates')
        .select('kind,subject,body').eq('user_id', userId);
      if (!active) return;
      if (error) {
        setLoadError(true);
        return;
      }

      setTemplates(mergeEmailTemplates(data ?? []));
    }
    void load();
    return () => { active = false; };
  }, [supabase, userId]);

  const activeKind = (paid && kind === 'payment_reminder') || (!paid && kind === 'payment_received') ? 'invoice' : kind;
  const template = templates?.[activeKind];
  const subject = template ? renderEmailTemplate(template.subject, values) : '';
  const body = template ? renderEmailTemplate(template.body, values) : '';

  async function copyDraft() {
    try {
      const header = recipient ? 'To: ' + recipient + '\n' : '';
      await navigator.clipboard.writeText(header + 'Subject: ' + subject + '\n\n' + body);
      setStatus('Draft copied.');
    } catch {
      setStatus('Could not copy automatically. Select and copy the draft text.');
    }
  }

  function openReview() {
    if (!emailEnabled || !recipient || !template || sending || sentKinds.includes(activeKind)) return;
    setStatus('');
    setReview({ invoiceId, kind: activeKind, recipient, subject, body });
  }

  function backToDraft() {
    setReview(null);
    requestAnimationFrame(() => reviewButton.current?.focus());
  }

  async function sendDraft() {
    if (!emailEnabled || sending || !review || sentKinds.includes(review.kind)) return;
    setSending(true);
    setStatus('');
    try {
      const response = await fetch('/api/invoice-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(review),
      });
      const result = await response.json();
      if (!response.ok) {
        setStatus(result.error ?? 'Could not send the email.');
        return;
      }
      setSentKinds((current) => [...current, review.kind]);
      setReview(null);
      setStatus('Accepted by the email provider.');
    } catch {
      setStatus('The send could not be confirmed. Try again.');
    } finally {
      setSending(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className={styles.invoiceEmailDialog}
      aria-labelledby="invoice-email-heading"
      onCancel={(event) => {
        event.preventDefault();
        if (sending) return;
        if (review) backToDraft();
        else onClose();
      }}
    >
      <div className={styles.panelHead}>
        <h2 id="invoice-email-heading">Email draft</h2>
        <button type="button" className={styles.secondaryBtn} disabled={sending} onClick={onClose}>Close</button>
      </div>
      {loadError && <p role="alert">Could not load saved templates. Reopen the draft to try again.</p>}
      {!loadError && !template && <p role="status">Loading templates…</p>}
      {template && (
        <>
          <div className={styles.customerForm}>
            <label>
              Template
              <select value={activeKind} disabled={sending || Boolean(review)} onChange={(event) => {
                if (isInvoiceEmailKind(event.target.value)) setKind(event.target.value);
                setStatus('');
              }}>
                <option value="invoice">Invoice email</option>
                {!paid && <option value="payment_reminder">Payment reminder</option>}
                {paid && <option value="payment_received">Payment received</option>}
              </select>
            </label>
          </div>
          <div className={styles.templatePreview}>
            <small>{recipient ? 'To: ' + recipient : 'No email address saved for this customer.'}</small>
            <h3>{subject}</h3>
            <p>{body}</p>
          </div>
          {review ? (
            <section aria-labelledby="invoice-send-review">
              <h3 id="invoice-send-review" ref={reviewHeading} tabIndex={-1}>Review before sending</h3>
              <p>To: {review.recipient}</p>
              <p>Subject: {review.subject}</p>
              <div className={styles.customerActions}>
                <button type="button" className={styles.secondaryBtn} disabled={sending} onClick={backToDraft}>
                  Back to draft
                </button>
                <button type="button" className={styles.primaryBtn} disabled={sending || !emailEnabled}
                  onClick={() => void sendDraft()}>
                  {sending ? 'Sending…' : 'Confirm and send'}
                </button>
              </div>
            </section>
          ) : (
          <div className={styles.customerActions}>
            <button type="button" className={styles.secondaryBtn} disabled={sending} onClick={() => void copyDraft()}>
              Copy draft
            </button>
            {emailEnabled && (
              <button type="button" className={styles.primaryBtn} ref={reviewButton}
                disabled={sending || !recipient || sentKinds.includes(activeKind)}
                onClick={openReview}>
                {sentKinds.includes(activeKind) ? 'Submitted' : 'Review and send'}
              </button>
            )}
          </div>
          )}
          {!emailEnabled && <p className={styles.muted}>Email sending is unavailable. You can still copy this draft.</p>}
          {status && <p role="status">{status}</p>}
        </>
      )}
    </dialog>
  );
}
