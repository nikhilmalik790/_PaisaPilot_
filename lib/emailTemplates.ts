import { shortDate } from './format';

export const defaultEmailTemplates = {
  invoice: {
    subject: 'Invoice {{invoice_number}}',
    body: 'Hi {{customer_name}},\n\nYour invoice {{invoice_number}} for {{amount}} is due on {{due_date}}.\n\nThank you.',
  },
  payment_reminder: {
    subject: 'Payment reminder for {{invoice_number}}',
    body: 'Hi {{customer_name}},\n\nA quick reminder that payment of {{amount}} for invoice {{invoice_number}} is due on {{due_date}}.\n\nThank you.',
  },
  payment_received: {
    subject: 'Payment received for invoice {{invoice_number}}',
    body: 'Hi {{customer_name}},\n\nThank you. We recorded your payment of {{invoice_total}} for invoice {{invoice_number}}.',
  },
  general: {
    subject: 'Business update',
    body: 'Hello,\n\nThank you for working with us. Please reply if you have any questions.',
  },
};

export const emailTemplateLabels = {
  invoice: 'Invoice email',
  payment_reminder: 'Payment reminder',
  payment_received: 'Payment received',
  general: 'General email',
} as const;

export type EmailTemplateKind = keyof typeof defaultEmailTemplates;
export type InvoiceEmailKind = Exclude<EmailTemplateKind, 'general'>;

export function isEmailTemplateKind(value: unknown): value is EmailTemplateKind {
  return typeof value === 'string' && Object.hasOwn(defaultEmailTemplates, value);
}

export function isInvoiceEmailKind(value: unknown): value is InvoiceEmailKind {
  return isEmailTemplateKind(value) && value !== 'general';
}

export type EmailTemplate = (typeof defaultEmailTemplates)[EmailTemplateKind];
export type EmailTemplateValues = {
  customer_name: string;
  invoice_number: string;
  amount: string;
  invoice_total: string;
  currency: string;
  issue_date: string;
  due_date: string;
};

export function invoiceTemplateValues(invoice: {
  invoice_number: string;
  amount: number;
  currency: string;
  issue_date?: string | null;
  due_date: string;
}, customerName: string): EmailTemplateValues {
  const total = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: invoice.currency, minimumFractionDigits: 2,
  }).format(invoice.amount);
  return {
    customer_name: customerName,
    invoice_number: invoice.invoice_number,
    amount: total,
    invoice_total: total,
    currency: invoice.currency,
    issue_date: invoice.issue_date ? shortDate(invoice.issue_date) : 'Not specified',
    due_date: shortDate(invoice.due_date),
  };
}

export function renderEmailTemplate(text: string, values: EmailTemplateValues) {
  return text.replace(/\{\{(customer_name|invoice_number|amount|invoice_total|currency|issue_date|due_date)\}\}/g,
    (_, key: keyof EmailTemplateValues) => values[key]);
}

export function mergeEmailTemplates(rows: Array<EmailTemplate & { kind: unknown }>) {
  const templates = { ...defaultEmailTemplates };
  for (const { kind, subject, body } of rows) {
    if (isEmailTemplateKind(kind)) {
      templates[kind] = { subject, body };
    }
  }
  return templates;
}
