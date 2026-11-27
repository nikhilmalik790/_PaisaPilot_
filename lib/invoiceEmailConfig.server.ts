const emailAddress = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

export function isEmailAddress(value: string) {
  return emailAddress.test(value);
}

export function getInvoiceEmailConfig() {
  const key = process.env.BREVO_API_KEY?.trim();
  const from = process.env.INVOICE_FROM_EMAIL?.trim();
  return key && from && isEmailAddress(from) ? { key, from } : null;
}
