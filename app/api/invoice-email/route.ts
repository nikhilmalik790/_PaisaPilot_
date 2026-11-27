import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { invoiceTemplateValues, isInvoiceEmailKind, mergeEmailTemplates, renderEmailTemplate } from '@/lib/emailTemplates';
import { getInvoiceEmailConfig, isEmailAddress } from '@/lib/invoiceEmailConfig.server';
import { createClient } from '@/lib/supabase/server';

const privateHeaders = { 'Cache-Control': 'private, no-store' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failure(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: privateHeaders });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const fetchSite = request.headers.get('sec-fetch-site');
  const requestUrl = new URL(request.url);
  const host = request.headers.get('host');
  const expectedOrigin = host ? requestUrl.protocol + '//' + host : requestUrl.origin;
  if (fetchSite === 'cross-site' || fetchSite === 'same-site' ||
      (origin && origin !== expectedOrigin) ||
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return failure('Invalid email request.', 400);
  }

  const payload: {
    invoiceId?: unknown; kind?: unknown; subject?: unknown; body?: unknown; recipient?: unknown;
  } | null = await request.json().catch(() => null);
  if (!payload || typeof payload.invoiceId !== 'string' || !uuid.test(payload.invoiceId) ||
      !isInvoiceEmailKind(payload.kind)) {
    return failure('Invalid invoice or template.', 400);
  }
  const { invoiceId, kind } = payload;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return failure('Sign in to send invoices.', 401);

  const config = getInvoiceEmailConfig();
  if (!config) {
    return failure('Configure a Brevo API key and a verified invoice sender.', 503);
  }
  const { key, from } = config;
  if (!user.email_confirmed_at || !user.email || !isEmailAddress(user.email)) {
    return failure('Verify your account email before sending invoices.', 422);
  }

  const fields = 'customer_id,invoice_number,amount,currency,due_date,paid_at';
  const readInvoice = (columns: string) => supabase.from('invoices').select(columns)
    .eq('id', invoiceId).eq('user_id', user.id).maybeSingle()
    .overrideTypes<{
      customer_id: string; invoice_number: string; amount: number; currency: string;
      due_date: string; issue_date?: string | null; paid_at: string | null; is_draft?: boolean; is_cancelled?: boolean;
    }, { merge: false }>();
  const withLifecycle = await readInvoice(fields + ',issue_date,is_draft,is_cancelled');
  const withDraft = ['42703', 'PGRST204'].includes(withLifecycle.error?.code ?? '')
    ? await readInvoice(fields + ',issue_date,is_draft') : withLifecycle;
  const withIssueDate = ['42703', 'PGRST204'].includes(withDraft.error?.code ?? '')
    ? await readInvoice(fields + ',issue_date') : withDraft;
  const { data: invoice, error: invoiceError } = ['42703', 'PGRST204'].includes(withIssueDate.error?.code ?? '')
    ? await readInvoice(fields)
    : withIssueDate;
  if (invoiceError) return failure('Could not load the invoice.', 500);
  if (!invoice) return failure('Invoice not found.', 404);
  if (invoice.is_cancelled) return failure('This invoice is cancelled.', 409);
  if (invoice.is_draft) return failure('Issue the invoice before sending it.', 409);
  if (kind === 'payment_reminder' && invoice.paid_at) {
    return failure('This invoice is already paid.', 409);
  }
  if (kind === 'payment_received' && !invoice.paid_at) {
    return failure('Record the payment before preparing a payment confirmation.', 409);
  }

  const [contact, templates] = await Promise.all([
    supabase.from('customers').select('name,email')
      .eq('id', invoice.customer_id).eq('user_id', user.id).maybeSingle(),
    supabase.from('email_templates').select('kind,subject,body').eq('user_id', user.id).eq('kind', kind),
  ]);
  if (contact.error || templates.error) return failure('Could not load the email draft.', 500);
  const customer = contact.data;
  if (!customer || typeof customer.email !== 'string' || !isEmailAddress(customer.email)) {
    return failure('Save a valid email address for this customer first.', 422);
  }

  const recipient = customer.email;
  const values = invoiceTemplateValues(invoice, customer.name);
  const template = mergeEmailTemplates(templates.data ?? [])[kind];
  const subject = renderEmailTemplate(template.subject, values);
  const text = renderEmailTemplate(template.body, values);

  if (subject !== payload.subject || text !== payload.body || recipient !== payload.recipient) {
    return failure('The draft changed. Reopen it and review the latest details.', 409);
  }
  if (!subject.trim() || /[\r\n]/.test(subject) || !text.trim()) {
    return failure('Check the template subject and message before sending.', 422);
  }

  const email = {
    sender: { email: from, name: 'PaisaPilot' },
    replyTo: { email: user.email },
    to: [{ email: recipient }],
    subject,
    textContent: text,
  };
  // Derive the same UUID for retries of the same message.
  const hash = createHash('sha256')
    .update(JSON.stringify([user.id, invoiceId, kind, email]))
    .digest()
    .subarray(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x80;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const hex = hash.toString('hex');
  const idempotencyKey = [
    hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16),
    hex.slice(16, 20), hex.slice(20),
  ].join('-');
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': key,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ ...email, headers: { idempotencyKey } }),
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => null);
      if (result?.code === 'duplicate_parameter' || result?.code === 'duplicate_request') {
        return failure('Brevo already received this request recently. Check its email log.', 409);
      }
      return failure('Brevo rejected the request. Check the key permissions and verified sender.', 502);
    }
    return NextResponse.json({ ok: true }, { headers: privateHeaders });
  } catch {
    return failure('The send could not be confirmed. Retry from this draft.', 502);
  }
}
