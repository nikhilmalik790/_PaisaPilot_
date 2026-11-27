export type InvoiceItem = { description: string; quantity: number; unit_cents: number };

export const maxInvoiceCents = 99_999_999_999_999;
export const maxInvoiceItems = 30;

export function parseUnitCents(text: string) {
  if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
}

export function invoiceLineSubtotal(quantity: number, unitCents: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999
    || !Number.isSafeInteger(unitCents) || unitCents < 1
    || unitCents > Math.floor(maxInvoiceCents / quantity)) return null;
  return quantity * unitCents;
}

export function invoiceTotalAfterDiscount(subtotal: number | null, discount: number | null) {
  if (subtotal === null || discount === null || !Number.isSafeInteger(discount)
    || discount < 0 || discount >= subtotal) return null;
  return subtotal - discount;
}

export function invoiceItemsTotal(items: InvoiceItem[]) {
  if (items.length === 0 || items.length > maxInvoiceItems) return null;
  let total = 0;
  for (const { description, quantity, unit_cents } of items) {
    const subtotal = invoiceLineSubtotal(quantity, unit_cents);
    if (!description.trim() || description.length > 200 || subtotal === null
      || subtotal > maxInvoiceCents - total) return null;
    total += subtotal;
  }
  return total;
}
